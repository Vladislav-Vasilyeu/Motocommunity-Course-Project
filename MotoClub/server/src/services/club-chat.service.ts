import { prisma } from '../db/client.js';
import type { Prisma } from '../generated/prisma/client.js';
import { notifyUser } from './realtime.js';

export class ClubChatError extends Error { constructor(public status:number, public code:string, message:string) { super(message); } }
type Club = {id:string;name:string;ownerId:string};

/** Caller holds the Community row lock (or has just created that community). */
export async function ensureClubChat(tx:Prisma.TransactionClient, club:Club) {
  return tx.groupConversation.upsert({where:{communityId:club.id},create:{communityId:club.id,name:club.name,ownerId:club.ownerId,members:{create:{userId:club.ownerId,role:'OWNER'}}},update:{name:club.name,ownerId:club.ownerId},select:{id:true,name:true,communityId:true,ownerId:true}});
}
export async function enrollClubChat(tx:Prisma.TransactionClient,club:Club,userId:string) {
  const eligible=await tx.user.findFirst({where:{id:userId,isBlocked:false,role:{not:'ADMIN'}},select:{id:true}});
  if(!eligible)return null;
  const group=await ensureClubChat(tx,club);
  await tx.$queryRaw`SELECT id FROM "GroupConversation" WHERE id = ${group.id} FOR UPDATE`;
  await tx.groupMember.upsert({where:{groupId_userId:{groupId:group.id,userId}},create:{groupId:group.id,userId,role:userId===club.ownerId?'OWNER':'MEMBER'},update:{role:userId===club.ownerId?'OWNER':'MEMBER'}});
  return group.id;
}
export async function revokeClubChat(tx:Prisma.TransactionClient,communityId:string,userId:string) {
  const group=await tx.groupConversation.findUnique({where:{communityId},select:{id:true}});
  if(!group)return null;
  await tx.$queryRaw`SELECT id FROM "GroupConversation" WHERE id = ${group.id} FOR UPDATE`;
  await tx.groupMember.deleteMany({where:{groupId:group.id,userId}});
  await tx.notification.deleteMany({where:{groupId:group.id,recipientId:userId}});
  return group.id;
}
export async function publishClubChat(groupId:string|null, removedUserId?:string) {
  if(!groupId)return;
  if(removedUserId)await notifyUser(removedUserId,'group:removed',{groupId});
  const members=await prisma.groupMember.findMany({where:{groupId},select:{userId:true}});
  await Promise.all(members.map(member=>notifyUser(member.userId,'group:changed',{groupId})));
}
export async function joinClubChat(communityId:string,userId:string) {
  const group=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "Community" WHERE id = ${communityId} FOR UPDATE`;
    const club=await tx.community.findUnique({where:{id:communityId},select:{id:true,name:true,ownerId:true}});
    const member=await tx.communityMember.findUnique({where:{communityId_userId:{communityId,userId}},select:{status:true}});
    const actor=await tx.user.findFirst({where:{id:userId,isBlocked:false,role:{not:'ADMIN'}},select:{id:true}});
    if(!club||!actor||club.ownerId!==userId&&member?.status!=='ACTIVE')throw new ClubChatError(403,'MEMBERSHIP_REQUIRED','Для чата необходимо вступить в клуб');
    await enrollClubChat(tx,club,userId);
    return tx.groupConversation.findUniqueOrThrow({where:{communityId},select:{id:true,name:true,communityId:true}});
  });
  await publishClubChat(group.id);
  return group;
}
