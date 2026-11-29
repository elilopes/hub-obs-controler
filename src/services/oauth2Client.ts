export type OAuthProvider = 'google' | 'twitch' | 'discord';
export interface OAuthProfile { id?: string; sub?: string; email?: string; name?: string; preferred_username?: string; login?: string; display_name?: string; username?: string; [key:string]:unknown; }

async function api<T>(path:string,init:RequestInit={}):Promise<T>{
  const headers=new Headers(init.headers);if(!headers.has('content-type'))headers.set('content-type','application/json');
  const response=await fetch(path,{...init,credentials:'same-origin',headers,cache:'no-store'});
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||'Falha na comunicação com o servidor OAuth.');
  return data as T;
}

export async function connectOAuth(provider:OAuthProvider,purpose='default'):Promise<OAuthProfile>{
  const popup=window.open('/api/oauth/'+provider+'/start?purpose='+encodeURIComponent(purpose),'hub-oauth-'+provider,'popup,width=620,height=760');
  if(!popup) throw new Error('O navegador bloqueou a janela OAuth. Permita pop-ups para o domínio do Hub.');
  return new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(fn:()=>void)=>{if(settled)return;settled=true;window.removeEventListener('message',onMessage);window.clearTimeout(timer);fn();};
    const onMessage=(event:MessageEvent)=>{
      if(event.origin!==window.location.origin||event.source!==popup||event.data?.type!=='hub-oauth-result'||event.data?.provider!==provider)return;
      if(event.data.success) finish(()=>resolve(event.data.profile as OAuthProfile));
      else finish(()=>reject(new Error(event.data.error||'O provedor recusou a autenticação OAuth.')));
    };
    const timer=window.setTimeout(()=>finish(()=>{popup.close();reject(new Error('Tempo esgotado aguardando a autorização OAuth.'));}),180000);
    window.addEventListener('message',onMessage);
  });
}

export function getOAuthStatus(provider:OAuthProvider,purpose='default'){
  return api<{connected:boolean;provider:OAuthProvider;profile?:OAuthProfile;expiresAt?:number;scope?:string;purpose?:string}>('/api/oauth/'+provider+'/status?purpose='+encodeURIComponent(purpose));
}
export function disconnectOAuth(provider:OAuthProvider,purpose='default'){
  return api<{connected:boolean;provider:OAuthProvider}>('/api/oauth/'+provider+'/disconnect?purpose='+encodeURIComponent(purpose),{method:'POST',body:'{}'});
}
