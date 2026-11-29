import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { randomBytes } from 'node:crypto';

const serverFile=fileURLToPath(new URL('../server/index.mjs',import.meta.url));
const requiredScopes=['openid','email','profile','https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.force-ssl'];
let child,base,cookie,tempDir,output='',errors='';

async function freePort(){
 const probe=net.createServer();
 await new Promise((resolve,reject)=>probe.once('error',reject).listen(0,'127.0.0.1',resolve));
 const port=probe.address().port;
 await new Promise(resolve=>probe.close(resolve));
 return port;
}
async function waitForServer(){
 const deadline=Date.now()+10000;
 while(Date.now()<deadline){
  try{const r=await fetch(base+'/api/oauth/google/status?purpose=youtube');if(r.status===200)return;}
  catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw new Error('OAuth test server did not start. '+errors);
}

test('OAuth authorization, refresh, origin protection, audit and revocation',async()=>{
 tempDir=await mkdtemp(join(tmpdir(),'hub-oauth-server-test-'));
 const port=await freePort();base='http://127.0.0.1:'+port;
 const preload=join(tempDir,'mock-provider.mjs');
 const scope=requiredScopes.join(' ');
 const mock=`const scope=${JSON.stringify(scope)};
 let failNextRefresh=true;\n globalThis.fetch=async(input,init={})=>{
  const url=typeof input==='string'?input:input.url;
  if(url==='https://oauth2.googleapis.com/token'){
   const body=new URLSearchParams(init.body||'');
   if(body.get('grant_type')==='authorization_code')return new Response(JSON.stringify({access_token:'access-initial',refresh_token:'refresh-test',expires_in:1,scope}),{status:200,headers:{'content-type':'application/json'}});
   if(body.get('grant_type')==='refresh_token'&&failNextRefresh){failNextRefresh=false;return new Response(JSON.stringify({error:'temporarily_unavailable'}),{status:503,headers:{'content-type':'application/json'}});}\n   if(body.get('grant_type')==='refresh_token')return new Response(JSON.stringify({access_token:'access-refreshed',refresh_token:'refresh-test-rotated',expires_in:3600,scope}),{status:200,headers:{'content-type':'application/json'}});
  }
  if(url==='https://openidconnect.googleapis.com/v1/userinfo')return new Response(JSON.stringify({sub:'user-1',email:'admin@example.com',name:'OAuth Test'}),{status:200,headers:{'content-type':'application/json'}});
  if(url==='https://oauth2.googleapis.com/revoke')return new Response('',{status:200});
  throw new Error('Unexpected provider request: '+url);
 };
 `;
 await writeFile(preload,mock);
 const key=randomBytes(32).toString('hex');
 child=spawn(process.execPath,['--import',preload,serverFile],{env:{
  ...process.env,PORT:String(port),PUBLIC_URL:base,NODE_ENV:'development',
  GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',
  OAUTH_TOKEN_ENCRYPTION_KEY:key,OAUTH_STORE_PATH:join(tempDir,'sessions.enc'),
  OAUTH_AUDIT_PATH:join(tempDir,'audit.jsonl'),OAUTH_AUDIT_ADMIN_EMAILS:'admin@example.com'
 }});
 child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
 child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>errors+=v);child.on('exit',(code,signal)=>{output+='\\nCHILD_EXIT '+code+' '+signal;});
 try{
  await waitForServer();
  let crossSite;try{crossSite=await fetch(base+'/api/oauth/google/start?purpose=youtube',{redirect:'manual',headers:{'sec-fetch-site':'cross-site'}});}catch(error){throw new Error('Cross-site request failed: '+String(error)+' cause='+String(error.cause)+' stdout='+output+' stderr='+errors);}
  assert.equal(crossSite.status,400,'cross-site OAuth initiation must be rejected');
  const invalidPurpose=await fetch(base+'/api/oauth/google/start?purpose=admin',{redirect:'manual',headers:{'sec-fetch-site':'same-origin'}});
  assert.equal(invalidPurpose.status,400,'unknown OAuth purpose must be rejected');
  const start=await fetch(base+'/api/oauth/google/start?purpose=youtube',{redirect:'manual',headers:{'sec-fetch-site':'same-origin'}});
  assert.equal(start.status,302);
  cookie=(start.headers.get('set-cookie')||'').split(';')[0];
  assert.match(cookie,/^hub_session=[a-f0-9]{64}$/);
  const authUrl=new URL(start.headers.get('location'));
  assert.equal(authUrl.searchParams.get('code_challenge_method'),'S256');
  const callback=await fetch(base+'/api/oauth/google/callback?state='+encodeURIComponent(authUrl.searchParams.get('state'))+'&code=authorization-code',{headers:{cookie}});
  assert.equal(callback.status,200);
  const temporaryStatus=await fetch(base+'/api/oauth/google/status?purpose=youtube',{headers:{cookie}});
  const temporaryAccount=await temporaryStatus.json();
  assert.equal(temporaryStatus.status,503,'temporary provider outage must not delete the saved connection');
  assert.equal(temporaryAccount.connected,true);
  assert.equal(temporaryAccount.stale,true);
  assert.equal(temporaryAccount.profile.email,'admin@example.com');
  const status=await fetch(base+'/api/oauth/google/status?purpose=youtube',{headers:{cookie}});
  const account=await status.json();
  assert.equal(status.status,200);
  assert.equal(account.connected,true);
  assert.equal(account.profile.email,'admin@example.com');
  assert.ok(account.expiresAt>Date.now()+30*60*1000,'expired access token should be refreshed before status is returned');
  assert.equal(account.scope,scope);
  assert.equal(Object.hasOwn(account,'accessToken'),false,'access token must never be returned to the browser');
  const audit=await fetch(base+'/api/oauth/audit?limit=20',{headers:{cookie}});
  const auditData=await audit.json();
  assert.equal(audit.status,200);
  assert.ok(auditData.entries.some(entry=>entry.event==='connected'));
  const rejected=await fetch(base+'/api/oauth/google/disconnect?purpose=youtube',{method:'POST',headers:{cookie,origin:'https://attacker.example','content-type':'application/json'},body:'{}'});
  assert.equal(rejected.status,403,'cross-origin disconnect must be rejected');
  const disconnected=await fetch(base+'/api/oauth/google/disconnect?purpose=youtube',{method:'POST',headers:{cookie,origin:base,'content-type':'application/json'},body:'{}'});
  const result=await disconnected.json();
  assert.equal(disconnected.status,200);
  assert.equal(result.connected,false);
  assert.equal(result.revoked,true);
  const finalStatus=await fetch(base+'/api/oauth/google/status?purpose=youtube',{headers:{cookie}});
  assert.equal((await finalStatus.json()).connected,false);
 } finally {
  if(child&&!child.killed){child.kill('SIGTERM');await new Promise(resolve=>child.once('exit',resolve));}
  await rm(tempDir,{recursive:true,force:true});
 }
});
