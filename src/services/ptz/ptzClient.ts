import {describeHubError} from '../errorReporting';
export type PTZAction='up'|'down'|'left'|'right'|'zoom_in'|'zoom_out'|'zoom_stop'|'stop'|'reset'|'focus_auto';
export async function sendPTZCommand(action:PTZAction):Promise<void>{
 const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),5000);
 try{
  const response=await fetch('/api/ptz/'+action,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},signal:controller.signal});
  const raw=await response.text();let result:any={};
  try{result=raw?JSON.parse(raw):{};}catch{throw new Error('O servidor PTZ retornou uma resposta inválida. Nenhum comando foi confirmado.');}
  if(!response.ok||result.confirmed!==true)throw new Error(result.error||'O adaptador PTZ não confirmou o comando (HTTP '+response.status+').');
 }catch(error){
  if(error instanceof DOMException&&error.name==='AbortError')throw new Error('Tempo esgotado aguardando confirmação da câmera PTZ. Verifique a rede, a câmera e o endereço configurado.');
  throw new Error(describeHubError(error,'Falha de comunicação com o serviço PTZ.'));
 }finally{window.clearTimeout(timer);}
}
