import http from 'node:http';
import dgram from 'node:dgram';
import { randomBytes, createHash, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { readFile, stat, writeFile, mkdir, rename, chmod } from 'node:fs/promises';
import { extname, join, normalize, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DIST = join(ROOT, 'dist');
const PORT = Number(process.env.PORT || process.argv[2] || 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const OAUTH_STORE_PATH = process.env.OAUTH_STORE_PATH || join(ROOT,'data','oauth-sessions.enc');
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const sessions = new Map();
const OAUTH_AUDIT_PATH=process.env.OAUTH_AUDIT_PATH||join(ROOT,'data','oauth-audit.jsonl');
let auditQueue=Promise.resolve();
function audit(event,provider,purpose='',details={}){
  const events=new Set(['connected','authorization_denied','callback_rejected','callback_error','disconnected']);
  const providersAllowed=new Set(['google','twitch','discord']);
  const record={timestamp:new Date().toISOString(),event:events.has(event)?event:'security_event',provider:providersAllowed.has(provider)?provider:'unknown',purpose:['youtube','meet','default'].includes(purpose)?purpose:'default',details:{}};
  if(Array.isArray(details.scopes))record.details.scopes=details.scopes.map(String).filter(v=>v.length<160).slice(0,30);
  if(details.reason)record.details.reason=['access_denied','invalid_state_or_session','oauth_exchange_failed','provider_error'].includes(details.reason)?details.reason:'provider_error';
  const operation=async()=>{await mkdir(dirname(OAUTH_AUDIT_PATH),{recursive:true});await writeFile(OAUTH_AUDIT_PATH,JSON.stringify(record)+'\n',{flag:'a',mode:0o600});await chmod(OAUTH_AUDIT_PATH,0o600);};
  auditQueue=auditQueue.then(operation,operation).catch(error=>{console.error('OAuth audit write failed:',error.message);});
  return auditQueue;
}
async function readAudit(limit=100){
  try{return (await readFile(OAUTH_AUDIT_PATH,'utf8')).split(/\r?\n/).filter(Boolean).slice(-limit).flatMap(line=>{try{return [JSON.parse(line)];}catch{return [];}});}
  catch(error){if(error.code==='ENOENT')return [];throw error;}
}
function isAuditAdmin(session){
  const allowed=new Set((process.env.OAUTH_AUDIT_ADMIN_EMAILS||'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean));
  return !!allowed.size&&!!session&&[...session.tokens.values()].some(entry=>allowed.has(String(entry.profile?.email||'').toLowerCase()));
}
const pendingStates = new Map();
const providers = {
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    profile: 'https://openidconnect.googleapis.com/v1/userinfo',
    scopes: ['openid','email','profile','https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.force-ssl','https://www.googleapis.com/auth/meetings.space.readonly','https://www.googleapis.com/auth/meetings.space.created'],
  },
  twitch: {
    clientId: process.env.TWITCH_CLIENT_ID,
    clientSecret: process.env.TWITCH_CLIENT_SECRET,
    authorize: 'https://id.twitch.tv/oauth2/authorize',
    token: 'https://id.twitch.tv/oauth2/token',
    profile: 'https://api.twitch.tv/helix/users',
    scopes: ['user:read:email','channel:manage:broadcast'],
  },
  discord: {
    clientId: process.env.DISCORD_CLIENT_ID,
    clientSecret: process.env.DISCORD_CLIENT_SECRET,
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    profile: 'https://discord.com/api/users/@me',
    scopes: ['identify','email'],
  },
};

function scriptJson(value) { return JSON.stringify(value).replace(/</g, '\\u003c'); }
async function fetchWithTimeout(url,options={},timeoutMs=12000){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{return await fetch(url,{...options,signal:controller.signal});}
  catch(error){
    if(error?.name==='AbortError')throw new Error('O provedor demorou mais de '+timeoutMs+'ms para responder.');
    throw new Error('Falha de rede ao contatar o provedor: '+(error instanceof Error?error.message:String(error)));
  }finally{clearTimeout(timer);}
}
async function responseJson(response,label){
  try{return await response.json();}
  catch{throw new Error(label+' retornou uma resposta vazia ou JSON inválido (HTTP '+response.status+').');}
}
function encryptionKey() {
  const raw=process.env.OAUTH_TOKEN_ENCRYPTION_KEY||'';
  if(!/^[a-f0-9]{64}$/i.test(raw)) throw new Error('Defina OAUTH_TOKEN_ENCRYPTION_KEY com 64 caracteres hexadecimais (32 bytes).');
  return Buffer.from(raw,'hex');
}
let persistQueue=Promise.resolve();
function persistSessions() {
  const snapshot=[...sessions.entries()].map(([id,session])=>[id,{createdAt:session.createdAt,tokens:[...session.tokens.entries()]}]);
  const operation=async()=>{
    const key=encryptionKey();
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    const encrypted=Buffer.concat([cipher.update(JSON.stringify(snapshot),'utf8'),cipher.final()]);
    const envelope=JSON.stringify({version:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')});
    await mkdir(dirname(OAUTH_STORE_PATH),{recursive:true});
    const temp=OAUTH_STORE_PATH+'.'+randomBytes(6).toString('hex')+'.tmp';
    await writeFile(temp,envelope,{mode:0o600});
    await rename(temp,OAUTH_STORE_PATH);
  };
  persistQueue=persistQueue.then(operation,operation);
  return persistQueue;
}
async function loadSessions() {
  let raw;
  try { raw=await readFile(OAUTH_STORE_PATH,'utf8'); } catch(error) { if(error.code==='ENOENT') return; throw error; }
  const envelope=JSON.parse(raw);
  if(envelope.version!==1) throw new Error('Versão do arquivo OAuth criptografado não suportada.');
  const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),Buffer.from(envelope.iv,'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag,'base64'));
  const plain=Buffer.concat([decipher.update(Buffer.from(envelope.data,'base64')),decipher.final()]).toString('utf8');
  const now=Date.now();
  for(const [id,session] of JSON.parse(plain)) {
    if(!/^[a-f0-9]{64}$/.test(id)||!Number.isFinite(session.createdAt)||now-session.createdAt>SESSION_TTL_MS) continue;
    sessions.set(id,{createdAt:session.createdAt,tokens:new Map(session.tokens)});
  }
}

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
  return true;
}
function cookieValue(req, name) {
  const raw = req.headers.cookie || '';
  const match = raw.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='));
  return match ? decodeURIComponent(match.slice(name.length+1)) : '';
}
function newSession(res) {
  const id = randomBytes(32).toString('hex');
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('set-cookie', 'hub_session='+id+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000'+secure);
  sessions.set(id, { tokens: new Map(), createdAt: Date.now() });
  void persistSessions().catch(error=>console.error('OAuth session persistence failed:',error.message));
  return id;
}
function getSession(id) {
  if(!/^[a-f0-9]{64}$/.test(String(id||''))) return null;
  const session=sessions.get(id);
  if(!session) return null;
  if(!Number.isFinite(session.createdAt)||Date.now()-session.createdAt>SESSION_TTL_MS) {
    sessions.delete(id);
    void persistSessions().catch(error=>console.error('OAuth session cleanup failed:',error.message));
    return null;
  }
  return session;
}
function sessionId(req,res) {
  let id = cookieValue(req,'hub_session');
  if (!getSession(id)) id = newSession(res);
  return id;
}
function sameOriginRequest(req) {
  try {
    const origin=req.headers.origin;
    const expected=PUBLIC_URL?new URL(PUBLIC_URL).origin:new URL('http://'+req.headers.host).origin;
    return !!origin&&new URL(origin).origin===expected;
  } catch { return false; }
}
function validPurpose(provider,purpose) {
  if(provider==='google') return ['default','youtube','meet'].includes(purpose);
  return purpose==='default';
}
function providerConfig(provider) {
  const config = providers[provider];
  if (!config || !config.clientId || !config.clientSecret) throw new Error('OAuth '+provider+' não configurado no servidor. Defina '+provider.toUpperCase()+'_CLIENT_ID e '+provider.toUpperCase()+'_CLIENT_SECRET.');
  return config;
}
function callbackUrl(provider) {
  if (!PUBLIC_URL) throw new Error('PUBLIC_URL precisa apontar para a URL HTTPS pública do Hub.');
  return PUBLIC_URL+'/api/oauth/'+provider+'/callback';
}
function pkceChallenge(verifier) {
  return createHash('sha256').update(verifier).digest('base64url');
}
async function profileFor(provider, config, token) {
  const headers = { authorization: 'Bearer '+token.access_token };
  if (provider === 'twitch') headers['Client-Id'] = config.clientId;
  const response = await fetchWithTimeout(config.profile,{headers},10000);
  if (!response.ok) {
    if(response.status===401||response.status===403)return null;
    throw new Error('Não foi possível validar o perfil no provedor OAuth (HTTP '+response.status+').');
  }
  const data = await responseJson(response,'O endpoint de perfil do provedor');
  if (provider === 'twitch') return data.data?.[0] || null;
  return data;
}
function safeEqual(a,b) {
  const x=Buffer.from(String(a)); const y=Buffer.from(String(b));
  return x.length===y.length && timingSafeEqual(x,y);
}
function scopesFor(provider,purpose) {
  if(provider==='google') return purpose==='meet'
    ? ['openid','email','profile','https://www.googleapis.com/auth/meetings.space.readonly','https://www.googleapis.com/auth/meetings.space.created']
    : ['openid','email','profile','https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.force-ssl'];
  return providers[provider].scopes;
}
function requiredScopes(provider,purpose) {
  if(provider==='google') return purpose==='meet'
    ? ['openid','email','profile','https://www.googleapis.com/auth/meetings.space.readonly','https://www.googleapis.com/auth/meetings.space.created']
    : ['openid','email','profile','https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.force-ssl'];
  if(provider==='twitch') return ['user:read:email','channel:manage:broadcast'];
  return ['identify','email'];
}
function hasGrantedScope(granted,scope) {
  const alternatives={
    email:['email','https://www.googleapis.com/auth/userinfo.email'],
    profile:['profile','https://www.googleapis.com/auth/userinfo.profile'],
  };
  return (alternatives[scope]||[scope]).some(candidate=>granted.includes(candidate));
}
function grantedScopeList(scope) {
  if(Array.isArray(scope)) return scope.map(String);
  if(typeof scope==='string') return scope.split(/\s+/).filter(Boolean);
  return [];
}

async function revokeProviderToken(provider,config,accessToken) {
  const body=new URLSearchParams({token:accessToken});
  const headers={'content-type':'application/x-www-form-urlencoded'};
  let endpoint;
  if(provider==='google') endpoint='https://oauth2.googleapis.com/revoke';
  else if(provider==='twitch') { endpoint='https://id.twitch.tv/oauth2/revoke'; body.set('client_id',config.clientId); }
  else {
    endpoint='https://discord.com/api/oauth2/token/revoke';
    headers.authorization='Basic '+Buffer.from(config.clientId+':'+config.clientSecret).toString('base64');
    body.set('token_type_hint','access_token');
  }
  const response=await fetchWithTimeout(endpoint,{method:'POST',headers,body},10000);
  if(!response.ok) throw new Error('O provedor não confirmou a revogação do token (HTTP '+response.status+').');
  return true;
}

async function refreshTokenIfNeeded(provider, config, entry) {
  if (Number(entry.expiresAt)>Date.now()+60000) return entry;
  if (!entry.refreshToken) return null;
  const form=new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,grant_type:'refresh_token',refresh_token:entry.refreshToken});
  const response=await fetchWithTimeout(config.token,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:form},12000);
  const data=await responseJson(response,'O endpoint de renovação OAuth');
  if(!response.ok||!data.access_token){
    if(data.error==='invalid_grant'||data.error==='invalid_token'||response.status===401||response.status===403)return null;
    throw new Error(data.error_description||data.message||'O provedor não conseguiu renovar o token (HTTP '+response.status+').');
  }
  const refreshedScopes=grantedScopeList(data.scope||entry.scope);
  const missing=requiredScopes(provider,entry.purpose).filter(scope=>!hasGrantedScope(refreshedScopes,scope));
  if(missing.length)return null;
  const refreshed={...entry,accessToken:data.access_token,refreshToken:data.refresh_token||entry.refreshToken,expiresAt:Date.now()+Math.max(60,Number(data.expires_in)||3600)*1000,scope:refreshedScopes.join(' ')};
  refreshed.profile=await profileFor(provider,config,{access_token:refreshed.accessToken});
  if(!refreshed.profile)return null;
  return refreshed;
}

const ptzCommands={
  up:[0x81,0x01,0x06,0x01,0x10,0x10,0x03,0x03,0xff],
  down:[0x81,0x01,0x06,0x01,0x10,0x10,0x03,0x0c,0xff],
  left:[0x81,0x01,0x06,0x01,0x10,0x10,0x01,0x03,0xff],
  right:[0x81,0x01,0x06,0x01,0x10,0x10,0x02,0x03,0xff],
  zoom_in:[0x81,0x01,0x04,0x07,0x20,0xff],
  zoom_out:[0x81,0x01,0x04,0x07,0x30,0xff],
  stop:[0x81,0x01,0x06,0x01,0x00,0x00,0x03,0x03,0xff],
  zoom_stop:[0x81,0x01,0x04,0x07,0x00,0xff],
  reset:[0x81,0x01,0x06,0x04,0xff],
  focus_auto:[0x81,0x01,0x04,0x38,0x02,0xff],
};
function isPrivateIPv4(host){
  const p=host.split('.').map(Number);
  if(p.length!==4||p.some(n=>!Number.isInteger(n)||n<0||n>255))return false;
  return p[0]===10||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168)||p[0]===127;
}
let ptzSequence=0;
async function handlePTZ(req,res,url){
  const match=url.pathname.match(/^\/api\/ptz\/(up|down|left|right|zoom_in|zoom_out|zoom_stop|stop|reset|focus_auto)$/);
  if(!match||req.method!=='POST')return false;
  try{
    if(!sameOriginRequest(req))throw new Error('Origem da solicitação PTZ não autorizada.');
    const sid=sessionId(req,res);
    const session=sessions.get(sid);
    if(!session)throw new Error('Sessão do Hub inválida.');
    const allowedEmails=(process.env.PTZ_ALLOWED_EMAILS||'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean);
    if(!allowedEmails.length)throw new Error('PTZ bloqueado: configure PTZ_ALLOWED_EMAILS com os e-mails autorizados.');
    const authenticatedEmails=[...session.tokens.values()].map(entry=>String(entry.profile?.email||'').toLowerCase()).filter(Boolean);
    if(!authenticatedEmails.some(email=>allowedEmails.includes(email)))throw new Error('Conta OAuth atual não está autorizada a controlar a câmera PTZ.');
    const host=process.env.PTZ_HOST||'';
    const port=Number(process.env.PTZ_PORT||52381);
    if(!isPrivateIPv4(host))throw new Error('Configure PTZ_HOST com o IPv4 privado da câmera VISCA-over-IP.');
    if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PTZ_PORT inválida.');
    const payload=Buffer.from(ptzCommands[match[1]]);
    const seq=(++ptzSequence)>>>0;
    const packet=Buffer.alloc(8+payload.length);packet.writeUInt16BE(0x0100,0);packet.writeUInt16BE(payload.length,2);packet.writeUInt32BE(seq,4);payload.copy(packet,8);
    const socket=dgram.createSocket('udp4');
    const ack=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{socket.close();reject(new Error('Câmera não enviou ACK VISCA dentro de 1800ms.'));},1800);
      socket.on('error',error=>{clearTimeout(timer);socket.close();reject(error);});
      socket.on('message',message=>{
        const responseSequence=message.length>=8?message.readUInt32BE(4):-1;const found=responseSequence===seq&&message.includes(0x90)&&message.some((byte,index)=>(byte&0xf0)===0x40&&message[index-1]===0x90)&&message.includes(0xff);
        if(found){clearTimeout(timer);socket.close();resolve({bytes:message.length,sequence:seq});}
      });
      socket.send(packet,port,host,error=>{if(error){clearTimeout(timer);socket.close();reject(error);}});
    });
    return json(res,200,{confirmed:true,action:match[1],ack});
  }catch(error){const message=error instanceof Error?error.message:String(error);const status=/não autorizada|não está autorizada|PTZ bloqueado|sessão do Hub inválida/i.test(message)?403:502;return json(res,status,{confirmed:false,error:message});}
}

async function handleOAuth(req,res,url) {
  const match=url.pathname.match(/^\/api\/oauth\/(google|twitch|discord)\/(start|callback|status|disconnect)$/);
  if (!match) return false;
  const [,provider,action]=match;
  if (action==='start') {
    try {
      const config=providerConfig(provider);
      encryptionKey();
      const purpose=url.searchParams.get('purpose') || 'default';
      if(!validPurpose(provider,purpose)) throw new Error('Finalidade OAuth inválida para o provedor solicitado.');
      if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin') throw new Error('Iniciação OAuth de origem cruzada bloqueada.');
      const sid=sessionId(req,res);
      const state=randomBytes(32).toString('hex');
      const verifier=randomBytes(48).toString('base64url');
      const redirectUri=callbackUrl(provider);
      pendingStates.set(state,{provider,sid,verifier,purpose,redirectUri,createdAt:Date.now()});
      const auth=new URL(config.authorize);
      auth.searchParams.set('client_id',config.clientId);
      auth.searchParams.set('redirect_uri',redirectUri);
      auth.searchParams.set('response_type','code');
      auth.searchParams.set('scope',scopesFor(provider,purpose).join(' '));
      auth.searchParams.set('state',state);
      auth.searchParams.set('code_challenge',pkceChallenge(verifier));
      auth.searchParams.set('code_challenge_method','S256');
      if(provider==='google') auth.searchParams.set('access_type','offline');
      if(provider==='google') auth.searchParams.set('prompt','consent');
      if(provider==='discord') auth.searchParams.set('integration_type','0');
      res.writeHead(302,{location:auth.toString(),'cache-control':'no-store'});res.end();return true;
    } catch(error) { const origin=PUBLIC_URL ? new URL(PUBLIC_URL).origin : (req.headers.origin||''); res.writeHead(400,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end('<!doctype html><script>if(window.opener)window.opener.postMessage({type:"hub-oauth-result",success:false,provider:'+scriptJson(provider)+',error:'+scriptJson(error.message)+'},'+scriptJson(origin)+');window.close();</script>');return true; }
  }
  if (action==='callback') {
    const state=url.searchParams.get('state')||'';
    const pending=pendingStates.get(state);
    pendingStates.delete(state);
    const sid=cookieValue(req,'hub_session');
    const origin=PUBLIC_URL ? new URL(PUBLIC_URL).origin : (req.headers.origin||'');
    const fail=(message)=>{res.writeHead(400,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});res.end('<!doctype html><title>OAuth falhou</title><p>Autenticação não concluída: '+String(message).replace(/[<>]/g,'')+'</p><script>if(window.opener)window.opener.postMessage({type:"hub-oauth-result",success:false,provider:'+scriptJson(provider)+',error:'+scriptJson(String(message))+'},'+scriptJson(origin)+');window.close();</script>');};
    if(!pending||pending.provider!==provider||!safeEqual(pending.sid,sid)||Date.now()-pending.createdAt>10*60*1000){await audit('callback_rejected',provider,'',{reason:'invalid_state_or_session'});return fail('State OAuth inválido, expirado ou sessão divergente.');}
    if(url.searchParams.has('error')){await audit('authorization_denied',provider,pending.purpose,{reason:url.searchParams.get('error')==='access_denied'?'access_denied':'provider_error'});return fail(url.searchParams.get('error_description')||url.searchParams.get('error'));}
    try {
      const config=providerConfig(provider);
      const form=new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,grant_type:'authorization_code',code:url.searchParams.get('code')||'',redirect_uri:pending.redirectUri,code_verifier:pending.verifier});
      const tokenResponse=await fetchWithTimeout(config.token,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:form},12000);
      const token=await responseJson(tokenResponse,'O endpoint de tokens OAuth');
      if(!tokenResponse.ok||!token.access_token) throw new Error(token.error_description||token.message||'Falha na troca do authorization code.');
      const granted=grantedScopeList(token.scope);const required=requiredScopes(provider,pending.purpose);const missing=required.filter(scope=>!hasGrantedScope(granted,scope));
      if(missing.length) throw new Error('O provedor não concedeu todos os escopos exigidos: '+missing.join(', '));
      const profile=await profileFor(provider,config,token);
      if(!profile) throw new Error('O provedor não retornou uma identidade autenticada.');
      const session=getSession(sid);
      if(!session) throw new Error('Sessão OAuth expirada. Inicie a conexão novamente.');
      const tokenKey=provider+':'+pending.purpose;const previous=session.tokens.get(tokenKey);
      session.tokens.set(tokenKey,{accessToken:token.access_token,refreshToken:token.refresh_token||null,expiresAt:Date.now()+Number(token.expires_in||3600)*1000,scope:granted.join(' '),profile,purpose:pending.purpose});
      try { await persistSessions(); } catch(error) { if(previous) session.tokens.set(tokenKey,previous); else session.tokens.delete(tokenKey); throw error; }
      await audit('connected',provider,pending.purpose,{scopes:granted});
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"});
      res.end('<!doctype html><html><head><meta charset="utf-8"><title>Conta conectada</title></head><body><p>Conta autenticada e validada pelo provedor. Esta janela será fechada.</p><script>if(window.opener)window.opener.postMessage({type:"hub-oauth-result",success:true,provider:'+scriptJson(provider)+',purpose:'+scriptJson(pending.purpose)+',profile:'+scriptJson(profile)+'},'+scriptJson(origin)+');window.close();</script></body></html>');
    } catch(error) { await audit('callback_error',provider,pending.purpose,{reason:'oauth_exchange_failed'});fail(error.message); }
    return true;
  }
  const sid=cookieValue(req,'hub_session');const session=getSession(sid);const purpose=url.searchParams.get('purpose')||'default';
  if(!validPurpose(provider,purpose)) return json(res,400,{error:'Finalidade OAuth inválida para o provedor solicitado.'});
  const tokenKey=provider+':'+purpose;
  if(action==='status'&&req.method==='GET') {
    let entry=session?.tokens.get(tokenKey);
    if(!entry) return json(res,200,{connected:false,provider,purpose});
    try {
      const oldExpiry=entry.expiresAt;
      entry=await refreshTokenIfNeeded(provider,providerConfig(provider),entry);
      if(entry&&entry.expiresAt!==oldExpiry){session.tokens.set(tokenKey,entry);await persistSessions();}
    } catch(error) {
      console.error('OAuth status refresh failed for '+provider+':',error instanceof Error?error.message:String(error));
      return json(res,503,{connected:true,provider,purpose,profile:entry.profile,expiresAt:entry.expiresAt,scope:entry.scope,stale:true,warning:'Não foi possível validar/renovar o token agora. A conexão foi preservada; tente novamente quando o provedor estiver disponível.'});
    }
    if(!entry) {
      session?.tokens.delete(tokenKey);
      if(session)await persistSessions();
      return json(res,200,{connected:false,provider,purpose,reason:'reauth_required',warning:'O provedor recusou o token ou os escopos necessários. Reconecte a conta para renovar a autorização.'});
    }
    return json(res,200,{connected:true,provider,profile:entry.profile,expiresAt:entry.expiresAt,scope:entry.scope,purpose:entry.purpose});
  }
  if(action==='disconnect'&&req.method==='POST') {
    if(!sameOriginRequest(req)) return json(res,403,{error:'Solicitação de desconexão de origem não autorizada.'});
    const entry=session?.tokens.get(tokenKey);
    if(entry) {
      session.tokens.delete(tokenKey);
      try { await persistSessions(); } catch(error) { session.tokens.set(tokenKey,entry); throw error; }
      await audit('disconnected',provider,purpose);
      try {
        await revokeProviderToken(provider,providerConfig(provider),entry.accessToken);
      } catch(error) {
        await audit('callback_error',provider,purpose,{reason:'provider_error'});
        return json(res,502,{connected:false,provider,purpose,revoked:false,error:'A conexão foi removida do Hub, mas o provedor não confirmou a revogação. Revogue o acesso também no portal oficial do provedor.'});
      }
    }
    return json(res,200,{connected:false,provider,purpose,revoked:!!entry});
  }
  return false;
}

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url||'/', 'http://localhost');

  if(url.pathname==='/api/oauth/audit'&&req.method==='GET'){
    const sid=cookieValue(req,'hub_session');const session=getSession(sid);
    if(!isAuditAdmin(session))return json(res,403,{error:'Acesso restrito: configure OAUTH_AUDIT_ADMIN_EMAILS e conecte uma conta administradora.'});
    const requested=Number(url.searchParams.get('limit')||100);const limit=Number.isFinite(requested)&&Number.isInteger(requested)?Math.max(1,Math.min(500,requested)):100;
    try{return json(res,200,{entries:await readAudit(limit)});}catch(error){console.error('OAuth audit read failed:',error instanceof Error?error.message:String(error));return json(res,503,{error:'O arquivo de auditoria está temporariamente indisponível. Verifique o armazenamento persistente e tente novamente.'});}
  }
  if(url.pathname.startsWith('/api/ptz/')) { try { if(await handlePTZ(req,res,url)) return; } catch(error) { json(res,500,{confirmed:false,error:error.message});return; } }
  if(url.pathname.startsWith('/api/oauth/')) {
    try { if(await handleOAuth(req,res,url)) return; } catch(error) { if(res.headersSent){if(!res.writableEnded)res.end();return;} json(res,500,{error:error.message});return; }
  }
  if(url.pathname.startsWith('/api/')) return json(res,404,{error:'API endpoint não encontrado.'});
  try {
    let pathname=decodeURIComponent(url.pathname);
    let file=normalize(join(DIST,pathname));
    const rel=relative(DIST,file);
    if(rel.startsWith('..')||isAbsolute(rel)) throw new Error('Invalid path');
    try { const info=await stat(file);if(info.isDirectory())file=join(file,'index.html'); }
    catch { file=join(DIST,'index.html'); }
    const data=await readFile(file);
    const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.json':'application/json'};
    res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream','x-content-type-options':'nosniff'});res.end(data);
  } catch(error) {
    console.error('Static asset request failed:',error instanceof Error?error.message:String(error));
    if(!res.headersSent){res.writeHead(404,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});res.end('Recurso não encontrado. Recarregue a aplicação ou verifique o deploy.');}
    else if(!res.writableEnded)res.end();
  }
});
await loadSessions();
const cleanupTimer=setInterval(()=>{
  const now=Date.now();let changed=false;
  for(const [id,session] of sessions) if(!Number.isFinite(session.createdAt)||now-session.createdAt>SESSION_TTL_MS){sessions.delete(id);changed=true;}
  for(const [state,pending] of pendingStates) if(now-pending.createdAt>10*60*1000) pendingStates.delete(state);
  if(changed) void persistSessions().catch(error=>console.error('OAuth session cleanup failed:',error.message));
},60*1000);
cleanupTimer.unref();
server.on('clientError',(error,socket)=>{console.warn('HTTP client connection error:',error.message);if(socket.writable)socket.end('HTTP/1.1 400 Bad Request\\r\\nConnection: close\\r\\n\\r\\n');});
server.on('error',error=>{console.error('Hub HTTP server failed:',error);});
server.listen(PORT,'0.0.0.0',()=>console.log('Hub server listening on '+PORT));