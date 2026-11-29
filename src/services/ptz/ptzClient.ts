export type PTZAction='up'|'down'|'left'|'right'|'zoom_in'|'zoom_out'|'zoom_stop'|'stop'|'reset'|'focus_auto';
export async function sendPTZCommand(action:PTZAction):Promise<void>{
  const response=await fetch('/api/ptz/'+action,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'}});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.confirmed!==true)throw new Error(result.error||'O adaptador PTZ não confirmou o comando.');
}
