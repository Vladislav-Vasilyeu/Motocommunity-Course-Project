import type { Prisma } from '../generated/prisma/client.js';
import { prisma } from '../db/client.js';
import { CommunityError } from './communities-complete.service.js';
import { requireAdmin } from './admin.service.js';
const publicSelect={id:true,message:true,blockReason:true,status:true,reply:true,createdAt:true,updatedAt:true} as const;
export async function supportOverview(userId:string){const user=await prisma.user.findUniqueOrThrow({where:{id:userId},select:{displayName:true,isBlocked:true,blockReason:true}});return {...user,appeals:await prisma.supportAppeal.findMany({where:{userId},select:publicSelect,orderBy:{createdAt:'desc'},take:50})};}
export async function createAppeal(userId:string,message:unknown){
 if(typeof message!=='string'||message.trim().length<10||message.trim().length>3000)throw new CommunityError(400,'INVALID_APPEAL','Обращение должно содержать от 10 до 3000 символов');
 return prisma.$transaction(async db=>{
 await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
 const user=await db.user.findUniqueOrThrow({where:{id:userId},select:{isBlocked:true,blockReason:true}});
 if(!user.isBlocked)throw new CommunityError(409,'ACCOUNT_UNBLOCKED','Аккаунт уже разблокирован. Войдите снова');
 if(await db.supportAppeal.count({where:{userId,status:'OPEN'}}))throw new CommunityError(409,'APPEAL_PENDING','Дождитесь ответа на предыдущее обращение');
 if(await db.supportAppeal.count({where:{userId,createdAt:{gte:new Date(Date.now()-24*60*60*1000)}}})>=3)throw new CommunityError(429,'APPEAL_RATE_LIMIT','Можно отправить не более трёх обращений за сутки');
 return db.supportAppeal.create({data:{userId,message:message.trim(),blockReason:user.blockReason},select:publicSelect});
 });
}
export async function listAppeals(actorId:string,query:Record<string,unknown>){
 await requireAdmin(prisma,actorId);
 const status=String(query.status??'OPEN');
 if(!['OPEN','ANSWERED','ALL'].includes(status))throw new CommunityError(400,'INVALID_INPUT','Неизвестный статус');
 const positiveInteger=(value:unknown,fallback:number)=>{const number=Number(value??fallback);return Number.isSafeInteger(number)&&number>0?number:fallback;};
 const pageSize=Math.min(50,positiveInteger(query.pageSize,20));
 const requestedPage=positiveInteger(query.page,1);
 const search=typeof query.q==='string'?query.q.trim().slice(0,100):'';
 const where:Prisma.SupportAppealWhereInput={
  ...(status==='ALL'?{}:{status}),
  ...(search?{OR:[{message:{contains:search,mode:'insensitive'}},{reply:{contains:search,mode:'insensitive'}},{user:{displayName:{contains:search,mode:'insensitive'}}},{user:{email:{contains:search,mode:'insensitive'}}}]}:{}),
 };
 return prisma.$transaction(async db=>{
  const total=await db.supportAppeal.count({where});
  const pages=Math.max(1,Math.ceil(total/pageSize));
  const page=Math.min(requestedPage,pages);
  const appeals=await db.supportAppeal.findMany({where,include:{user:{select:{id:true,displayName:true,email:true,isBlocked:true,blockReason:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*pageSize,take:pageSize});
  return {appeals,pagination:{page,pageSize,total,pages}};
 });
}
export async function answerAppeal(actorId:string,id:string,body:Record<string,unknown>){
 if(typeof body.reply!=='string'||body.reply.trim().length<2||body.reply.trim().length>3000||!['OPEN','ANSWERED'].includes(String(body.status))||(body.unblock!==undefined&&typeof body.unblock!=='boolean'))throw new CommunityError(400,'INVALID_APPEAL_REPLY','Ответ должен содержать от 2 до 3000 символов');
 return prisma.$transaction(async db=>{await requireAdmin(db,actorId);const appeal=await db.supportAppeal.findUnique({where:{id}});if(!appeal)throw new CommunityError(404,'APPEAL_NOT_FOUND','Обращение не найдено');
 if(body.unblock)await db.user.updateMany({where:{id:appeal.userId,isBlocked:true},data:{isBlocked:false,blockReason:'',sessionVersion:{increment:1}}});
 return db.supportAppeal.update({where:{id},data:{reply:(body.reply as string).trim(),status:body.status as string,reviewerId:actorId}});});
}
