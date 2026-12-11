import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';

if (process.env.QA_ALLOW_WRITES !== '1') throw new Error('Use QA_ALLOW_WRITES=1 with a disposable local *_qa database.');
const database = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(database.hostname) || !database.pathname.endsWith('_qa')) throw new Error('Only a disposable local *_qa database is supported.');
process.env.NODE_ENV = 'test';
process.env.CLIENT_ORIGIN = 'http://localhost:5188';
process.env.AUTH_SECRET = 'disposable-recovery-qa-secret-not-production';
delete process.env.SMTP_HOST;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
const { prisma } = await import('../../dist/db/client.js');
const { createApp } = await import('../../dist/app.js');
const smtpSockets = new Set(), messages = [];
const smtp = createServer(socket => {
  smtpSockets.add(socket);socket.on('close', () => smtpSockets.delete(socket));
  let buffer = '', data = false;
  socket.write('220 localhost QA SMTP\r\n');
  socket.on('data', chunk => {
    buffer += chunk.toString();
    while (true) {
      if (data) {
        const end = buffer.indexOf('\r\n.\r\n');
        if (end < 0) break;
        messages.push(buffer.slice(0, end));buffer=buffer.slice(end+5);data=false;socket.write('250 Stored locally\r\n');
      } else {
        const end=buffer.indexOf('\r\n');if(end<0)break;
        const line=buffer.slice(0,end);buffer=buffer.slice(end+2);
        if (/^(EHLO|HELO)/i.test(line)) socket.write('250 localhost\r\n');
        else if (/^DATA$/i.test(line)) { data=true;socket.write('354 End with dot\r\n'); }
        else if (/^QUIT/i.test(line)) { socket.end('221 Bye\r\n');break; }
        else socket.write('250 OK\r\n');
      }
    }
  });
});
await new Promise(resolve => smtp.listen(0, '127.0.0.1', resolve));
const server=createApp().listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
const origin=`http://127.0.0.1:${server.address().port}`, ids=[], password='Recovery-QA-2026!';
let passed=0;
async function request(path,body,status) {
 const r=await fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const raw=await r.text(),json=raw?JSON.parse(raw):null;assert.equal(r.status,status,JSON.stringify(json));return {json,r};
}
async function test(label,fn){await fn();passed++;console.log('PASS',label);}
async function tokenFor(email) {
 const count=messages.length;
 await request('/api/auth/forgot-password',{email},202);
 for(let i=0;i<100 && messages.length===count;i++)await new Promise(r=>setTimeout(r,25));
 assert.equal(messages.length,count+1,'Local SMTP captured the reset email');
 const message=messages.at(-1), body=message.split(/\r?\n\r?\n/).slice(1).join('\r\n\r\n');
 const decoded=/Content-Transfer-Encoding: base64/i.test(message) ? Buffer.from(body,'base64').toString('utf8')
  : body.replace(/=\r?\n/g,'').replace(/=([0-9A-F]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
 const token=decoded.match(/#token=([\w-]{43})/)?.[1];assert.ok(token);return token;
}
try {
 const email=`recovery-${randomUUID()}@example.test`;
 const user=(await request('/api/auth/register',{email,password,displayName:'Recovery QA'},201)).json.user;ids.push(user.id);
 await test('unknown email is 404 with registration code, even without SMTP',async()=>{
  const {json,r}=await request('/api/auth/forgot-password',{email:`absent-${randomUUID()}@example.test`},404);
  assert.equal(json.error.code,'RESET_ACCOUNT_NOT_FOUND');assert.equal(r.headers.get('cache-control'),'no-store');
  assert.equal(await prisma.passwordResetToken.count({where:{userId:user.id}}),0);
 });
 await test('existing account reports unavailable mail configuration',async()=>{
  const {json}=await request('/api/auth/forgot-password',{email},503);assert.equal(json.error.code,'PASSWORD_RESET_UNAVAILABLE');
 });
 await test('malformed email stays a validation error',async()=>{await request('/api/auth/forgot-password',{email:'invalid'},400);});
 process.env.SMTP_HOST='127.0.0.1';process.env.SMTP_PORT=String(smtp.address().port);process.env.SMTP_FROM='qa@example.test';process.env.SMTP_LOCAL_CAPTURE='true';
 let token;
 await test('existing email is normalized and reset message delivered to local SMTP',async()=>{token=await tokenFor(' '+email.toUpperCase()+' ');});
 await test('one-time reset changes password and rejects replay',async()=>{
  await request('/api/auth/reset-password',{token,password,passwordConfirm:password},400);
  const next='Changed-QA-2026!';await request('/api/auth/reset-password',{token,password:next,passwordConfirm:next},204);
  await request('/api/auth/login',{email,password},401);await request('/api/auth/login',{email,password:next},200);
  await request('/api/auth/reset-password',{token,password:'Another-QA-2026!',passwordConfirm:'Another-QA-2026!'},400);
 });
 await test('reset before deletion deadline does not cancel deletion',async()=>{
  const deadline=new Date(Date.now()+86400_000);
  await prisma.user.update({where:{id:user.id},data:{deletionRequestedAt:new Date(),deletionScheduledAt:deadline}});
  token=await tokenFor(email);
  const next='Pending-QA-2026!';await request('/api/auth/reset-password',{token,password:next,passwordConfirm:next},204);
  assert.equal((await prisma.user.findUniqueOrThrow({where:{id:user.id}})).deletionScheduledAt.toISOString(),deadline.toISOString());
 });
 await test('expired deletion refuses both recovery request and existing reset token',async()=>{
  token=await tokenFor(email);
  await prisma.user.update({where:{id:user.id},data:{deletionScheduledAt:new Date(Date.now()-1000)}});
  const {json}=await request('/api/auth/forgot-password',{email},404);assert.equal(json.error.code,'RESET_ACCOUNT_NOT_FOUND');
  await request('/api/auth/reset-password',{token,password:'Expired-QA-2026!',passwordConfirm:'Expired-QA-2026!'},400);
 });
 console.log(JSON.stringify({suite:'recovery',passed,status:'PASS',smtp:'local capture only'}));
} finally {
 await prisma.user.deleteMany({where:{id:{in:ids}}});await prisma.$disconnect();
 server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
 for(const s of smtpSockets)s.destroy();await new Promise(resolve=>smtp.close(resolve));
}
