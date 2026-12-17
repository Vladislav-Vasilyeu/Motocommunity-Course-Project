import { ensureClubChat, enrollClubChat, revokeClubChat, publishClubChat } from './club-chat.service.js';
import { prisma } from '../db/client.js';
import { lockMedia } from './media.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { createNotification, publishNotifications } from './notifications.service.js';
export class CommunityError extends Error { constructor(public status:number, public code:string, message:string) { super(message); } }
export const publicUser = { id:true, displayName:true, profile:{select:{city:true, avatarUrl:true}} } as const;
export async function access(db: Prisma.TransactionClient, id:string, userId?:string) {
  const community = await db.community.findUnique({where:{id},include:{chat:{select:{id:true}},owner:{select:publicUser},_count:{select:{members:{where:{status:'ACTIVE'}},posts:true}}}});
  if (!community) throw new CommunityError(404,'COMMUNITY_NOT_FOUND','Клуб не найден');
  const member = userId ? await db.communityMember.findUnique({where:{communityId_userId:{communityId:id,userId}}}) : null;
  const actor = userId ? await db.user.findUnique({where:{id:userId},select:{role:true,isBlocked:true}}) : null;
  const isOwner = community.ownerId === userId;
  const isAdmin = actor?.role === 'ADMIN' && !actor.isBlocked;
  const canManage = !!actor && !actor.isBlocked && (isOwner || isAdmin || member?.status === 'ACTIVE' && member.role === 'MODERATOR');
  const chatGroupId=community.chat?.id??null;
  const isChatMember=Boolean(chatGroupId&&userId&&await db.groupMember.findUnique({where:{groupId_userId:{groupId:chatGroupId,userId}},select:{userId:true}}));
  return { community, chatGroupId, isChatMember, member, membershipStatus:member?.status??null, isMember:isOwner || member?.status === 'ACTIVE', isOwner, isAdmin, canManage, canEdit:!!actor && !actor.isBlocked && (isOwner || isAdmin), isBanned:member?.status==='BANNED' };
}
// Only the owner and active club moderators receive membership queue updates.
async function applicationRecipients(db: Prisma.TransactionClient, communityId:string, ownerId:string) {
  const users=await db.user.findMany({where:{isBlocked:false,role:{not:'ADMIN'},OR:[{id:ownerId},{communityMemberships:{some:{communityId,status:'ACTIVE',role:'MODERATOR'}}}]},select:{id:true}});
  return users.map(user=>user.id);
}
// The community lock serializes application, withdrawal, review and member actions.
export async function applyToCommunity(id:string,userId:string) {
  const result=await prisma.$transaction(async db=>{
    await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;
    const a=await access(db,id,userId);
    if(a.isBanned)throw new CommunityError(403,'COMMUNITY_BANNED','Вы исключены из клуба');
    if(a.isMember||a.member?.status==='PENDING')return {membershipStatus:a.member?.status??'ACTIVE',recipientIds:[] as string[]};
    await db.communityMember.upsert({where:{communityId_userId:{communityId:id,userId}},create:{communityId:id,userId,status:'PENDING',role:'MEMBER'},update:{status:'PENDING',role:'MEMBER',joinedAt:new Date()}});
    const recipientIds=(await applicationRecipients(db,id,a.community.ownerId)).filter(recipientId=>recipientId!==userId);
    await Promise.all(recipientIds.map(recipientId=>createNotification(db,'COMMUNITY_JOIN_REQUEST',userId,recipientId,{communityId:id,preview:a.community.name})));
    return {membershipStatus:'PENDING',recipientIds};
  });
  await Promise.all(result.recipientIds.map(publishNotifications));
  return {ok:true,membershipStatus:result.membershipStatus};
}
export async function withdrawMembership(id:string,userId:string) {
  let removedChatId:string|null=null;
  const recipientIds=await prisma.$transaction(async db=>{
    await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;
    const a=await access(db,id,userId);
    if(a.isOwner)throw new CommunityError(409,'OWNER_MUST_TRANSFER','Сначала передайте владение клубом');
    await db.communityMember.deleteMany({where:{communityId:id,userId,status:{in:['ACTIVE','PENDING','DECLINED']}}});
    await db.eventParticipant.deleteMany({where:{userId,event:{communityId:id,startsAt:{gt:new Date()}}}});
    removedChatId=await revokeClubChat(db,id,userId);
    return applicationRecipients(db,id,a.community.ownerId);
  });
  await Promise.all(recipientIds.map(publishNotifications));
  await publishClubChat(removedChatId,userId);
}
export async function reviewApplication(id:string,userId:string,actorId:string,action:'ACCEPT'|'DECLINE') {
  let chatGroupId:string|null=null;
  const changed=await prisma.$transaction(async db=>{
    await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;
    const a=await access(db,id,actorId);
    if(!a.canManage)throw new CommunityError(403,'FORBIDDEN','Заявки рассматривает владелец или модератор клуба');
    const member=await db.communityMember.findUnique({where:{communityId_userId:{communityId:id,userId}}});
    if(!member||member.status!=='PENDING')throw new CommunityError(409,'APPLICATION_NOT_PENDING','Заявка уже рассмотрена или отозвана');
    await db.communityMember.update({where:{communityId_userId:{communityId:id,userId}},data:{status:action==='ACCEPT'?'ACTIVE':'DECLINED',role:'MEMBER',...(action==='ACCEPT'?{joinedAt:new Date()}:{})}});
    if(action==='ACCEPT')chatGroupId=await enrollClubChat(db,a.community,userId);
    await createNotification(db,action==='ACCEPT'?'COMMUNITY_JOIN_ACCEPTED':'COMMUNITY_JOIN_DECLINED',actorId,userId,{communityId:id,preview:a.community.name});
    return applicationRecipients(db,id,a.community.ownerId);
  });
  await Promise.all([...new Set([userId,...changed])].map(publishNotifications));
  await publishClubChat(chatGroupId);
}
export async function managed(id:string,userId:string,ownerOnly=false) { const a=await access(prisma,id,userId); if (!(ownerOnly?a.canEdit:a.canManage)) throw new CommunityError(403,'FORBIDDEN','Недостаточно прав в клубе'); return a; }
export function clubInput(body: Record<string, unknown>) {
  const read=(key:string,max:number,required=false)=>{if(typeof body[key]!=='string' && body[key]!==undefined) throw new CommunityError(400,'INVALID_INPUT','Некорректное поле'); const value=typeof body[key]==='string'?(body[key] as string).trim():''; if(value.length>max || required&&value.length<3) throw new CommunityError(400,'INVALID_INPUT','Проверьте длину полей'); return value;};
  const name=read('name',80,true).replace(/\s+/g,' ');
  if(!/[\p{L}\p{N}]/u.test(name)||/[\u0000-\u001f\u007f]/u.test(name))throw new CommunityError(400,'INVALID_INPUT','Название клуба должно содержать буквы или цифры');
  return {name,city:read('city',100),description:read('description',1000),rules:read('rules',10000)};
}
export function eventInput(body:Record<string,unknown>) { const title=typeof body.title==='string'?body.title.trim():''; const location=typeof body.location==='string'?body.location.trim():''; const description=typeof body.description==='string'?body.description.trim():''; const startsAt=new Date(String(body.startsAt)); const status=body.status??'PLANNED'; if(title.length<3||title.length>120||!location||location.length>300||description.length>5000||!Number.isFinite(startsAt.getTime())||!['PLANNED','COMPLETED','CANCELLED'].includes(String(status))) throw new CommunityError(400,'INVALID_EVENT','Проверьте название, место, дату и статус события'); return {title,location,description,startsAt,status:status as 'PLANNED'|'COMPLETED'|'CANCELLED'}; }

// Validate and reserve the avatar within the same transaction as club text changes.
export async function saveClub(userId:string, body:Record<string,unknown>, id?:string) {
 let chatGroupId:string|null=null;
 try { const result=await prisma.$transaction(async db=>{
  if(!id){await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;if(!await db.user.findFirst({where:{id:userId,role:{not:'ADMIN'},isBlocked:false},select:{id:true}}))throw new CommunityError(403,'FORBIDDEN','Служебной учётной записи нельзя создать клуб');}
  if(typeof body.avatarMediaId==='string')await lockMedia(db,[body.avatarMediaId]);
  if(id){await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;const a=await access(db,id,userId);if(!a.canEdit)throw new CommunityError(403,'FORBIDDEN','Недостаточно прав в клубе');}
  const fields=clubInput(body);let avatarUrl:string|null|undefined;
  if(body.avatarMediaId!==undefined){
   if(body.avatarMediaId===null)avatarUrl=null;
   else {
    if(typeof body.avatarMediaId!=='string'||!body.avatarMediaId)throw new CommunityError(400,'INVALID_MEDIA','Выберите фото клуба');
    const mediaId=body.avatarMediaId;
    const media=await db.mediaAsset.findUnique({where:{id:mediaId}});
    const url=`/api/media/${mediaId}`;
    const existing=await db.community.findFirst({where:{avatarUrl:url},select:{id:true}});
    if(!media||media.ownerId!==userId||!media.mimeType.startsWith('image/')||media.postId||media.motorcycleId||media.listingId||await db.userProfile.findFirst({where:{OR:[{avatarUrl:url},{coverUrl:url}]},select:{userId:true}})||await db.groupConversation.findFirst({where:{avatarUrl:url},select:{id:true}})||existing&&existing.id!==id)throw new CommunityError(400,'INVALID_MEDIA','Выберите собственное фото, не прикреплённое к другому объекту');
    avatarUrl=url;
   }
  }
  const data={...fields,...(avatarUrl!==undefined?{avatarUrl}:{})};
  const community=await (id?db.community.update({where:{id},data}):db.community.create({data:{...data,ownerId:userId,members:{create:{userId,role:'OWNER',status:'ACTIVE'}}}}));
  chatGroupId=(await ensureClubChat(db,community)).id;
  return community;
 }); await publishClubChat(chatGroupId); return result; } catch(error) {
  if(error instanceof Prisma.PrismaClientKnownRequestError && error.code==='P2002')throw new CommunityError(409,'COMMUNITY_NAME_EXISTS','Клуб с таким названием уже существует');
  throw error;
 }
}
