import OBSWebSocket from 'obs-websocket-js';
import { SceneItem, StreamStats, OBSSceneSource } from '../types';
import {reportHubError} from './errorReporting';

export class OBSWebSocketService {
  private obs: OBSWebSocket | null = null;
  private isConnected = false;
  private isConnecting = false;
  private statsInterval: number | null = null;
  public onConnectionStateChange?: (connected: boolean, error?: string) => void;
  public onSceneChange?: (sceneName: string) => void;
  public onSceneListChange?: (scenes: SceneItem[]) => void;
  public onStreamStateChange?: (isStreaming: boolean) => void;
  public onRecordStateChange?: (isRecording: boolean) => void;
  public onStatsUpdate?: (stats: Partial<StreamStats>) => void;
  public onVolumeChange?: (volumePercent: number) => void;
  public onInputVolumeMeters?: (levels:Array<{inputName:string;peakDb:number}>)=>void;
  private inputMeterListeners=new Set<(levels:Array<{inputName:string;peakDb:number}>)=>void>();
  public subscribeInputVolumeMeters(listener:(levels:Array<{inputName:string;peakDb:number}>)=>void){this.inputMeterListeners.add(listener);return()=>this.inputMeterListeners.delete(listener);}
  private automationListeners=new Set<(event:{type:string;at:number;payload:Record<string,unknown>})=>void>();
  public subscribeAutomationEvents(listener:(event:{type:string;at:number;payload:Record<string,unknown>})=>void){this.automationListeners.add(listener);return()=>this.automationListeners.delete(listener);}
  private emitAutomation(type:string,payload:Record<string,unknown>){for(const listener of this.automationListeners){try{listener({type,at:Date.now(),payload});}catch(error){reportHubError(error,'Evento OBS','Um listener não conseguiu processar um evento OBS.');}}}

  constructor() { this.createClient(); }

  private createClient() {
    this.obs = new OBSWebSocket();
    this.obs.on('ConnectionClosed', () => {
      this.isConnected = false;
      this.isConnecting = false;
      this.stopStatsPolling();
      this.onConnectionStateChange?.(false, 'Conexão com OBS encerrada.');
    });
    this.obs.on('CurrentProgramSceneChanged', (data: { sceneName: string }) => { this.onSceneChange?.(data.sceneName); this.emitAutomation('scene.changed',{sceneName:data.sceneName}); });
    this.obs.on('MediaInputPlaybackEnded',(data:any)=>this.emitAutomation('media.ended',{inputName:data.inputName}));
    this.obs.on('InputVolumeMeters',(data:any)=>{
      const levels=Array.isArray(data.inputs)?data.inputs.map((input:any)=>{const peaks:number[]=[];const collect=(node:any):void=>{if(!Array.isArray(node))return;if(node.length>=2&&node.every((v:any)=>typeof v==='number')){peaks.push(node[1]);return;}node.forEach(collect);};collect(input.inputLevels);const peak=peaks.length?Math.max(...peaks):0;return {inputName:String(input.inputName||''),peakDb:peak>0?20*Math.log10(peak):-100};}).filter((x:any)=>x.inputName):[];
      if(levels.length){this.onInputVolumeMeters?.(levels);for(const listener of this.inputMeterListeners)listener(levels);}
    });
    this.obs.on('StreamStateChanged', (data: { outputActive: boolean }) => { this.onStreamStateChange?.(data.outputActive); this.emitAutomation(data.outputActive?'stream.started':'stream.stopped',{}); });
    this.obs.on('RecordStateChanged', (data: { outputActive: boolean }) => { this.onRecordStateChange?.(data.outputActive); this.emitAutomation(data.outputActive?'recording.started':'recording.stopped',{}); });
    this.obs.on('SceneListChanged', () => { void this.fetchScenes().catch(error => reportHubError(error,'OBS · atualização de cenas','Não foi possível atualizar a lista de cenas. Os dados anteriores foram preservados.')); });
    this.obs.on('SceneCreated', () => { void this.fetchScenes().catch(error => reportHubError(error,'OBS · nova cena','A nova cena foi criada, mas a lista não pôde ser atualizada.')); });
  }

  private requireConnection(): OBSWebSocket {
    if (!this.isConnected || !this.obs) throw new Error('OBS não está conectado. Conecte ao OBS Studio antes de executar este comando.');
    return this.obs;
  }

  public async connect(host: string, port: number, password?: string): Promise<{ version: string; wsVersion: string }> {
    if (this.isConnected) await this.disconnect();
    this.isConnecting = true;
    if (!this.obs) this.createClient();
    let wsUrl = host.trim();
    if (!/^wss?:\/\//i.test(wsUrl)) wsUrl = `ws://${wsUrl}:${port}`;
    else if (!/:\d+(?:\/|$)/.test(wsUrl.replace(/^wss?:\/\//i, ''))) wsUrl = `${wsUrl}:${port}`;
    try {
      const response = await this.obs!.connect(wsUrl, password || undefined, { rpcVersion: 1 });
      this.isConnected = true;
      this.isConnecting = false;
      await this.fetchScenes();
      const [streamStatus, recordStatus] = await Promise.all([this.obs!.call('GetStreamStatus'), this.obs!.call('GetRecordStatus')]);
      this.onStreamStateChange?.(streamStatus.outputActive);
      this.onRecordStateChange?.(recordStatus.outputActive);
      this.startStatsPolling();
      this.onConnectionStateChange?.(true);
      return { version: response.obsWebSocketVersion ?? 'unknown', wsVersion: response.negotiatedRpcVersion == null ? 'unknown' : String(response.negotiatedRpcVersion) };
    } catch (error) {
      this.isConnected = false;
      this.isConnecting = false;
      this.stopStatsPolling();
      const failedClient=this.obs;
      this.obs=null;
      try{await failedClient?.disconnect();}catch(cleanupError){reportHubError(cleanupError,'OBS · limpeza após falha','A conexão falhou e a limpeza do WebSocket também encontrou um erro.');}
      this.createClient();
      const message = error instanceof Error ? error.message : String(error);
      this.onConnectionStateChange?.(false, message);
      throw error;
    }
  }

  public async disconnect(): Promise<void> {
    this.stopStatsPolling();
    const client = this.obs;
    this.isConnected = false;
    this.isConnecting = false;
    if (client) {
      try { await client.disconnect(); } finally { this.obs = null; }
    }
    this.onConnectionStateChange?.(false);
  }

  public getIsConnected() { return this.isConnected; }
  public getIsConnecting() { return this.isConnecting; }

  public async setScene(sceneName: string): Promise<void> {
    await this.requireConnection().call('SetCurrentProgramScene', { sceneName });
  }
  public async getCurrentScene(): Promise<string> {
    const result = await this.requireConnection().call('GetCurrentProgramScene');
    if (typeof result.currentProgramSceneName !== 'string' || !result.currentProgramSceneName) throw new Error('OBS não retornou a cena ativa atual.');
    return result.currentProgramSceneName;
  }
  public async getVideoSettings(): Promise<{baseWidth:number;baseHeight:number;outputWidth:number;outputHeight:number;fpsNumerator:number;fpsDenominator:number}> {
    const result = await this.requireConnection().call('GetVideoSettings');
    return {baseWidth:result.baseWidth,baseHeight:result.baseHeight,outputWidth:result.outputWidth,outputHeight:result.outputHeight,fpsNumerator:result.fpsNumerator,fpsDenominator:result.fpsDenominator};
  }
  public async getCurrentSceneCollectionName(): Promise<string> {
    const result = await this.requireConnection().call('GetSceneCollectionList');
    if (typeof result.currentSceneCollectionName !== 'string' || !result.currentSceneCollectionName) throw new Error('OBS não retornou a coleção ativa.');
    return result.currentSceneCollectionName;
  }
  private async waitForOutputState(kind:'stream'|'record',expected:boolean,timeoutMs=10000){const deadline=Date.now()+timeoutMs;let last=false;while(Date.now()<deadline){const result=await this.requireConnection().call(kind==='stream'?'GetStreamStatus':'GetRecordStatus');last=Boolean(result.outputActive);if(last===expected)return;await new Promise(resolve=>setTimeout(resolve,250));}throw new Error('OBS não confirmou '+(kind==='stream'?'transmissão':'gravação')+' '+(expected?'ativa':'parada')+'; estado atual='+last+'.');}
  public async startStream(): Promise<void> { await this.requireConnection().call('StartStream'); await this.waitForOutputState('stream',true); }
  public async stopStream(): Promise<void> { await this.requireConnection().call('StopStream'); await this.waitForOutputState('stream',false); }
  public async startRecord(): Promise<void> { await this.requireConnection().call('StartRecord'); await this.waitForOutputState('record',true); }
  public async stopRecord(): Promise<void> { await this.requireConnection().call('StopRecord'); await this.waitForOutputState('record',false); }
  public async saveReplayBuffer(): Promise<void> { await this.requireConnection().call('SaveReplayBuffer'); }
  public async getInputVolume(inputName: string): Promise<number> {
    const result = await this.requireConnection().call('GetInputVolume', { inputName });
    if (typeof result.inputVolumeDb !== 'number') throw new Error('OBS não retornou o volume atual da fonte '+inputName+'.');
    return result.inputVolumeDb;
  }
  public async getInputMute(inputName: string): Promise<boolean> {
    const result = await this.requireConnection().call('GetInputMute', { inputName });
    if (typeof result.inputMuted !== 'boolean') throw new Error('OBS não retornou o estado de mute da fonte '+inputName+'.');
    return result.inputMuted;
  }
  public async getStreamServiceSettings(): Promise<{streamServiceType:string;streamServiceSettings:Record<string,unknown>}> {
    const result = await this.requireConnection().call('GetStreamServiceSettings');
    if (typeof result.streamServiceType !== 'string' || !result.streamServiceSettings) throw new Error('OBS não retornou as configurações de serviço de transmissão.');
    return result;
  }
  public async getInputText(inputName: string): Promise<string> {
    const result = await this.requireConnection().call('GetInputSettings', { inputName });
    const text = result.inputSettings?.text;
    if (typeof text !== 'string') throw new Error('OBS não retornou o texto atual da fonte '+inputName+'.');
    return text;
  }

  public async setVolume(inputName: string, volumeDb: number): Promise<void> {
    await this.requireConnection().call('SetInputVolume', { inputName, inputVolumeDb: volumeDb });
  }
  public async createSceneCollection(sceneCollectionName: string): Promise<void> {
    const client = this.requireConnection();
    await client.call('CreateSceneCollection', { sceneCollectionName });
    await client.call('SetCurrentSceneCollection', { sceneCollectionName });
  }
  public async setTextSource(sourceName: string, text: string): Promise<boolean> {
    await this.requireConnection().call('SetInputSettings', { inputName: sourceName, inputSettings: { text }, overlay: true });
    return true;
  }
  public async setStreamServiceSettings(serviceType: string, server: string, key: string): Promise<boolean> {
    await this.requireConnection().call('SetStreamServiceSettings', { streamServiceType: serviceType || 'rtmp_custom', streamServiceSettings: { server, key } });
    return true;
  }
  public async startVirtualCam(): Promise<boolean> { await this.requireConnection().call('StartVirtualCam'); return true; }
  public async stopVirtualCam(): Promise<boolean> { await this.requireConnection().call('StopVirtualCam'); return true; }
  public async toggleVirtualCam(): Promise<boolean> {
    const result = await this.requireConnection().call('ToggleVirtualCam');
    return result.outputActive;
  }
  public async getVirtualCamStatus(): Promise<boolean> {
    const result = await this.requireConnection().call('GetVirtualCamStatus');
    return result.outputActive;
  }
  public async verifyVendorInstalled(vendorName: string): Promise<boolean> {
    const probe = vendorName === 'aitum-vertical-canvas' ? 'version' : vendorName === 'sorayuki.multi_rtmp' ? 'list_targets' : '';
    if (!probe) throw new Error('Não existe rotina de descoberta validada para o plugin '+vendorName+'.');
    const response = await this.requireConnection().call('CallVendorRequest', { vendorName, requestType: probe, requestData: {} });
    const data = response.responseData;
    if (!data || data.success === false || (vendorName === 'aitum-vertical-canvas' && data.success !== true)) throw new Error('Plugin/API '+vendorName+' não respondeu ao teste '+probe+'. Instale a versão compatível e reinicie o OBS.');
    if (vendorName === 'sorayuki.multi_rtmp' && !Array.isArray(data.targets)) throw new Error('Multi-RTMP respondeu, mas não retornou a lista de destinos. A API compatível não está disponível.');
    return true;
  }

  public async callVendor(vendorName: string, requestType: string, requestData?: Record<string, unknown>): Promise<any> {
    const response = await this.requireConnection().call('CallVendorRequest', { vendorName, requestType, requestData: requestData as any });
    if (response.responseData && (response.responseData.success === false || (typeof response.responseData.error==='string'&&response.responseData.error.length>0))) throw new Error(String(response.responseData.error || 'O plugin '+vendorName+' rejeitou '+requestType+'.'));
    if (!response.responseData) throw new Error('OBS não retornou resposta do plugin '+vendorName+'.');
    return response.responseData;
  }

  public async waitForAitumVerticalStatus(expectedStreaming: boolean, width = 1080, height = 1920, timeoutMs = 7000): Promise<{streaming:boolean;recording:boolean}> {
    const deadline=Date.now()+timeoutMs;let lastError='';
    while(Date.now()<deadline) {
      try {
        const status=await this.callVendor('aitum-vertical-canvas','status',{width,height});
        if(status.success===true&&typeof status.streaming==='boolean'&&typeof status.recording==='boolean'&&status.streaming===expectedStreaming) return {streaming:status.streaming,recording:status.recording};
        lastError='Estado atual streaming='+String(status.streaming);
      } catch(error) { lastError=error instanceof Error?error.message:String(error); }
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    throw new Error('Aitum Vertical não confirmou '+(expectedStreaming?'início':'parada')+' em '+timeoutMs+'ms. '+lastError);
  }

  public async waitForMultiRtmpTargetStates(expected: Array<{name:string;streaming:boolean}>, timeoutMs = 12000): Promise<Array<{id:string;name:string;streaming:boolean;enabled:boolean;server?:string}>> {
    if(!expected.length) throw new Error('Nenhum destino foi informado para validação.');
    const deadline=Date.now()+timeoutMs;let lastError='';
    while(Date.now()<deadline) {
      try {
        const outputs=await this.getMultiRtmpOutputStatuses();
        const byName=new Map(outputs.map(o=>[o.name.trim().toLowerCase(),o]));
        const mismatch=expected.filter(item=>byName.get(item.name.trim().toLowerCase())?.streaming!==item.streaming);
        const unexpected=outputs.filter(item=>!expected.some(wanted=>wanted.name.trim().toLowerCase()===item.name.trim().toLowerCase()));
        if(outputs.length!==expected.length||unexpected.length)mismatch.push(...unexpected.map(item=>({name:item.name,streaming:!item.streaming})));
        if(!mismatch.length) return outputs;
        lastError='Destinos sem estado esperado: '+mismatch.map(item=>item.name+'='+item.streaming).join(', ');
      } catch(error) { lastError=error instanceof Error?error.message:String(error); }
      await new Promise(resolve=>setTimeout(resolve,350));
    }
    throw new Error('Multi-RTMP não confirmou todos os destinos em '+timeoutMs+'ms. '+lastError);
  }

  public async syncAitumVerticalScene(width = 1080, height = 1920): Promise<{version:string;scene:string;streaming:boolean;recording:boolean}> {
    await this.verifyVendorInstalled('aitum-vertical-canvas');
    const scene = await this.getCurrentScene();
    const switched = await this.callVendor('aitum-vertical-canvas','switch_scene',{scene});
    if (switched.success !== true) throw new Error('Aitum Vertical não aceitou a troca de cena.');
    let current:any=null;
    const sceneDeadline=Date.now()+7000;
    while(Date.now()<sceneDeadline) {
      current=await this.callVendor('aitum-vertical-canvas','current_scene',{width,height});
      if(current.success===true&&current.scene===scene) break;
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    if (current?.success !== true || current.scene !== scene) throw new Error('Aitum Vertical não confirmou a cena sincronizada. Esperada: '+scene+'; atual: '+String(current?.scene||'desconhecida'));
    const status = await this.callVendor('aitum-vertical-canvas','status',{width,height});
    if (status.success !== true || typeof status.streaming !== 'boolean' || typeof status.recording !== 'boolean') throw new Error('Aitum Vertical não confirmou o estado do canvas '+width+'x'+height+'.');
    const version = await this.callVendor('aitum-vertical-canvas','version');
    if (version.success !== true || typeof version.version !== 'string') throw new Error('Versão do Aitum Vertical não foi confirmada.');
    return {version:version.version,scene,streaming:status.streaming,recording:status.recording};
  }

  public async verifyAitumVerticalCanvas(width = 1080, height = 1920): Promise<{ version: string; width: number; height: number; streaming: boolean; recording: boolean }> {
    const vendorName = 'aitum-vertical-canvas';
    await this.verifyVendorInstalled(vendorName);
    const version = await this.callVendor(vendorName, 'version');
    if (version.success !== true || typeof version.version !== 'string') throw new Error('Aitum Vertical não confirmou a versão da API.');
    const status = await this.callVendor(vendorName, 'status', { width, height });
    if (status.success !== true || typeof status.streaming !== 'boolean' || typeof status.recording !== 'boolean') throw new Error(`Aitum Vertical não confirmou o estado do canvas ${width}x${height}.`);
    return { version: version.version, width, height, streaming: Boolean(status.streaming), recording: Boolean(status.recording) };
  }

  public async discoverVendorPlugin(vendorName:string):Promise<{status:'installed'|'missing'|'unavailable';detail:string}>{
    try{
      await this.verifyVendorInstalled(vendorName);
      return {status:'installed',detail:'API do plugin respondeu ao teste de descoberta.'};
    }catch(error){
      const detail=error instanceof Error?error.message:String(error);
      const missing=/vendor.{0,30}(not found|unknown|not registered)|unknown vendor|vendor not registered/i.test(detail);
      return {status:missing?'missing':'unavailable',detail};
    }
  }

  public async verifyMultiRtmpPlugin(): Promise<boolean> { return this.verifyVendorInstalled('sorayuki.multi_rtmp'); }

  public async getMultiRtmpOutputStatuses(): Promise<Array<{ id: string; name: string; streaming: boolean; enabled:boolean; server?:string }>> {
    const response = await this.callVendor('sorayuki.multi_rtmp', 'list_targets');
    const outputs = response.targets ?? response.outputs ?? response.destinations;
    if (!Array.isArray(outputs)) throw new Error('O plugin Multi-RTMP não forneceu uma lista de saídas válida; estado dos destinos permanece desconhecido.');
    return outputs.map((item: any) => {
      const id = String(item.id ?? item.key ?? '');
      const name = String(item.name ?? item.title ?? '');
      const raw = item.streaming ?? item.is_streaming ?? item.outputActive ?? item.isRunning;
      if (!id || !name || typeof raw !== 'boolean') throw new Error('Resposta do Multi-RTMP sem identificador ou estado booleano por saída.');
      return { id, name, streaming: raw, enabled: item.enabled !== false, server:typeof item.server==='string'?item.server:undefined };
    });
  }

  public async addMultiRtmpTarget(name:string,server:string,streamKey:string,protocol='RTMP'):Promise<{id:string;name:string;streaming:boolean;enabled:boolean;server?:string}>{
    if(!name.trim()||!server.trim()||!streamKey.trim())throw new Error('Nome, servidor RTMP e chave são obrigatórios.');
    const created=await this.callVendor('sorayuki.multi_rtmp','add_target',{name:name.trim(),protocol});
    if(created.status!=='target_added')throw new Error('Multi-RTMP não confirmou criação do destino.');
    const deadline=Date.now()+5000;let target:any=null;
    while(Date.now()<deadline){const list=await this.getMultiRtmpOutputStatuses();target=list.find(item=>item.name.toLowerCase()===name.trim().toLowerCase());if(target)break;await new Promise(resolve=>setTimeout(resolve,200));}
    if(!target)throw new Error('Destino criado, mas não apareceu na leitura da lista do plugin.');
    try {
      const service=await this.callVendor('sorayuki.multi_rtmp','update_service_param',{id:target.id,key:'server',value:server.trim()});
      if(service.status!=='service_param_updated')throw new Error('Plugin não confirmou a gravação do servidor RTMP.');
      const key=await this.callVendor('sorayuki.multi_rtmp','update_stream_key',{id:target.id,streamKey});
      if(key.status!=='stream_key_updated')throw new Error('Plugin não confirmou a gravação da chave de transmissão.');
      const refreshed=await this.getMultiRtmpOutputStatuses();
      const verified=refreshed.find(item=>item.id===target.id);
      if(!verified||verified.name!==name.trim()||verified.server!==server.trim())throw new Error('O plugin não confirmou nome e servidor RTMP após a configuração. A chave foi aceita pelo ACK da API, mas não é exposta para leitura por segurança.');
      return verified;
    } catch(error) {
      try { await this.deleteMultiRtmpTarget(target.id); }
      catch(rollbackError) { throw new Error('Configuração do destino falhou e a remoção de segurança também falhou. Verifique o plugin OBS. '+String(rollbackError)); }
      throw error;
    }
  }
  public async deleteMultiRtmpTarget(id:string):Promise<void>{
    const result=await this.callVendor('sorayuki.multi_rtmp','delete_target',{id});
    if(result.status!=='target_deleted')throw new Error('Multi-RTMP não confirmou exclusão do destino.');
    const remaining=await this.getMultiRtmpOutputStatuses();
    if(remaining.some(item=>item.id===id))throw new Error('Destino ainda aparece na lista após solicitação de exclusão.');
  }
  public async createMediaSource(sceneName:string,sourceName:string,filePath:string):Promise<void>{
    if(!filePath.trim())throw new Error('Informe o caminho local do arquivo de mídia.');
    const client=this.requireConnection();
    const list=await client.call('GetInputList');
    const exists=Array.isArray(list.inputs)&&list.inputs.some((input:any)=>input.inputName===sourceName);
    if(exists){
      const current=await client.call('GetInputSettings',{inputName:sourceName});
      if(current.inputKind!=='ffmpeg_source')throw new Error('Já existe uma fonte com esse nome, mas ela não é uma fonte de mídia.');
      await client.call('SetInputSettings',{inputName:sourceName,inputSettings:{local_file:filePath.trim(),looping:false,clear_on_media_end:true},overlay:true});
      const items=await client.call('GetSceneItemList',{sceneName});
      if(!items.sceneItems.some((item:any)=>item.sourceName===sourceName))await client.call('CreateSceneItem',{sceneName,sourceName,sceneItemEnabled:true});
    }else{
      await client.call('CreateInput',{sceneName,inputName:sourceName,inputKind:'ffmpeg_source',inputSettings:{local_file:filePath.trim(),looping:false,clear_on_media_end:true},sceneItemEnabled:true});
    }
    const verified=await client.call('GetInputSettings',{inputName:sourceName});
    if(verified.inputKind!=='ffmpeg_source'||verified.inputSettings?.local_file!==filePath.trim())throw new Error('OBS não confirmou a fonte de mídia e o caminho local configurado.');
  }
  public async getSceneItems(sceneName:string):Promise<OBSSceneSource[]>{
    const result=await this.requireConnection().call('GetSceneItemList',{sceneName});
    if(!Array.isArray(result.sceneItems))throw new Error('OBS não retornou as fontes da cena '+sceneName+'.');
    return result.sceneItems.map((item:any)=>{
      if(typeof item.sceneItemId!=='number'||typeof item.sourceName!=='string'||typeof item.sceneItemEnabled!=='boolean')throw new Error('OBS retornou um item de cena sem ID, nome ou visibilidade verificável.');
      return {sceneItemId:item.sceneItemId,sourceName:item.sourceName,sceneItemEnabled:item.sceneItemEnabled};
    });
  }
  public async getSceneItemTransform(sceneName:string,sceneItemId:number):Promise<Record<string,unknown>> {
    const result=await this.requireConnection().call('GetSceneItemTransform',{sceneName,sceneItemId});
    if(!result.sceneItemTransform||typeof result.sceneItemTransform!=='object')throw new Error('OBS não retornou a transformação da fonte '+sceneItemId+'.');
    return result.sceneItemTransform as Record<string,unknown>;
  }
  public async setSceneItemTransform(sceneName:string,sceneItemId:number,sceneItemTransform:Record<string,unknown>):Promise<void> {
    await this.requireConnection().call('SetSceneItemTransform',{sceneName,sceneItemId,sceneItemTransform:sceneItemTransform as any});
    const actual=await this.getSceneItemTransform(sceneName,sceneItemId);
    for(const [key,value] of Object.entries(sceneItemTransform)){
      const received=actual[key];
      const matches=typeof value==='number'&&typeof received==='number'?Math.abs(received-value)<=0.01:JSON.stringify(received)===JSON.stringify(value);
      if(!matches)throw new Error('OBS não confirmou a transformação '+key+' da fonte '+sceneItemId+'.');
    }
  }
  public async sendSourceToBottom(sceneName:string,sourceName:string):Promise<void> {
    const client=this.requireConnection();
    const current=await client.call('GetSceneItemList',{sceneName});
    const item=current.sceneItems?.find((entry:any)=>entry.sourceName===sourceName) as any;
    if(!item)throw new Error('Fonte '+sourceName+' não encontrada na cena '+sceneName+'.');
    const targetIndex=Number(current.sceneItems.length-1);
    await client.call('SetSceneItemIndex',{sceneName,sceneItemId:Number(item.sceneItemId),sceneItemIndex:targetIndex});
    const verified=await client.call('GetSceneItemList',{sceneName});
    const actual=verified.sceneItems?.find((entry:any)=>entry.sourceName===sourceName);
    if(!actual||Number(actual.sceneItemIndex)!==targetIndex)throw new Error('OBS não confirmou a camada de fundo atrás das demais fontes na cena '+sceneName+'.');
  }
  public async sendSourceBehindSource(sceneName:string,sourceName:string,foregroundSourceName:string):Promise<void> {
    const client=this.requireConnection();
    const current=await client.call('GetSceneItemList',{sceneName});
    const items=current.sceneItems||[];
    const background=items.find((entry:any)=>entry.sourceName===sourceName) as any;
    if(!background)throw new Error('Fonte de fundo '+sourceName+' não encontrada na cena '+sceneName+'.');
    const foreground=items.find((entry:any)=>entry.sourceName===foregroundSourceName) as any;
    if(!foreground){await this.sendSourceToBottom(sceneName,sourceName);return;}
    const targetIndex=Number(foreground.sceneItemIndex)+(Number(background.sceneItemIndex)<Number(foreground.sceneItemIndex)?0:1);
    await client.call('SetSceneItemIndex',{sceneName,sceneItemId:Number(background.sceneItemId),sceneItemIndex:targetIndex});
    const verified=await client.call('GetSceneItemList',{sceneName});
    const actualBackground=verified.sceneItems?.find((entry:any)=>entry.sourceName===sourceName) as any;
    const actualForeground=verified.sceneItems?.find((entry:any)=>entry.sourceName===foregroundSourceName) as any;
    if(!actualBackground||!actualForeground||Number(actualBackground.sceneItemIndex)!==Number(actualForeground.sceneItemIndex)+1)throw new Error('OBS não confirmou o fundo virtual imediatamente atrás de '+foregroundSourceName+' na cena '+sceneName+'.');
  }
  public async sendSourceToTop(sceneName:string,sourceName:string):Promise<void> {
    const client=this.requireConnection();
    const current=await client.call('GetSceneItemList',{sceneName});
    const item=current.sceneItems?.find((entry:any)=>entry.sourceName===sourceName) as any;
    if(!item)throw new Error('Fonte '+sourceName+' não encontrada na cena '+sceneName+'.');
    await client.call('SetSceneItemIndex',{sceneName,sceneItemId:Number(item.sceneItemId),sceneItemIndex:0});
    const verified=await client.call('GetSceneItemList',{sceneName});
    const actual=verified.sceneItems?.find((entry:any)=>entry.sourceName===sourceName) as any;
    if(!actual||Number(actual.sceneItemIndex)!==0)throw new Error('OBS não confirmou a camada superior da fonte '+sourceName+'.');
  }
  public async setSceneItemEnabled(sceneName:string,sceneItemId:number,enabled:boolean):Promise<void>{
    await this.requireConnection().call('SetSceneItemEnabled',{sceneName,sceneItemId,sceneItemEnabled:enabled});
    const items=await this.getSceneItems(sceneName);
    const actual=items.find(item=>item.sceneItemId===sceneItemId);
    if(!actual||actual.sceneItemEnabled!==enabled)throw new Error('OBS não confirmou a visibilidade da fonte solicitada.');
  }
  public async fetchScenes(): Promise<SceneItem[]> {
    const client = this.requireConnection();
    const response = await client.call('GetSceneList');
    const current = response.currentProgramSceneName;
    const rawScenes = response.scenes as Array<{ sceneName: string; sceneIndex: number }>;
    const mapped = await Promise.all(rawScenes.map(async scene => {
      const items = await client.call('GetSceneItemList', { sceneName: scene.sceneName });
      return {
        id: `obs-scene-${scene.sceneIndex}`,
        name: scene.sceneName,
        active: scene.sceneName === current,
        sourcesCount: items.sceneItems.length,
        type: scene.sceneName.toLowerCase().includes('cam') ? 'camera' :
          scene.sceneName.toLowerCase().includes('midia') || scene.sceneName.toLowerCase().includes('apresentacao') ? 'media' :
          scene.sceneName.toLowerCase().includes('vert') ? 'vertical' : 'standard',
      } as SceneItem;
    }));
    this.onSceneListChange?.(mapped);
    if (current) this.onSceneChange?.(current);
    return mapped;
  }

  public async setVideoSettings(fpsNumerator: number, fpsDenominator: number, baseWidth: number, baseHeight: number, outputWidth: number, outputHeight: number): Promise<boolean> {
    await this.requireConnection().call('SetVideoSettings', { fpsNumerator, fpsDenominator, baseWidth, baseHeight, outputWidth, outputHeight });
    return true;
  }
  public async getInputSettings(inputName:string):Promise<{inputKind:string;inputSettings:Record<string,unknown>}> {
    const result=await this.requireConnection().call('GetInputSettings',{inputName});
    if(typeof result.inputKind!=='string'||!result.inputSettings)throw new Error('OBS não retornou configurações verificáveis para '+inputName+'.');
    return {inputKind:result.inputKind,inputSettings:result.inputSettings};
  }
  public async getSourceFilters(sourceName:string):Promise<Array<{filterName:string;filterEnabled:boolean;filterKind:string;filterSettings:Record<string,unknown>}>> {
    const result=await this.requireConnection().call('GetSourceFilterList',{sourceName});
    if(!Array.isArray(result.filters))throw new Error('OBS não retornou a lista de filtros de '+sourceName+'.');
    return result.filters.map((filter:any)=>{if(typeof filter.filterName!=='string'||typeof filter.filterEnabled!=='boolean')throw new Error('Resposta de filtro sem nome ou estado booleano.');return {filterName:filter.filterName,filterEnabled:filter.filterEnabled,filterKind:String(filter.filterKind||'unknown'),filterSettings:filter.filterSettings||{}};});
  }
  public async getSourceFilterKinds():Promise<string[]> {
    const result=await this.requireConnection().call('GetSourceFilterKindList');
    if(!Array.isArray(result.sourceFilterKinds)||!result.sourceFilterKinds.every((kind:any)=>typeof kind==='string'))throw new Error('OBS não retornou uma lista válida de tipos de filtro.');
    return result.sourceFilterKinds;
  }
  public async upsertSourceFilter(sourceName:string,filterName:string,filterKind:string,filterSettings:Record<string,unknown>,enabled=true):Promise<void> {
    if(!sourceName.trim()||!filterName.trim())throw new Error('Selecione uma fonte e informe o nome do filtro.');
    const existing=(await this.getSourceFilters(sourceName)).find(filter=>filter.filterName===filterName);
    if(!enabled){
      if(!existing)throw new Error('O filtro '+filterName+' ainda não existe na fonte '+sourceName+'.');
      await this.setSourceFilterEnabled(sourceName,filterName,false);
      const disabled=(await this.getSourceFilters(sourceName)).find(filter=>filter.filterName===filterName);
      if(!disabled||disabled.filterEnabled)throw new Error('OBS não confirmou a desativação do filtro '+filterName+'.');
      return;
    }
    const kinds=await this.getSourceFilterKinds();
    if(!kinds.includes(filterKind))throw new Error('Este filtro não está disponível nesta instalação do OBS: '+filterKind+'. Instale/ative o plugin correspondente e reinicie o OBS.');
    if(existing&&existing.filterKind!==filterKind)throw new Error('Já existe um filtro com esse nome e tipo diferente na fonte selecionada.');
    if(!existing){
      const defaults=await this.requireConnection().call('GetSourceFilterDefaultSettings',{filterKind});
      const initialSettings={...(defaults.defaultFilterSettings||{}),...filterSettings};
      await this.requireConnection().call('CreateSourceFilter',{sourceName,filterName,filterKind,filterSettings:initialSettings as any});
    }else await this.setSourceFilterSettings(sourceName,filterName,filterSettings);
    await this.setSourceFilterEnabled(sourceName,filterName,true);
    const verified=(await this.getSourceFilters(sourceName)).find(filter=>filter.filterName===filterName);
    if(!verified||verified.filterKind!==filterKind||!verified.filterEnabled)throw new Error('OBS não confirmou a criação/ativação do filtro '+filterName+'.');
    for(const [key,value] of Object.entries(filterSettings)){
      const actual=verified.filterSettings[key];
      const matches=typeof value==='number'&&typeof actual==='number'?Math.abs(actual-value)<=0.0001:JSON.stringify(actual)===JSON.stringify(value);
      if(!matches)throw new Error('OBS não confirmou o parâmetro '+key+' do filtro '+filterName+'.');
    }
  }
  public async setSourceFilterSettings(sourceName:string,filterName:string,filterSettings:Record<string,unknown>):Promise<void>{
    await this.requireConnection().call('SetSourceFilterSettings',{sourceName,filterName,filterSettings:filterSettings as any,overlay:true});
  }
  public async setSourceFilterEnabled(sourceName:string,filterName:string,filterEnabled:boolean):Promise<void>{
    await this.requireConnection().call('SetSourceFilterEnabled',{sourceName,filterName,filterEnabled});
  }
  /** Read-only runtime audit of OBS filter availability and applied state. Configuration checks are not rendered-frame validation. */
  public async auditSourceFilter(sourceName:string,filterName:string,expectedKind?:string,expectedSettings?:Record<string,unknown>):Promise<{sourceName:string;filterName:string;availableKinds:string[];filterFound:boolean;enabled:boolean;kind:string;settings:Record<string,unknown>;settingsMatch:boolean;issues:string[]}> {
    if(!sourceName.trim()||!filterName.trim())throw new Error('Fonte e nome do filtro são obrigatórios para auditoria.');
    const [availableKinds,filters]=await Promise.all([this.getSourceFilterKinds(),this.getSourceFilters(sourceName)]); const filter=filters.find(item=>item.filterName===filterName); const issues:string[]=[];
    if(!filter){issues.push('Filtro ausente na fonte.');return {sourceName,filterName,availableKinds,filterFound:false,enabled:false,kind:'unknown',settings:{},settingsMatch:false,issues};}
    if(!filter.filterEnabled)issues.push('Filtro existe, mas está desativado.'); if(expectedKind&&filter.filterKind!==expectedKind)issues.push('Tipo divergente: esperado '+expectedKind+', encontrado '+filter.filterKind+'.'); if(expectedKind&&!availableKinds.includes(expectedKind))issues.push('Tipo não listado como disponível nesta instalação.');
    let settingsMatch=true; for(const [key,value] of Object.entries(expectedSettings||{})){const actual=filter.filterSettings[key];const match=typeof value==='number'&&typeof actual==='number'?Math.abs(actual-value)<=0.0001:JSON.stringify(actual)===JSON.stringify(value);if(!match){settingsMatch=false;issues.push('Parâmetro não confirmado: '+key+'.');}}
    return {sourceName,filterName,availableKinds,filterFound:true,enabled:filter.filterEnabled,kind:filter.filterKind,settings:filter.filterSettings,settingsMatch,issues};
  }
  public async auditBrowserOverlay(sceneName:string,sourceName:string,expectedUrl?:string):Promise<{sceneName:string;sourceName:string;inputKind:string;url:string;visible:boolean;urlMatch:boolean;issues:string[]}> {
    const [input,items]=await Promise.all([this.getInputSettings(sourceName),this.getSceneItems(sceneName)]);const item=items.find(entry=>entry.sourceName===sourceName);const url=String(input.inputSettings?.url||'');const issues:string[]=[];
    if(input.inputKind!=='browser_source')issues.push('A entrada não é uma Browser Source.');if(!item)issues.push('Fonte não está presente na cena.');else if(!item.sceneItemEnabled)issues.push('Fonte está desativada na cena.');if(expectedUrl&&url!==expectedUrl)issues.push('URL configurada não corresponde à URL esperada.');
    return {sceneName,sourceName,inputKind:input.inputKind,url,visible:Boolean(item?.sceneItemEnabled),urlMatch:!expectedUrl||url===expectedUrl,issues};
  }
  public async createBrowserSource(sceneName:string,sourceName:string,url:string,width=1920,height=1080):Promise<void>{
    if(!sceneName.trim()||!sourceName.trim())throw new Error('Cena e nome da Browser Source são obrigatórios.');
    if(!/^https:\/\//i.test(url)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url))throw new Error('A URL da fonte Browser precisa usar HTTPS (HTTP só é permitido em localhost).');
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)throw new Error('Dimensões inválidas para a Browser Source.');
    const client=this.requireConnection();
    const list=await client.call('GetInputList');
    const exists=Array.isArray(list.inputs)&&list.inputs.some((input:any)=>input.inputName===sourceName);
    if(exists){
      const current=await client.call('GetInputSettings',{inputName:sourceName});
      if(current.inputKind!=='browser_source')throw new Error('Já existe uma fonte com esse nome, mas ela não é Browser Source.');
      if(current.inputSettings?.url!==url||current.inputSettings?.width!==width||current.inputSettings?.height!==height){
        await client.call('SetInputSettings',{inputName:sourceName,inputSettings:{url,width,height,shutdown:true},overlay:true});
      }
      const sceneItems=await client.call('GetSceneItemList',{sceneName});
      let item=Array.isArray(sceneItems.sceneItems)?sceneItems.sceneItems.find((entry:any)=>entry.sourceName===sourceName):undefined;
      if(!item){
        const created=await client.call('CreateSceneItem',{sceneName,sourceName,sceneItemEnabled:true});
        const createdItemId=Number(created.sceneItemId);
        if(!Number.isInteger(createdItemId))throw new Error('OBS não retornou um identificador válido para a Browser Source criada.');
        item={sceneItemId:createdItemId,sceneItemEnabled:true,sourceName};
      }else if(!item.sceneItemEnabled){
        await client.call('SetSceneItemEnabled',{sceneName,sceneItemId:item.sceneItemId,sceneItemEnabled:true});
      }
    }else{
      await client.call('CreateInput',{sceneName,inputName:sourceName,inputKind:'browser_source',inputSettings:{url,width,height,shutdown:true},sceneItemEnabled:true});
    }
    const [actual,items]=await Promise.all([
      client.call('GetInputSettings',{inputName:sourceName}),
      client.call('GetSceneItemList',{sceneName})
    ]);
    if(actual.inputKind!=='browser_source'||actual.inputSettings?.url!==url||actual.inputSettings?.width!==width||actual.inputSettings?.height!==height)throw new Error('OBS não confirmou URL e dimensões da Browser Source '+sourceName+'.');
    const visible=Array.isArray(items.sceneItems)&&items.sceneItems.find((entry:any)=>entry.sourceName===sourceName);
    if(!visible||!visible.sceneItemEnabled)throw new Error('Browser Source '+sourceName+' não está visível na cena '+sceneName+'.');
  }
  public async setInputMute(inputName: string, inputMuted: boolean): Promise<boolean> {
    await this.requireConnection().call('SetInputMute', { inputName, inputMuted });
    return true;
  }
  public async setInputVolume(inputName: string, inputVolumeMul: number): Promise<boolean> {
    await this.requireConnection().call('SetInputVolume', { inputName, inputVolumeMul });
    return true;
  }

  private startStatsPolling() {
    this.stopStatsPolling();
    this.statsInterval = window.setInterval(async () => {
      if (!this.isConnected || !this.obs) return;
      try {
        const [stats, stream, record] = await Promise.all([
          this.obs.call('GetStats'),
          this.obs.call('GetStreamStatus'),
          this.obs.call('GetRecordStatus'),
        ]);
        const update: Partial<StreamStats> = {
          cpuUsage: Number.isFinite(stats.cpuUsage) ? stats.cpuUsage : undefined,
          fps: Number.isFinite(stats.activeFps) ? stats.activeFps : undefined,
          memoryUsageMb: Number.isFinite(stats.memoryUsage) ? stats.memoryUsage : undefined,
          isStreaming: stream.outputActive,
          streamingTime: Number.isFinite(stream.outputDuration) ? Math.floor(stream.outputDuration / 1000) : undefined,
          bitrate: Number.isFinite(stream.outputBytes) && stream.outputDuration > 0
            ? Math.round(stream.outputBytes * 8 / 1024 / (stream.outputDuration / 1000)) : undefined,
          droppedFrames: Number.isFinite(stream.outputSkippedFrames) ? stream.outputSkippedFrames : undefined,
          totalFrames: Number.isFinite(stream.outputTotalFrames) ? stream.outputTotalFrames : undefined,
          isRecording: record.outputActive,
          recordingTime: Number.isFinite(record.outputDuration) ? Math.floor(record.outputDuration / 1000) : undefined,
        };
        this.onStatsUpdate?.(update);
      } catch (error) {
        reportHubError(error,'OBS · telemetria','Não foi possível atualizar CPU, FPS ou estado da transmissão. Os últimos valores válidos foram preservados.');
      }
    }, 2000);
  }
  private stopStatsPolling() {
    if (this.statsInterval !== null) { clearInterval(this.statsInterval); this.statsInterval = null; }
  }
}
export const obsService = new OBSWebSocketService();
