import React,{useCallback,useEffect,useState} from 'react';
import {connectOAuth,getOAuthStatus,disconnectOAuth,OAuthProvider} from '../services/oauth2Client';
import {describeHubError} from '../services/errorReporting';

type Purpose='youtube'|'meet'|'default';
type Item={provider:OAuthProvider;purpose:Purpose;connected:boolean;profile?:any;expiresAt?:number;scope?:string;error?:string;stale?:boolean;warning?:string};
type Audit={timestamp:string;event:string;provider:string;purpose:string;details?:Record<string,unknown>};
const connections:{provider:OAuthProvider;purpose:Purpose;label:string}[]=[
 {provider:'google',purpose:'youtube',label:'Google / YouTube'},
 {provider:'google',purpose:'meet',label:'Google Meet'},
 {provider:'twitch',purpose:'default',label:'Twitch'},
 {provider:'discord',purpose:'default',label:'Discord'},
];
const callback=(p:OAuthProvider)=>window.location.origin+'/api/oauth/'+p+'/callback';
export default function OAuthConnectionCenter(){
 const [items,setItems]=useState<Item[]>([]),[busy,setBusy]=useState(''),[history,setHistory]=useState<Audit[]>([]),[err,setErr]=useState(''),[auditError,setAuditError]=useState(''),[auditLoading,setAuditLoading]=useState(false),[refreshing,setRefreshing]=useState(false);
 const load=useCallback(async()=>{
  setRefreshing(true);
  const results=await Promise.all(connections.map(async c=>{
   try{return {...await getOAuthStatus(c.provider,c.purpose),error:undefined};}
   catch(e){const message=describeHubError(e,'Não foi possível consultar esta conexão.');return {connected:false,provider:c.provider,purpose:c.purpose,error:message};}
  }));
  setItems(current=>results.map((result)=>result.error?{...(current.find(x=>x.provider===result.provider&&x.purpose===result.purpose)||result),error:result.error}:result) as Item[]);
  setRefreshing(false);
 },[]);
 const loadAudit=useCallback(async()=>{
  setAuditLoading(true);
  try{
   const response=await fetch('/api/oauth/audit?limit=100',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});
   const raw=await response.text();let data:any={};try{data=raw?JSON.parse(raw):{};}catch{throw new Error('Servidor retornou JSON inválido ao consultar a auditoria.');}
   if(!response.ok)throw new Error(data.error||'Auditoria indisponível (HTTP '+response.status+').');
   if(!Array.isArray(data.entries))throw new Error('Resposta da auditoria não contém uma lista de eventos válida.');
   setHistory(data.entries);setAuditError('');
  }catch(e){setAuditError(describeHubError(e,'Falha ao consultar auditoria. Os eventos exibidos anteriormente foram preservados.'));}
  finally{setAuditLoading(false);}
 },[]);
 useEffect(()=>{void load();void loadAudit();const timer=window.setInterval(()=>{void load();void loadAudit();},60000);return()=>window.clearInterval(timer);},[load,loadAudit]);
 const connect=async(c:typeof connections[number])=>{
  const key=c.provider+':'+c.purpose;setBusy(key);setErr('');
  try{await connectOAuth(c.provider,c.purpose);await Promise.all([load(),loadAudit()]);}
  catch(e){setErr(c.label+': '+describeHubError(e,'Não foi possível concluir a conexão.'));}
  finally{setBusy('');}
 };
 const disconnect=async(c:typeof connections[number])=>{
  const key=c.provider+':'+c.purpose;setBusy(key);setErr('');
  try{const result=await disconnectOAuth(c.provider,c.purpose);await Promise.all([load(),loadAudit()]);if(result.revoked===false)setErr(result.error||'A conexão local foi removida, mas a revogação no provedor não foi confirmada.');}
  catch(e){setErr(c.label+': '+describeHubError(e,'Não foi possível desconectar.'));}
  finally{setBusy('');}
 };
 return <section className="rounded-2xl border border-indigo-200 bg-white dark:bg-slate-900 p-5 space-y-5">
 <header><h2 className="text-xl font-bold">Central de Gerenciamento de Conexões e Segurança</h2><p className="text-sm opacity-70">Estado real de OAuth, reconexão, expiração, escopos e trilha de auditoria persistente.</p><p className="text-xs opacity-60">{refreshing?'Atualizando estado das conexões…':'Última consulta concluída; erros de consulta não apagam o último estado conhecido.'}</p></header>
 {err&&<div role="alert" className="p-3 rounded-lg bg-red-100 text-red-800">{err}</div>}
 <div className="grid gap-4 md:grid-cols-2">{connections.map(c=>{const key=c.provider+':'+c.purpose;const it=items.find(x=>x.provider===c.provider&&x.purpose===c.purpose);const remaining=(it?.expiresAt||0)-Date.now();return <article key={key} className="border rounded-xl p-4 space-y-3">
 <div className="flex items-center justify-between gap-2"><strong>{c.label}</strong><span className={it?.error?'text-amber-600':it?.connected?'text-green-600':'text-amber-600'}>{it?.error?'Estado não verificado':it?.connected?'Conectada':'Desconectada'}</span></div>
 {it?.error&&<p role="alert" className="text-xs text-amber-700">Falha ao atualizar: {it.error} O último estado conhecido foi preservado; tente atualizar novamente.</p>}
 {it?.warning&&<p role="status" className="text-xs text-amber-700">{it.warning}</p>}
 {it?.profile&&<p className="text-sm">{it.profile.email||it.profile.display_name||it.profile.login||it.profile.name||'Conta autorizada'}</p>}
 {it?.connected&&it.expiresAt&&<p className="text-xs">{remaining<=0?'Token vencido; renovação pendente':remaining<3600000?'Token expira em menos de 1 hora':'Expiração: '+new Date(it.expiresAt).toLocaleString()}</p>}
 {it?.scope&&<details><summary className="cursor-pointer text-xs">Escopos concedidos</summary><pre className="whitespace-pre-wrap break-all text-xs">{it.scope}</pre></details>}
 <button disabled={!!busy} onClick={()=>void connect(c)} className="w-full rounded-lg bg-indigo-600 text-white p-2 disabled:opacity-50">{busy===key?'Aguardando…':it?.connected?'Reconectar / renovar':'Conectar'}</button>
 {it?.connected&&<button disabled={!!busy} onClick={()=>void disconnect(c)} className="w-full rounded-lg border p-2 disabled:opacity-50">Desconectar e revogar</button>}
 <details><summary className="text-xs cursor-pointer">URI de callback</summary><code className="break-all text-xs">{callback(c.provider)}</code><p className="text-xs opacity-70">Cadastre a URI exata no portal de desenvolvedor. A URI é compartilhada pelas finalidades do Google.</p></details>
 </article>})}</div>
 <div className="border rounded-xl p-4 space-y-2"><h3 className="font-semibold">Credenciais e configuração do servidor</h3><p className="text-sm">Client secrets permanecem exclusivamente no servidor. Configure por secrets do host, nunca no navegador ou no repositório.</p><ul className="text-sm list-disc ml-5"><li>GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET</li><li>TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET</li><li>DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET</li><li>PUBLIC_URL, OAUTH_TOKEN_ENCRYPTION_KEY, OAUTH_STORE_PATH, OAUTH_AUDIT_PATH</li><li>OAUTH_AUDIT_ADMIN_EMAILS para autorizar leitura da auditoria</li></ul><p className="text-xs opacity-70">Alterações de secrets exigem reinicialização/redeploy. Veja docs/OAUTH2_SETUP.md e docs/OAUTH_CREDENTIAL_RECOVERY.md.</p></div>
 <div className="border rounded-xl p-4 space-y-3"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Auditoria de segurança do servidor</h3><button disabled={auditLoading} onClick={()=>void loadAudit()} className="border rounded-lg px-3 py-1 text-sm disabled:opacity-50">{auditLoading?'Consultando…':'Atualizar'}</button></div><p className="text-xs opacity-70">Eventos persistidos no servidor. A consulta exige uma conta OAuth cujo e-mail esteja em OAUTH_AUDIT_ADMIN_EMAILS. Nenhum token, segredo, código de autorização ou state é exibido.</p>{auditError?<p role="alert" className="text-sm text-amber-700">{auditError}</p>:null}{history.length?<ul className="max-h-64 overflow-auto space-y-2 text-xs">{history.map((e,i)=><li key={i} className="border-b pb-2"><strong>{e.event}</strong> · {e.provider} / {e.purpose} · {new Date(e.timestamp).toLocaleString()}<pre className="whitespace-pre-wrap">{JSON.stringify(e.details||{})}</pre></li>)}</ul>:<p className="text-sm opacity-60">{auditError?'Histórico indisponível no momento.':'Nenhum evento disponível ou ainda não há registros.'}</p>}</div>
 <div className="border rounded-xl p-4 space-y-2"><h3 className="font-semibold">Backup e recuperação do armazenamento</h3><p className="text-sm">Tokens ficam em arquivo AES-256-GCM. Mantenha backup do arquivo e da chave em locais separados e protegidos.</p><pre className="overflow-x-auto text-xs">node server/oauth-key-tool.mjs verify ./data/oauth-sessions.enc{ '\\n' }node server/oauth-key-tool.mjs backup ./data/oauth-sessions.enc /caminho-seguro/oauth-sessions.enc</pre><p className="text-xs opacity-70">O painel nunca exporta tokens ou chaves.</p><a className="underline text-sm" href="https://github.com/elilopes/hub-obs-controler/blob/main/docs/OAUTH_CREDENTIAL_RECOVERY.md" target="_blank" rel="noreferrer">Documentação de recuperação</a></div>
 </section>;
}
