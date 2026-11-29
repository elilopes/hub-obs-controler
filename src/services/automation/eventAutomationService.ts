import { obsService } from '../obsWebSocketService';
import { AutomationRule } from '../../types';

export type StudioEvent={type:'stream_start'|'stream_stop'|'media_ended'|'scene_changed';at:number;payload:Record<string,unknown>};
export class EventAutomationService {
  private rules:AutomationRule[]=[];
  private unsubscribe:(()=>void)|null=null;
  private listeners=new Set<(event:StudioEvent)=>void>();
  setRules(rules:AutomationRule[]){this.rules=rules;}
  subscribe(listener:(event:StudioEvent)=>void){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  start(){
    this.stop();
    this.unsubscribe=obsService.subscribeAutomationEvents(event=>{
      const ruleEvent=event.type==='stream.started'?'stream_start':event.type==='stream.stopped'?'stream_stop':event.type==='media.ended'?'media_ended':event.type==='scene.changed'?'scene_changed':null;
      if(!ruleEvent)return;
      const normalized:StudioEvent={type:ruleEvent,at:event.at,payload:event.payload};
      for(const listener of this.listeners)listener(normalized);
      for(const rule of this.rules.filter(item=>item.enabled&&item.condition===ruleEvent)){
        window.setTimeout(async()=>{
          try{
            if(!obsService.getIsConnected())return;
            if(rule.targetScene){const before=await obsService.getCurrentScene();if(before===rule.targetScene)return;await obsService.setScene(rule.targetScene);const actual=await obsService.getCurrentScene();if(actual!==rule.targetScene)throw new Error('Cena de automação não confirmada.');}
          }catch(error){console.error('Automação por evento real falhou:',error);}
        },Math.max(0,rule.delayMs));
      }
    });
  }
  stop(){this.unsubscribe?.();this.unsubscribe=null;}
}
export const eventAutomationService=new EventAutomationService();
