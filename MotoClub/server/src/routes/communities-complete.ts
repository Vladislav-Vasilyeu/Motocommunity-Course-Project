import { ClubChatError, joinClubChat, enrollClubChat, revokeClubChat, ensureClubChat, publishClubChat } from '../services/club-chat.service.js';
import { notifyUser } from '../services/realtime.js';
import { Router, type ErrorRequestHandler } from 'express';
import { prisma } from '../db/client.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { listCommunities } from '../services/community-list.service.js';
import { access, managed, CommunityError, saveClub, eventInput, publicUser, applyToCommunity, withdrawMembership, reviewApplication } from '../services/communities-complete.service.js';
export const communitiesCompleteRouter=Router();
const r=communitiesCompleteRouter;
const param=(value:unknown)=>String(value);
r.get('/api/communities', optionalAuth, async (q,s)=>{
 const search=typeof(q.query.q??q.query.search)==='string'?String(q.query.q??q.query.search).trim().slice(0,100):'';
 const number=(value:unknown,fallback:number)=>Number.isFinite(Number(value))?Number(value):fallback;
 const limit=Math.floor(Math.min(200,Math.max(1,number(q.query.limit,100)||100))),offset=Math.floor(Math.max(0,number(q.query.offset,0)));
 const scope=q.query.scope;
 if(scope!==undefined&&scope!=='all'){
  if(scope!=='owned'&&scope!=='joined'&&scope!=='pending'&&scope!=='discover')throw new CommunityError(400,'INVALID_INPUT','Неизвестный список клубов');
  s.json(await listCommunities(scope,q.userId,search,limit,offset));return;
 }
 s.json({communities:await prisma.community.findMany({where:search?{OR:[{name:{contains:search,mode:'insensitive'}},{city:{contains:search,mode:'insensitive'}},{description:{contains:search,mode:'insensitive'}}]}:{},orderBy:{createdAt:'desc'},take:limit,skip:offset,include:{_count:{select:{members:{where:{status:'ACTIVE',user:{role:{not:'ADMIN'}}}},posts:true}}}})});
});
r.post('/api/communities',requireAuth,async(q,s)=>{const community=await saveClub(q.userId!,q.body??{});s.status(201).json({community});});
r.get('/api/communities/:id',optionalAuth,async(q,s)=>{const {member,...detail}=await access(prisma,param(q.params.id),q.userId);s.json({...detail,membershipRole:detail.isOwner?'OWNER':member?.status==='ACTIVE'?member.role:null});});
r.patch('/api/communities/:id',requireAuth,async(q,s)=>{const id=param(q.params.id);s.json({community:await saveClub(q.userId!,q.body??{},id)});});
r.delete('/api/communities/:id',requireAuth,async(q,s)=>{const id=param(q.params.id);await managed(id,q.userId!,true);const chat=await prisma.groupConversation.findUnique({where:{communityId:id},select:{id:true,members:{select:{userId:true}}}});await prisma.community.delete({where:{id}});if(chat)await Promise.all(chat.members.map(member=>notifyUser(member.userId,'group:removed',{groupId:chat.id})));s.json({ok:true});});
r.post('/api/communities/:id/chat/join',requireAuth,async(q,s)=>{s.json({group:await joinClubChat(param(q.params.id),q.userId!)});});
r.post('/api/communities/:id/join',requireAuth,async(q,s)=>{s.json(await applyToCommunity(param(q.params.id),q.userId!));});
r.delete('/api/communities/:id/membership',requireAuth,async(q,s)=>{await withdrawMembership(param(q.params.id),q.userId!);s.json({ok:true});});
r.get('/api/communities/:id/members',optionalAuth,async(q,s)=>{const id=param(q.params.id);const a=await access(prisma,id,q.userId);const members=await prisma.communityMember.findMany({where:{communityId:id,user:{role:{not:'ADMIN'}},status:{in:a.canManage?['ACTIVE','BANNED']:['ACTIVE']}},include:{user:{select:publicUser}},orderBy:{joinedAt:'asc'},take:500});const applications=a.canManage?await prisma.communityMember.findMany({where:{communityId:id,status:'PENDING',user:{role:{not:'ADMIN'}}},include:{user:{select:publicUser}},orderBy:{joinedAt:'asc'},take:500}):[];s.json({members,applications,owner:a.community.owner});});
r.patch('/api/communities/:id/applications/:userId',requireAuth,async(q,s)=>{const action=q.body?.action;if(action!=='ACCEPT'&&action!=='DECLINE')throw new CommunityError(400,'INVALID_ACTION','Неизвестное действие');await reviewApplication(param(q.params.id),param(q.params.userId),q.userId!,action);s.json({ok:true});});
r.patch('/api/communities/:id/members/:userId',requireAuth,async(q,s)=>{const id=param(q.params.id),userId=param(q.params.userId), action=q.body?.action; if(!['PROMOTE','DEMOTE','BAN','UNBAN','REMOVE','TRANSFER'].includes(action)) throw new CommunityError(400,'INVALID_ACTION','Неизвестное действие');
 let chatGroupId:string|null=null;
 await prisma.$transaction(async db=>{await db.$queryRaw`SELECT id FROM "Community" WHERE id = ${id} FOR UPDATE`;const a=await access(db,id,q.userId);if(!a.canManage)throw new CommunityError(403,'FORBIDDEN','Недостаточно прав');if(userId===a.community.ownerId||userId===q.userId)throw new CommunityError(403,'PROTECTED_MEMBER','Нельзя изменить владельца или себя этим действием');const target=await db.communityMember.findUnique({where:{communityId_userId:{communityId:id,userId}}});if(!target)throw new CommunityError(404,'MEMBER_NOT_FOUND','Участник не найден');if(target.status==='PENDING'||target.status==='DECLINED')throw new CommunityError(409,'APPLICATION_REVIEW_REQUIRED','Используйте рассмотрение заявки');if(['PROMOTE','DEMOTE','TRANSFER'].includes(action)&&!a.canEdit || target.role==='MODERATOR'&&!a.canEdit)throw new CommunityError(403,'FORBIDDEN','Только владелец может управлять модераторами');
 if(action==='TRANSFER'){await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;const recipient=await db.user.findFirst({where:{id:userId,role:{not:'ADMIN'},isBlocked:false},select:{id:true}});if(!recipient)throw new CommunityError(403,'FORBIDDEN','Служебной учётной записи нельзя передать клуб');if(!a.isOwner||target.status!=='ACTIVE')throw new CommunityError(403,'FORBIDDEN','Передать клуб может только владелец активному участнику');await db.communityMember.upsert({where:{communityId_userId:{communityId:id,userId:q.userId!}},create:{communityId:id,userId:q.userId!,role:'MEMBER'},update:{role:'MEMBER',status:'ACTIVE'}});await db.community.update({where:{id},data:{ownerId:userId}});await db.communityMember.update({where:{communityId_userId:{communityId:id,userId}},data:{role:'OWNER',status:'ACTIVE'}});}
 else if(action==='REMOVE')await db.communityMember.delete({where:{communityId_userId:{communityId:id,userId}}});
 else {if(action==='PROMOTE'&&target.status!=='ACTIVE')throw new CommunityError(400,'MEMBER_BANNED','Сначала разблокируйте участника');await db.communityMember.update({where:{communityId_userId:{communityId:id,userId}},data:action==='PROMOTE'?{role:'MODERATOR'}:action==='DEMOTE'?{role:'MEMBER'}:{status:action==='BAN'?'BANNED':'ACTIVE',role:'MEMBER'}});}
 if(action==='BAN'||action==='REMOVE'){
   await db.eventParticipant.deleteMany({where:{userId,event:{communityId:id}}});
   chatGroupId=await revokeClubChat(db,id,userId);
 }
 if(action==='TRANSFER'){
   const club=await db.community.findUniqueOrThrow({where:{id},select:{id:true,name:true,ownerId:true}});
   const group=await ensureClubChat(db,club);chatGroupId=group.id;
   await db.groupMember.updateMany({where:{groupId:group.id,role:'OWNER'},data:{role:'MEMBER'}});
   await db.groupMember.updateMany({where:{groupId:group.id,userId},data:{role:'OWNER'}});
 }
 });await publishClubChat(chatGroupId,action==='BAN'||action==='REMOVE'?userId:undefined);s.json({ok:true});});
r.get('/api/communities/:id/events',optionalAuth,async(q,s)=>{const id=param(q.params.id);await access(prisma,id,q.userId);const events=await prisma.communityEvent.findMany({where:{communityId:id},include:{organizer:{select:publicUser},participants:{select:{userId:true,user:{select:publicUser}}}},orderBy:{startsAt:'desc'},take:100});s.json({events:events.map(event=>({...event,isJoined:event.participants.some(p=>p.userId===q.userId)}))});});
r.post('/api/communities/:id/events',requireAuth,async(q,s)=>{const id=param(q.params.id);await managed(id,q.userId!);s.status(201).json({event:await prisma.communityEvent.create({data:{...eventInput(q.body??{}),communityId:id,organizerId:q.userId!}})});});
r.patch('/api/communities/:id/events/:eventId',requireAuth,async(q,s)=>{const id=param(q.params.id);await managed(id,q.userId!);const changed=await prisma.communityEvent.updateMany({where:{id:param(q.params.eventId),communityId:id},data:eventInput(q.body??{})});if(!changed.count)throw new CommunityError(404,'EVENT_NOT_FOUND','Событие не найдено');s.json({ok:true});});
r.delete('/api/communities/:id/events/:eventId',requireAuth,async(q,s)=>{const id=param(q.params.id);await managed(id,q.userId!);await prisma.communityEvent.deleteMany({where:{id:param(q.params.eventId),communityId:id}});s.json({ok:true});});
r.post('/api/communities/:id/events/:eventId/attendance',requireAuth,async(q,s)=>{const id=param(q.params.id),eventId=param(q.params.eventId);const a=await access(prisma,id,q.userId);if(!a.isMember||a.isBanned)throw new CommunityError(403,'MEMBERSHIP_REQUIRED','Вступите в клуб');const event=await prisma.communityEvent.findFirst({where:{id:eventId,communityId:id}});if(!event)throw new CommunityError(404,'EVENT_NOT_FOUND','Событие не найдено');if(event.status!=='PLANNED'||event.startsAt<new Date())throw new CommunityError(409,'EVENT_CLOSED','Запись на событие закрыта');await prisma.eventParticipant.upsert({where:{eventId_userId:{eventId,userId:q.userId!}},create:{eventId,userId:q.userId!},update:{}});s.json({ok:true});});
r.delete('/api/communities/:id/events/:eventId/attendance',requireAuth,async(q,s)=>{await access(prisma,param(q.params.id),q.userId);await prisma.eventParticipant.deleteMany({where:{eventId:param(q.params.eventId),userId:q.userId!,event:{communityId:param(q.params.id)}}});s.json({ok:true});});
const errors:ErrorRequestHandler=(e,_q,s,next)=>{if(e instanceof CommunityError||e instanceof ClubChatError){s.status(e.status).json({error:{code:e.code,message:e.message}});return;}next(e);};r.use(errors);
