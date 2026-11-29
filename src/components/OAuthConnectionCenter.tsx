import React,{useEffect,useState} from 'react';
import {connectOAuth,getOAuthStatus,disconnectOAuth,OAuthProvider} from '../services/oauth2Client';

type Item={provider:OAuthProvider;purpose:string;connected:boolean;profile?:any;expiresAt?:number;scope?:string;error?:string};
const providers:OAuthProvider[]=['google','twitch','discord'];
const names:Record<string,string>={google:'Google / YouTube / Meet',twitch:'Twitch',discord:'Discord'};
export default function OAuthConnectionCenter(){
 const [items,setItems]=useState<Item[]>([]),[busy,setBusy]=useState(''),[history,setHistory]=useState<string[]>([]),[err,setErr]=useState('');
 const load=async()=>{const results=await Promise.all(providers.map(async provider=>{try{return await getOAuthStatus(provider,provider==='google'?'youtube':'default')}catch(e){return {connected:false,provider,error:String(e)}}}));setItems(results as Item[]);};
 useEffect(()=>{void load();const timer=setInterval(()=>void load(),60000);return()=>clearInterval(timer);},[]);
 const record=(msg:string)=>setHistory(prev=>[new Date().toLocaleString()+' — '+msg,...prev].slice(0,50));
 const connect=async(p:OAuthProvider)=>{setBusy(p);setErr('');try{await connectOAuth(p,p==='google'?'youtube':'default');record('Autorização '+names[p]+' concluída');await load();}catch(e){const m=e instanceof Error?e.message:String(e);setErr(m);record('Falha na autorização '+names[p]+': '+m);}finally{setBusy('');}};
 const disconnect=async(p:OAuthProvider)=>{setBusy(p);try{await disconnectOAuth(p,p==='google'?'youtube':'default');record('Desconectado '+names[p]);await load();}catch(e){setErr(String(e));}finally{setBusy('');}};
 const callback=(p:string)=>window.location.origin+'/api/oauth/'+p+'/callback';
 return <section className="rounded-2xl border border-indigo-200 bg-white dark:bg-slate-900 p-5 space-y-5">
 <header><h2 className="text-xl font-bold">Central de Gerenciamento de Conexões OAuth</h2><p className="text-sm opacity-70">Monitoramento, reconexão, expiração, callback e segurança de credenciais.</p></header>
 {err&&<div role="alert" className="p-3 rounded-lg bg-red-100 text-red-800">{err}</div>}
 <div className="grid gap-4 md:grid-cols-3">{providers.map(p=>{const it=items.find(x=>x.provider===p&&x.purpose===(p==='google'?'youtube':'default'));const exp=it?.expiresAt;const remaining=exp?exp-Date.now():0;return <article key={p} className="border rounded-xl p-4 space-y-3">
 <div className="flex items-center justify-between gap-2"><strong>{names[p]}</strong><span className={it?.connected?'text-green-600':'text-amber-600'}>{it?.connected?'Conectada':'Desconectada'}</span></div>
 {it?.profile&&<p className="text-sm">{it.profile.email||it.profile.display_name||it.profile.login||it.profile.name||'Conta autorizada'}</p>}
 {it?.connected&&exp&&<p className="text-xs">{remaining<=0?'Token vencido (renovação/status pendente)':remaining<3600000?'Token expira em menos de 1 hora': 'Expiração: '+new Date(exp).toLocaleString()}</p>}
 {it?.scope&&<details><summary className="cursor-pointer text-xs">Escopos autorizados</summary><pre className="whitespace-pre-wrap text-xs">{it.scope}</pre></details>}
 <button disabled={!!busy} onClick={()=>void connect(p)} className="w-full rounded-lg bg-indigo-600 text-white p-2 disabled:opacity-50">{busy===p?'Aguardando...':it?.connected?'Reconectar / renovar autorização':'Conectar'}</button>
 {it?.connected&&<button disabled={!!busy} onClick={()=>void disconnect(p)} className="w-full rounded-lg border p-2 disabled:opacity-50">Desconectar e revogar</button>}
 <details><summary className="text-xs cursor-pointer">Callback registrado</summary><code className="break-all text-xs">{callback(p)}</code><p className="text-xs opacity-70">Cadastre esta URI exatamente no portal de desenvolvedor.</p></details>
 </article>})}</div>
 <div className="border rounded-xl p-4 space-y-2"><h3 className="font-semibold">Client ID, Client Secret e callback</h3><p className="text-sm">Credenciais são configuradas exclusivamente no servidor via variáveis de ambiente. Nunca são exibidas nem gravadas no navegador.</p><ul className="text-sm list-disc ml-5"><li>GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET</li><li>TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET</li><li>DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET</li><li>PUBLIC_URL, OAUTH_TOKEN_ENCRYPTION_KEY, OAUTH_STORE_PATH</li></ul><p className="text-xs opacity-70">Alterações exigem configurar secrets no host e reiniciar/redeploy. Veja docs/OAUTH2_SETUP.md.</p></div>
 <div className="border rounded-xl p-4 space-y-3"><h3 className="font-semibold">Backup e recuperação do armazenamento</h3><p className="text-sm">Tokens são armazenados em arquivo criptografado AES-256-GCM no servidor. Backup de arquivo e chave devem ser mantidos separadamente.</p><pre className="overflow-x-auto text-xs">node server/oauth-key-tool.mjs verify ./data/oauth-sessions.enc{ '\n' }node server/oauth-key-tool.mjs backup ./data/oauth-sessions.enc /caminho-seguro/oauth-sessions.enc</pre><p className="text-xs opacity-70">Backup e rotacionamento exigem acesso ao servidor. O painel não exporta tokens ou chaves para o cliente.</p><button onClick={()=>window.open('https://github.com/elilopes/hub-obs-controler/blob/main/docs/OAUTH_CREDENTIAL_RECOVERY.md','_blank','noopener')} className="border rounded-lg p-2">Documentação de recuperação</button></div>
 <div className="border rounded-xl p-4"><h3 className="font-semibold">Histórico local desta sessão do painel</h3><p className="text-xs opacity-70">Eventos de conexão/desconexão/falha registrados neste navegador; não contém tokens e não é um log persistente no servidor.</p>{history.length?<ul className="mt-2 text-xs max-h-48 overflow-auto space-y-1">{history.map((h,i)=><li key={i}>{h}</li>)}</ul>:<p className="text-sm opacity-60">Nenhuma ação registrada nesta sessão.</p>}</div>
 <button onClick={()=>void load()} className="border rounded-lg px-4 py-2">Atualizar status</button>
 </section>;
}
