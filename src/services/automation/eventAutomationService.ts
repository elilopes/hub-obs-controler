import { obsService } from '../obsWebSocketService';
import { AutomationRule } from '../../types';
import {reportHubError} from '../errorReporting';

export type StudioEvent={type:'stream_start'|'stream_stop'|'recording_start'|'media_ended'|'scene_changed'|'mic_silence';at:number;payload:Record<string,unknown>};
export class EventAutomationService {
  private rules:AutomationRule[]=[];
  private unsubscribe:(()=>void)|null=null;
  private unsubscribeMeters:(()=>void)|null=null;
  private silenceTimer:number|null=null;
  private silenceTriggered=false;
  private generation=0;
  private listeners=new Set<(event:StudioEvent)=>void>();
  setRules(rules:AutomationRule[]){this.rules=rules;}
  subscribe(listener:(event:StudioEvent)=>void){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  private dispatch(type:StudioEvent['type'],payload:Record<string,unknown>={}){
    const event:StudioEvent={type,at:Date.now(),payload};
    for(const listener of this.listeners){try{listener(event);}catch(error){reportHubError(error,'Automação · listener','Um listener de automação falhou ao processar o evento.');}}
    for(const rule of this.rules.filter(item=>item.enabled&&item.condition===type)){
      const generation=this.generation;
      window.setTimeout(async()=>{
        try{
          if(generation!==this.generation||!this.rules.some(item=>item.id===rule.id&&item.enabled)||!obsService.getIsConnected())return;
          if(rule.targetScene){const before=await obsService.getCurrentScene();if(before===rule.targetScene)return;await obsService.setScene(rule.targetScene);const actual=await obsService.getCurrentScene();if(actual!==rule.targetScene)throw new Error('Cena de automação não confirmada.');}
        }catch(error){reportHubError(error,'Automação por evento real','A regra não foi concluída. Verifique a conexão OBS e se a cena de destino ainda existe.');}
      },Math.max(0,rule.delayMs));
    }
  }
  start(){
    this.stop();
    this.unsubscribe=obsService.subscribeAutomationEvents(event=>{
      const mapped=event.type==='stream.started'?'stream_start':event.type==='stream.stopped'?'stream_stop':event.type==='recording.started'?'recording_start':event.type==='media.ended'?'media_ended':event.type==='scene.changed'?'scene_changed':null;
      if(mapped)this.dispatch(mapped,event.payload);
    });
    this.unsubscribeMeters=obsService.subscribeInputVolumeMeters(levels=>{
      const mic=levels.find(level=>level.inputName==='Mic/Aux');
      if(!mic)return;
      if(mic.peakDb< -45){
        if(this.silenceTimer===null&&!this.silenceTriggered){
          this.silenceTimer=window.setTimeout(()=>{this.silenceTimer=null;this.silenceTriggered=true;this.dispatch('mic_silence',{inputName:'Mic/Aux',thresholdDb:-45,durationMs:5000});},5000);
        }
      }else{
        if(this.silenceTimer!==null){window.clearTimeout(this.silenceTimer);this.silenceTimer=null;}
        this.silenceTriggered=false;
      }
    });
  }
  stop(){
    this.generation++;
    this.unsubscribe?.();this.unsubscribe=null;
    this.unsubscribeMeters?.();this.unsubscribeMeters=null;
    if(this.silenceTimer!==null){window.clearTimeout(this.silenceTimer);this.silenceTimer=null;}
    this.silenceTriggered=false;
  }
}
export const eventAutomationService=new EventAutomationService();
