export type HubErrorDetail={message:string;source:string;at:number};
export function describeHubError(error:unknown,fallback='Ocorreu um erro inesperado.'){
 if(error instanceof Error&&error.message)return error.message;
 if(typeof error==='string'&&error.trim())return error;
 try{return error?JSON.stringify(error):fallback;}catch{return fallback;}
}
export function reportHubError(error:unknown,source:string,fallback='Ocorreu um erro inesperado.'){
 const detail:HubErrorDetail={message:describeHubError(error,fallback),source,at:Date.now()};
 window.dispatchEvent(new CustomEvent<HubErrorDetail>('hub:client-error',{detail}));
 return detail;
}
