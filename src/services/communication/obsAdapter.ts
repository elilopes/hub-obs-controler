import { obsService } from '../obsWebSocketService';
import { StudioAdapter } from './commandBus';

export class OBSStudioAdapter implements StudioAdapter {
  readonly id='obs';
  isConnected(){return obsService.getIsConnected();}
  async switchScene(sceneName:string){return obsService.setScene(sceneName);}
  async setInputVolume(inputName:string,db:number){
    await obsService.setVolume(inputName,db);
    const actual=await obsService.getInputVolume(inputName);
    if(Math.abs(actual-db)>0.15) throw new Error('OBS retornou '+actual+' dB; esperado '+db+' dB.');
    return actual;
  }
  async setInputMute(inputName:string,muted:boolean){
    await obsService.setInputMute(inputName,muted);
    const actual=await obsService.getInputMute(inputName);
    if(actual!==muted) throw new Error('OBS não confirmou mute para '+inputName+'.');
    return actual;
  }
  async setFilterEnabled(sourceName:string,filterName:string,enabled:boolean){
    await obsService.setSourceFilterEnabled(sourceName,filterName,enabled);
    const filters=await obsService.getSourceFilters(sourceName);
    const filter=filters.find(item=>item.filterName===filterName);
    if(!filter||filter.filterEnabled!==enabled) throw new Error('OBS não confirmou o filtro '+filterName+'.');
    return filter;
  }
  async addMediaSource(sceneName:string,sourceName:string,filePath:string){
    await obsService.createMediaSource(sceneName,sourceName,filePath);
    const source=await obsService.getInputSettings(sourceName);
    if(source.inputKind!=='ffmpeg_source'||source.inputSettings?.local_file!==filePath)throw new Error('Fonte de mídia não confirmada pelo OBS.');
    const items=await obsService.getSceneItems(sceneName);if(!items.some(item=>item.sourceName===sourceName))throw new Error('A fonte de mídia foi criada, mas não está presente na cena solicitada.');
    return source;
  }
  async setSceneItemVisibility(sceneName:string,sceneItemId:number,enabled:boolean){
    await obsService.setSceneItemEnabled(sceneName,sceneItemId,enabled);
    const items=await obsService.getSceneItems(sceneName);
    const item=items.find(source=>source.sceneItemId===sceneItemId);
    if(!item||item.sceneItemEnabled!==enabled)throw new Error('OBS não confirmou a visibilidade da fonte.');
    return item;
  }
  async addBrowserSource(sceneName:string,sourceName:string,url:string,width=1920,height=1080){
    await obsService.createBrowserSource(sceneName,sourceName,url,width,height);
    const source=await obsService.getInputSettings(sourceName);
    if(source.inputKind!=='browser_source'||source.inputSettings?.url!==url) throw new Error('Fonte Browser não foi confirmada pelo OBS.');
    const items=await obsService.getSceneItems(sceneName);if(!items.some(item=>item.sourceName===sourceName))throw new Error('A Browser Source foi criada, mas não está presente na cena solicitada.');
    return source;
  }
}
export const obsAdapter=new OBSStudioAdapter();
