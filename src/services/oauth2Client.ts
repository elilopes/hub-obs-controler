export type OAuthProvider = 'google' | 'twitch' | 'discord';
export interface OAuthProfile { id?: string; sub?: string; email?: string; name?: string; preferred_username?: string; login?: string; display_name?: string; username?: string; [key:string]:unknown; }

export class OAuthClientError extends Error {
  constructor(message:string,readonly status?:number,readonly code?:string){super(message);this.name='OAuthClientError';}
}
function errorMessage(error:unknown,fallback:string){return error instanceof Error?error.message:typeof error==='string'?error:fallback;}
async function api<T>(path:string,init:RequestInit={}):Promise<T>{
  const headers=new Headers(init.headers);if(!headers.has('content-type'))headers.set('content-type','application/json');
  const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(path,{...init,credentials:'same-origin',headers,cache:'no-store',signal:controller.signal});
    const raw=await response.text();let data:any={};
    try{data=raw?JSON.parse(raw):{};}catch{throw new OAuthClientError('O servidor OAuth retornou uma resposta inválida. Tente novamente; se persistir, verifique os logs do servidor.',response.status,'invalid_response');}
    if(!response.ok)throw new OAuthClientError(data.error||data.warning||`Falha OAuth (HTTP ${response.status}).`,response.status,data.code);
    return data as T;
  }catch(error){
    if(error instanceof OAuthClientError)throw error;
    if(error instanceof DOMException&&error.name==='AbortError')throw new OAuthClientError('O servidor OAuth demorou mais de 12 segundos para responder. Verifique a disponibilidade do Hub e tente novamente.',undefined,'timeout');
    throw new OAuthClientError('Não foi possível alcançar o servidor OAuth. Verifique sua conexão, o endereço do Hub e se o servidor está ativo: '+errorMessage(error,'erro de rede'),undefined,'network');
  }finally{window.clearTimeout(timeout);}
}

export async function connectOAuth(provider:OAuthProvider,purpose='default'):Promise<OAuthProfile>{
  const popup=window.open('/api/oauth/'+provider+'/start?purpose='+encodeURIComponent(purpose),'hub-oauth-'+provider,'popup,width=620,height=760');
  if(!popup)throw new OAuthClientError('O navegador bloqueou a janela OAuth. Permita pop-ups para o domínio do Hub e tente novamente.',undefined,'popup_blocked');
  return new Promise((resolve,reject)=>{
    let settled=false;
    const cleanup=()=>{window.removeEventListener('message',onMessage);window.clearInterval(closedPoll);window.clearTimeout(timer);};
    const finish=(fn:()=>void)=>{if(settled)return;settled=true;cleanup();fn();};
    const onMessage=(event:MessageEvent)=>{
      if(event.origin!==window.location.origin||event.source!==popup||event.data?.type!=='hub-oauth-result'||event.data?.provider!==provider)return;
      if(event.data.success&&event.data.profile)finish(()=>resolve(event.data.profile as OAuthProfile));
      else finish(()=>reject(new OAuthClientError(event.data.error||'O provedor recusou a autenticação OAuth. Verifique os escopos e as configurações do aplicativo.')));
    };
    const closedPoll=window.setInterval(()=>{if(popup.closed)finish(()=>reject(new OAuthClientError('A janela de autorização foi fechada antes da confirmação. Nenhuma conexão foi confirmada.',undefined,'popup_closed')));},500);
    const timer=window.setTimeout(()=>finish(()=>{if(!popup.closed)popup.close();reject(new OAuthClientError('Tempo esgotado após 3 minutos aguardando a autorização OAuth. Verifique o consentimento no provedor e tente novamente.',undefined,'timeout'));}),180000);
    window.addEventListener('message',onMessage);
  });
}
export function getOAuthStatus(provider:OAuthProvider,purpose='default'){
  return api<{connected:boolean;provider:OAuthProvider;profile?:OAuthProfile;expiresAt?:number;scope?:string;purpose?:string;stale?:boolean;warning?:string}>('/api/oauth/'+provider+'/status?purpose='+encodeURIComponent(purpose));
}
export function disconnectOAuth(provider:OAuthProvider,purpose='default'){
  return api<{connected:boolean;provider:OAuthProvider;revoked?:boolean;error?:string}>('/api/oauth/'+provider+'/disconnect?purpose='+encodeURIComponent(purpose),{method:'POST',body:'{}'});
}
