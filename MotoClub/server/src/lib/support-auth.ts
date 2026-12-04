import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Response } from 'express';
import { sessionCookieOptions } from './auth.js';
const lifetime = 30 * 60;
const name = 'motoclub_support';
const key = () => { const value = process.env.AUTH_SECRET; if(process.env.NODE_ENV === 'production' && (!value || value.length < 32)) throw new Error('AUTH_SECRET must contain at least 32 characters'); return value || 'motoclub-local-development-secret-change-before-deploy'; };
const sign = (value:string) => createHmac('sha256',key()).update('support:'+value).digest();
export function issueSupportSession(response:Response,userId:string,sessionVersion:number) {
 const payload=Buffer.from(JSON.stringify({sub:userId,version:sessionVersion,scope:'blocked-support',exp:Math.floor(Date.now()/1000)+lifetime})).toString('base64url');
 response.clearCookie('motoclub_session',{...sessionCookieOptions(),maxAge:undefined});
 response.cookie(name,payload+'.'+sign(payload).toString('base64url'),{...sessionCookieOptions(),path:'/api/support',maxAge:lifetime*1000});
}
export function readSupportSession(token:string) {
 try { const parts=token.split('.'); if(parts.length!==2)return null; const [payload,signature]=parts; const expected=sign(payload!);const actual=Buffer.from(signature!,'base64url');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
 const data=JSON.parse(Buffer.from(payload!,'base64url').toString('utf8'));return data.scope==='blocked-support'&&typeof data.sub==='string'&&Number.isSafeInteger(data.version)&&typeof data.exp==='number'&&data.exp>Date.now()/1000 ? {userId:data.sub as string,version:data.version as number}:null;
 }catch{return null;}
}

export function clearSupportSession(response:Response) {
 const {maxAge:_age,...options}=sessionCookieOptions();
 response.clearCookie(name,{...options,path:'/api/support'});
}
