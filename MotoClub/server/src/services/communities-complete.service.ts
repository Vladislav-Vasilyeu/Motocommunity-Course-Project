import { prisma } from '../db/client.js';
import { Prisma } from '../generated/prisma/client.js';
import { createNotification, publishNotifications } from './notifications.service.js';
export class CommunityError extends Error { constructor(public status:number, public code:string, message:string) { super(message); } }
export const publicUser = { id:true, displayName:true, profile:{select:{city:true, avatarUrl:true}} } as const;
export async function access(db: Prisma.TransactionClient, id:string, userId?:string) {
  const community = await db.community.findUnique({where:{id},include:{owner:{select:publicUser},_count:{select:{members:{where:{status:'ACTIVE'}},posts:true}}}});
  if (!community) throw new CommunityError(404,'COMMUNITY_NOT_FOUND','Клуб не найден');
  const member = userId ? await db.communityMember.findUnique({where:{communityId_userId:{communityId:id,userId}}}) : null;
  const actor = userId ? await db.user.findUnique({where:{id:userId},select:{role:true,isBlocked:true}}) : null;
  const isOwner = community.ownerId === userId;
  const isAdmin = actor?.role === 'ADMIN' && !actor.isBlocked;
  const canManage = !!actor && !actor.isBlocked && (isOwner || isAdmin || member?.status === 'ACTIVE' && member.role === 'MODERATOR');
  return { community, member, membershipStatus:member?.status??null, isMember:isOwner || member?.status === 'ACTIVE', isOwner, isAdmin, canManage, canEdit:!!actor && !actor.isBlocked && (isOwner || isAdmin), isBanned:member?.status==='BANNED' };
}
// The community lock serializes application, withdrawal, review and member actions.
export async function applyToCommunity(id:string,userId:string) {
  const result=await prisma.$transaction(async db=>{
    await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;
    const a=await access(db,id,userId);
    if(a.isBanned)throw new CommunityError(403,'COMMUNITY_BANNED','Вы исключены из клуба');
    if(a.isMember||a.member?.status==='PENDING')return {membershipStatus:a.member?.status??'ACTIVE',recipientId:null};
    await db.communityMember.upsert({where:{communityId_userId:{communityId:id,userId}},create:{communityId:id,userId,status:'PENDING',role:'MEMBER'},update:{status:'PENDING',role:'MEMBER',joinedAt:new Date()}});
    await createNotification(db,'COMMUNITY_JOIN_REQUEST',userId,a.community.ownerId,{communityId:id,preview:a.community.name});
    return {membershipStatus:'PENDING',recipientId:a.community.ownerId};
  });
  if(result.recipientId)await publishNotifications(result.recipientId);
  return {ok:true,membershipStatus:result.membershipStatus};
}
export async function withdrawMembership(id:string,userId:string) {
  const recipientId=await prisma.$transaction(async db=>{
    await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;
    const a=await access(db,id,userId);
    if(a.isOwner)throw new CommunityError(409,'OWNER_MUST_TRANSFER','Сначала передайте владение клубом');
    await db.communityMember.deleteMany({where:{communityId:id,userId,status:{in:['ACTIVE','PENDING','DECLINED']}}});
    await db.eventParticipant.deleteMany({where:{userId,event:{communityId:id,startsAt:{gt:new Date()}}}});
    return a.community.ownerId;
  });
  await publishNotifications(recipientId);
}
export async function reviewApplication(id:string,userId:string,actorId:string,action:'ACCEPT'|'DECLINE') {
  const changed=await prisma.$transaction(async db=>{
    await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;
    const a=await access(db,id,actorId);
    if(!a.canEdit)throw new CommunityError(403,'FORBIDDEN','Заявки рассматривает владелец клуба');
    const member=await db.communityMember.findUnique({where:{communityId_userId:{communityId:id,userId}}});
    if(!member||member.status!=='PENDING')throw new CommunityError(409,'APPLICATION_NOT_PENDING','Заявка уже рассмотрена или отозвана');
    await db.communityMember.update({where:{communityId_userId:{communityId:id,userId}},data:{status:action==='ACCEPT'?'ACTIVE':'DECLINED',role:'MEMBER',...(action==='ACCEPT'?{joinedAt:new Date()}:{})}});
    await createNotification(db,action==='ACCEPT'?'COMMUNITY_JOIN_ACCEPTED':'COMMUNITY_JOIN_DECLINED',actorId,userId,{communityId:id,preview:a.community.name});
    return true;
  });
  if(changed)await publishNotifications(userId);
}
export async function managed(id:string,userId:string,ownerOnly=false) { const a=await access(prisma,id,userId); if (!(ownerOnly?a.canEdit:a.canManage)) throw new CommunityError(403,'FORBIDDEN','Недостаточно прав в клубе'); return a; }
export function clubInput(body: Record<string, unknown>) {
  const read=(key:string,max:number,required=false)=>{if(typeof body[key]!=='string' && body[key]!==undefined) throw new CommunityError(400,'INVALID_INPUT','Некорректное поле'); const value=typeof body[key]==='string'?(body[key] as string).trim():''; if(value.length>max || required&&value.length<3) throw new CommunityError(400,'INVALID_INPUT','Проверьте длину полей'); return value;};
  return {name:read('name',80,true),city:read('city',100),description:read('description',1000),rules:read('rules',10000)};
}
export function eventInput(body:Record<string,unknown>) { const title=typeof body.title==='string'?body.title.trim():''; const location=typeof body.location==='string'?body.location.trim():''; const description=typeof body.description==='string'?body.description.trim():''; const startsAt=new Date(String(body.startsAt)); const status=body.status??'PLANNED'; if(title.length<3||title.length>120||!location||location.length>300||description.length>5000||!Number.isFinite(startsAt.getTime())||!['PLANNED','COMPLETED','CANCELLED'].includes(String(status))) throw new CommunityError(400,'INVALID_EVENT','Проверьте название, место, дату и статус события'); return {title,location,description,startsAt,status:status as 'PLANNED'|'COMPLETED'|'CANCELLED'}; }
