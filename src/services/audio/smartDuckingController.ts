import { obsService } from '../obsWebSocketService';
import {reportHubError} from '../errorReporting';

export type DuckingConfig={voiceInput:string;musicInput:string;thresholdDb:number;duckDb:number;attackMs:number;releaseMs:number;enabled:boolean};
export class SmartDuckingController {
  private config:DuckingConfig|null=null;
  private baseVolumeDb:number|null=null;
  private ducked=false;
  private timer:number|null=null;
  private pendingDuck:boolean|null=null;
  private lastChange=0;
  private busy=false;
  private unsubscribeMeters:(()=>void)|null=null;
  configure(config:DuckingConfig){
    if(!config.voiceInput.trim()||!config.musicInput.trim()||config.voiceInput===config.musicInput) throw new Error('Defina fontes distintas para voz e música.');
    if(config.thresholdDb>0||config.thresholdDb< -80||config.duckDb>0||config.duckDb< -60) throw new Error('Parâmetros de ducking fora do intervalo.');
    this.config=config;
  }
  async start(){
    if(!this.config) throw new Error('Configure as fontes do Smart Ducking primeiro.');
    if(!obsService.getIsConnected()) throw new Error('OBS desconectado.');
    if(this.ducked&&this.baseVolumeDb!==null)await this.stop();
    await obsService.getInputVolume(this.config.voiceInput);
    this.baseVolumeDb=await obsService.getInputVolume(this.config.musicInput);
    this.ducked=false;
    this.unsubscribeMeters?.();this.unsubscribeMeters=obsService.subscribeInputVolumeMeters(this.onMeters);
  }
  async stop(){
    this.unsubscribeMeters?.();this.unsubscribeMeters=null;
    if(this.timer!==null){clearTimeout(this.timer);this.timer=null;}this.pendingDuck=null;
    if(this.ducked&&this.baseVolumeDb!==null&&this.config){
      if(!obsService.getIsConnected())throw new Error('Restauração do volume do Smart Ducking pendente até reconectar ao OBS.');
      await obsService.setVolume(this.config.musicInput,this.baseVolumeDb);
      const actual=await obsService.getInputVolume(this.config.musicInput);
      if(Math.abs(actual-this.baseVolumeDb)>0.2) throw new Error('Não foi possível restaurar o volume original da música.');
    }
    this.ducked=false;this.baseVolumeDb=null;
  }
  private onMeters=(levels:Array<{inputName:string;peakDb:number}>)=>{
    const config=this.config;if(!config?.enabled||this.busy||this.baseVolumeDb===null)return;
    const voice=levels.find(level=>level.inputName===config.voiceInput);
    if(!voice||!Number.isFinite(voice.peakDb))return;
    const shouldDuck=voice.peakDb>=config.thresholdDb;
    if(shouldDuck===this.ducked){if(this.timer!==null)clearTimeout(this.timer);this.timer=null;this.pendingDuck=null;return;}
    if(this.timer!==null&&this.pendingDuck===shouldDuck)return;
    if(this.timer!==null)clearTimeout(this.timer);
    const wait=shouldDuck?config.attackMs:config.releaseMs;
    this.pendingDuck=shouldDuck;
    this.timer=window.setTimeout(()=>{const target=this.pendingDuck;this.timer=null;this.pendingDuck=null;if(target!==null)void this.apply(target);},wait);
  };
  private async apply(duck:boolean){
    const config=this.config;if(!config||this.baseVolumeDb===null||this.busy)return;
    this.busy=true;
    try{
      const previous=await obsService.getInputVolume(config.musicInput);
      const target=duck?Math.max(-100,this.baseVolumeDb+config.duckDb):this.baseVolumeDb;
      try{
        await obsService.setVolume(config.musicInput,target);
        const actual=await obsService.getInputVolume(config.musicInput);
        if(Math.abs(actual-target)>0.2)throw new Error('OBS não confirmou o ganho do Smart Ducking.');
      }catch(operationError){
        await obsService.setVolume(config.musicInput,previous);
        const restored=await obsService.getInputVolume(config.musicInput);
        if(Math.abs(restored-previous)>0.2)throw new Error('Smart Ducking falhou e o ganho anterior não pôde ser restaurado.');
        throw operationError;
      }
      this.ducked=duck;this.lastChange=Date.now();
    }catch(error){reportHubError(error,'Smart Ducking','O ajuste automático de volume falhou. O controlador tentou preservar/restaurar o ganho anterior; confira o volume da fonte de música no OBS.');}
    finally{this.busy=false;}
  }
}
export const smartDuckingController=new SmartDuckingController();
