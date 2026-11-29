import OBSWebSocket from 'obs-websocket-js';
import {reportHubError} from './errorReporting';

export type BroadcastSoftwareId = 'vmix' | 'streamlabs' | 'prism' | 'wirecast' | 'meld' | 'streamerbot';
export interface SoftwareConnectionConfig {
  id: BroadcastSoftwareId; name: string; defaultPort: number;
  protocol: 'http-rest' | 'websocket-rpc' | 'obs-ws-v5' | 'json-rpc';
  host: string; port: number; passwordOrToken?: string;
  connected: boolean; connecting: boolean; isSimulated: boolean;
  lastPingMs?: number; error?: string;
}
export interface VMixInputItem { number:number; name:string; type:'camera'|'media'|'title'|'desktop'|'audio'; isAudioMuted:boolean; isActiveProgram:boolean; isActivePreview:boolean; }
export interface StreamlabsScene { id:string; name:string; active:boolean; resourceId:string; sources:{id:string;resourceId:string;name:string;visible:boolean;muted?:boolean}[]; }
export interface WirecastLayerShot { layer:number; layerName:string; shotId:string; shotName:string; isActive:boolean; }
export interface StreamerBotAction { id:string; name:string; group?:string; enabled:boolean; icon?:string; color?:string; }

declare global { interface Window { QWebChannel?: new (transport: WebSocket, callback: (channel: any) => void) => any } }
type Pending = { software:BroadcastSoftwareId; resolve:(value:any)=>void; reject:(reason:Error)=>void; timer:number };
export class MultiSoftwareService {
  private sockets = new Map<BroadcastSoftwareId, WebSocket>();
  private pending = new Map<string, Pending>();
  private prismClients = new Map<BroadcastSoftwareId, OBSWebSocket>();
  private meldApi: any = null;
  private meldChannel: any = null;
  private async ensureQWebChannel(): Promise<void> {
    if (window.QWebChannel) return;
    await new Promise<void>((resolve,reject)=>{
      const existing=document.querySelector('script[data-meld-qwebchannel]') as HTMLScriptElement|null;
      const script=existing||document.createElement('script');
      let settled=false;
      const finish=(error?:Error)=>{if(settled)return;settled=true;window.clearTimeout(timer);script.removeEventListener('load',onLoad);script.removeEventListener('error',onError);error?reject(error):resolve();};
      const onLoad=()=>finish();
      const onError=()=>finish(new Error('Não foi possível carregar o cliente oficial Qt QWebChannel. Verifique a conexão com a internet ou a política de rede.'));
      const timer=window.setTimeout(()=>finish(new Error('Tempo esgotado carregando o cliente Qt QWebChannel do Meld Studio.')),10000);
      script.addEventListener('load',onLoad,{once:true});script.addEventListener('error',onError,{once:true});
      if(!existing){script.src='https://packages.streamwithmeld.com/qt6.8/qwebchannel.min.js';script.async=true;script.dataset.meldQwebchannel='true';document.head.appendChild(script);}
      else if(window.QWebChannel)finish();
    });
    if(!window.QWebChannel) throw new Error('Cliente Qt QWebChannel não foi inicializado após o carregamento.');
  }
  private async connectMeld(host:string,port:number):Promise<void>{
    await this.ensureQWebChannel();
    const socket=new WebSocket(`ws://${host}:${port}`);
    await this.waitSocket(socket);
    await new Promise<void>((resolve,reject)=>{
      const timer=window.setTimeout(()=>{socket.close();reject(new Error('Meld Studio não concluiu o handshake QWebChannel.'))},7000);
      try{const QWebChannelCtor=window.QWebChannel;if(!QWebChannelCtor)throw new Error('Cliente QWebChannel ausente.');this.meldChannel=new QWebChannelCtor(socket,(channel:any)=>{window.clearTimeout(timer);this.meldApi=channel.objects?.meld;if(!this.meldApi){reject(new Error('O servidor respondeu, mas o objeto de API Meld não foi publicado.'));return;}this.sockets.set('meld',socket);socket.onclose=()=>{this.update('meld',{connected:false,connecting:false,error:'Meld Studio encerrou a conexão QWebChannel.'});};resolve();});}
      catch(error){window.clearTimeout(timer);reject(error instanceof Error?error:new Error(String(error)));}
    });
  }
  public configs: Record<BroadcastSoftwareId, SoftwareConnectionConfig> = {
    vmix:{id:'vmix',name:'vMix Live Production',defaultPort:8088,protocol:'http-rest',host:'localhost',port:8088,connected:false,connecting:false,isSimulated:false},
    streamlabs:{id:'streamlabs',name:'Streamlabs Desktop',defaultPort:59650,protocol:'websocket-rpc',host:'localhost',port:59650,connected:false,connecting:false,isSimulated:false},
    prism:{id:'prism',name:'PRISM Live Studio',defaultPort:4455,protocol:'obs-ws-v5',host:'localhost',port:4455,connected:false,connecting:false,isSimulated:false},
    wirecast:{id:'wirecast',name:'Telestream Wirecast',defaultPort:0,protocol:'http-rest',host:'localhost',port:0,connected:false,connecting:false,isSimulated:false},
    meld:{id:'meld',name:'Meld Studio',defaultPort:13376,protocol:'websocket-rpc',host:'localhost',port:13376,connected:false,connecting:false,isSimulated:false},
    streamerbot:{id:'streamerbot',name:'Streamer.bot',defaultPort:8080,protocol:'json-rpc',host:'localhost',port:8080,connected:false,connecting:false,isSimulated:false},
  };
  private listeners = new Map<string,Array<(data:any)=>void>>();
  public subscribe(event:string,callback:(data:any)=>void){const list=this.listeners.get(event)||[];list.push(callback);this.listeners.set(event,list);return()=>this.listeners.set(event,(this.listeners.get(event)||[]).filter(cb=>cb!==callback));}
  private notify(event:string,data:any){(this.listeners.get(event)||[]).forEach(cb=>{try{cb(data);}catch(error){reportHubError(error,'Multi-Software · listener','Um componente não conseguiu processar uma atualização de conexão.');}});}
  private update(id:BroadcastSoftwareId,patch:Partial<SoftwareConnectionConfig>){Object.assign(this.configs[id],patch);this.notify('configChange',{...this.configs[id]});}
  private assertConnected(id:BroadcastSoftwareId){const c=this.configs[id];if(!c.connected)throw new Error(`${c.name} não está conectado. Nenhum comando foi enviado.`);}
  private url(id:BroadcastSoftwareId){const c=this.configs[id];const host=c.host.includes('://')?c.host:`ws://${c.host}`;return `${host.replace(/\/$/,'')}:${c.port}`;}
  private httpUrl(id:BroadcastSoftwareId,path='/api/'){const c=this.configs[id];const protocol=c.host.startsWith('https://')?'https':'http';const host=c.host.replace(/^https?:\/\//,'').replace(/\/$/,'');return `${protocol}://${host}:${c.port}${path}`;}
  private async httpRequest(id:BroadcastSoftwareId,path:string,init:RequestInit={}):Promise<Response>{
    const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),5000);
    try{
      let response:Response;
      try{response=await fetch(this.httpUrl(id,path),{...init,signal:controller.signal,mode:'cors'});}
      catch(e){if(controller.signal.aborted)throw new Error(`Tempo esgotado aguardando ${this.configs[id].name}. Verifique se o programa está aberto e se a porta está correta.`);throw new Error(`Não foi possível alcançar ${this.configs[id].name}. Verifique host, porta, firewall e CORS: ${e instanceof Error?e.message:String(e)}`);}
      if(!response.ok)throw new Error(`${this.configs[id].name} respondeu HTTP ${response.status}. Verifique permissões e configuração da API local.`);
      return response;
    }finally{clearTimeout(timer);}
  }
  private waitSocket(ws:WebSocket,timeoutMs=5000):Promise<void>{return new Promise((resolve,reject)=>{const timer=window.setTimeout(()=>{cleanup();try{ws.close();}catch{}reject(new Error('Tempo esgotado ao conectar WebSocket. Verifique host, porta, firewall e se o serviço está ativo.'));},timeoutMs);const cleanup=()=>{clearTimeout(timer);ws.removeEventListener('open',onOpen);ws.removeEventListener('error',onError);ws.removeEventListener('close',onClose);};const onOpen=()=>{cleanup();resolve();};const onError=()=>{cleanup();reject(new Error('WebSocket recusou a conexão. Confirme que a API está habilitada e que a porta/credencial estão corretas.'));};const onClose=()=>{cleanup();reject(new Error('O programa encerrou o WebSocket antes de concluir a conexão. Verifique a versão e as permissões da API.'));};ws.addEventListener('open',onOpen,{once:true});ws.addEventListener('error',onError,{once:true});ws.addEventListener('close',onClose,{once:true});});}
  private attachRpcSocket(id:BroadcastSoftwareId,ws:WebSocket){
    ws.onmessage=(event)=>{const frame=String(event.data);if(frame==='o'||frame==='h'||frame==='c')return;let messages:string[]=[];try{messages=frame.startsWith('a')?JSON.parse(frame.slice(1)):[frame];}catch{return;}for(const raw of messages){let msg:any;try{msg=JSON.parse(raw);}catch{continue;}const requestId=String(msg.id??msg.requestId??'');const pending=this.pending.get(requestId);if(pending){window.clearTimeout(pending.timer);this.pending.delete(requestId);if(msg.error||msg.status==='error'||msg.success===false)pending.reject(new Error(msg.error?.message||msg.error||msg.message||'O programa rejeitou a solicitação.'));else pending.resolve(msg);}this.notify('softwareEvent',{software:id,data:msg});}};
    ws.onclose=()=>{this.update(id,{connected:false,connecting:false,error:'WebSocket encerrado pelo programa.'});this.rejectPending(id,new Error('Conexão encerrada pelo programa.'));};
    ws.onerror=()=>this.update(id,{error:'Erro de transporte WebSocket.'});
  }
  private rejectPending(id:BroadcastSoftwareId,error:Error){for(const [key,p] of this.pending){if(p.software!==id)continue;window.clearTimeout(p.timer);p.reject(error);this.pending.delete(key);}}
  private async rpc(id:BroadcastSoftwareId,payload:any,timeoutMs=5000):Promise<any>{
    if(!this.configs[id].connected&&!this.configs[id].connecting)throw new Error(`${this.configs[id].name} não está conectado.`);const ws=this.sockets.get(id);if(!ws||ws.readyState!==WebSocket.OPEN)throw new Error(`Canal WebSocket de ${id} não está aberto.`);
    const requestId=String(payload.id??payload.requestId??Date.now());payload.id=requestId;
    if(this.pending.has(requestId))throw new Error(`Já existe uma solicitação pendente com ID ${requestId} para ${this.configs[id].name}.`);
    const result=new Promise((resolve,reject)=>{
      const timer=window.setTimeout(()=>{this.pending.delete(requestId);reject(new Error(`Sem confirmação do ${this.configs[id].name} para a solicitação ${requestId}. A conexão pode estar ativa, mas o comando não foi confirmado.`));},timeoutMs);
      this.pending.set(requestId,{software:id,resolve,reject,timer});
    });
    try{ws.send(id==='streamlabs'?JSON.stringify([JSON.stringify(payload)]):JSON.stringify(payload));}
    catch(error){const pending=this.pending.get(requestId);if(pending){window.clearTimeout(pending.timer);this.pending.delete(requestId);pending.reject(error instanceof Error?error:new Error(String(error)));}}
    return result;
  }
  public async connectSoftware(id:BroadcastSoftwareId,host:string,port:number,tokenOrPassword?:string,_simulated=false):Promise<{success:boolean;message:string}>{
    const c=this.configs[id];this.disconnectSoftware(id);this.update(id,{host,port,passwordOrToken:tokenOrPassword,connecting:true,connected:false,isSimulated:false,error:undefined,lastPingMs:undefined});
    const started=performance.now();
    try{
      if(id==='vmix'){
        const response=await this.httpRequest(id,'/api/');const body=await response.text();
        if(!body.trim()||!body.toLowerCase().includes('<vmix'))throw new Error('Resposta não reconhecida da API XML do vMix.');
      }else if(id==='wirecast'){
        throw new Error('Integração Wirecast desativada: não foi possível confirmar uma API local pública e documentada para controlar cenas/shots nas versões atuais. O Hub não marcará uma conexão TCP/HTTP genérica como integração funcional.');
      }else if(id==='meld'){
        await this.connectMeld(host,port);
        if(typeof this.meldApi.version==='undefined' && !this.meldApi.session) throw new Error('API Meld respondeu sem expor o estado da sessão.');
      }else if(id==='prism'){
        const client=new OBSWebSocket();await client.connect(`ws://${host}:${port}`,tokenOrPassword||undefined,{rpcVersion:1});
        await client.call('GetVersion');this.prismClients.set(id,client);
      }else{
        const wsUrl=`${host.includes('://')?host:(window.location.protocol==='https:'?'wss://':'ws://')+host}:${port}${id==='streamlabs'?'/api/websocket':''}`;
        const ws=new WebSocket(wsUrl);await this.waitSocket(ws);this.sockets.set(id,ws);this.attachRpcSocket(id,ws);
        if(id==='streamlabs'){
          if(!tokenOrPassword)throw new Error('Streamlabs Desktop exige o token/API key configurado para autenticação.');
          await this.rpc(id,{jsonrpc:'2.0',method:'auth',params:{resource:'TcpServerService',args:[tokenOrPassword]},id:'auth'});
        }else if(id==='streamerbot'){
          const ack=await this.rpc(id,{request:'GetActions',id:'handshake'});
          if(!ack)throw new Error('Streamer.bot não confirmou GetActions.');
        }else{
          await this.rpc(id,{jsonrpc:'2.0',method:'system.ping',params:{},id:'handshake'});
        }
      }
      const ping=Math.round(performance.now()-started);this.update(id,{connected:true,connecting:false,isSimulated:false,lastPingMs:ping,error:undefined});
      return{success:true,message:`Conexão real validada com ${c.name} (${ping} ms).`};
    }catch(error){const message=error instanceof Error?error.message:String(error);this.disconnectSoftware(id);this.update(id,{connected:false,connecting:false,isSimulated:false,error:message});return{success:false,message};}
  }
  public disconnectSoftware(id:BroadcastSoftwareId){const ws=this.sockets.get(id);if(ws){ws.onclose=null;ws.close();this.sockets.delete(id);}const client=this.prismClients.get(id);if(client){void client.disconnect().catch(error=>reportHubError(error,id+' · desconexão','O cliente WebSocket não encerrou normalmente. Verifique o estado do programa remoto.'));this.prismClients.delete(id);}if(id==='meld'){this.meldApi=null;this.meldChannel=null;}this.update(id,{connected:false,connecting:false,isSimulated:false,lastPingMs:undefined});}
  private log(id:BroadcastSoftwareId,action:string,details:string){this.notify('actionExecuted',{software:id,action,details,timestamp:new Date().toLocaleTimeString()});}
  public async getVMixState(): Promise<{inputs:VMixInputItem[];preview:number;program:number;isStreaming:boolean;isRecording:boolean;overlays:Record<number,boolean>}> {
    this.assertConnected('vmix');
    const response=await this.httpRequest('vmix','/api/');
    const xml=new DOMParser().parseFromString(await response.text(),'application/xml');
    if(xml.querySelector('parsererror')) throw new Error('XML de estado do vMix inválido.');
    const preview=Number(xml.querySelector('preview')?.textContent||0);
    const program=Number(xml.querySelector('active')?.textContent||0);
    const inputs=Array.from(xml.querySelectorAll('inputs > input')).map((node,index)=>{
      const number=Number(node.getAttribute('number')||index+1);
      const type=(node.getAttribute('type')||'').toLowerCase();
      const title=node.getAttribute('title')||node.textContent?.trim()||`Input ${number}`;
      const kind:VMixInputItem['type']=type.includes('camera')?'camera':type.includes('audio')?'audio':type.includes('title')||type.includes('xaml')?'title':type.includes('desktop')?'desktop':'media';
      return {number,name:title,type:kind,isAudioMuted:(node.getAttribute('muted')||'').toLowerCase()==='true',isActiveProgram:number===program,isActivePreview:number===preview};
    });
    const overlays:Record<number,boolean>={};Array.from(xml.querySelectorAll('overlays > overlay')).forEach((node:any)=>{const n=Number(node.getAttribute('number'));if(Number.isFinite(n)&&n>0)overlays[n]=String(node.getAttribute('input')||node.textContent||'0')!=='0';});
    return {inputs,preview,program,isStreaming:(xml.querySelector('streaming')?.textContent||'').toLowerCase()==='true',isRecording:(xml.querySelector('recording')?.textContent||'').toLowerCase()==='true',overlays};
  }
  public async getStreamlabsScenes(): Promise<StreamlabsScene[]> {
    const response=await this.rpc('streamlabs',{jsonrpc:'2.0',method:'getScenes',params:{resource:'ScenesService'},id:'sl-scenes-'+Date.now()});
    const activeResponse=await this.rpc('streamlabs',{jsonrpc:'2.0',method:'activeScene',params:{resource:'ScenesService'},id:'sl-active-'+Date.now()});
    const activeId=String(activeResponse.result?.id||'');
    const scenes=Array.isArray(response.result)?response.result:[];
    return Promise.all(scenes.map(async(scene:any)=>{
      const resourceId=String(scene.resourceId||'');if(!resourceId)throw new Error('Streamlabs retornou uma cena sem resourceId; leitura de fontes cancelada.');
      const itemResponse=await this.rpc('streamlabs',{jsonrpc:'2.0',method:'getItems',params:{resource:resourceId,args:[]},id:'sl-items-'+scene.id+'-'+Date.now()});
      const items=Array.isArray(itemResponse.result)?itemResponse.result:[];
      return {id:String(scene.id),name:String(scene.name),active:String(scene.id)===activeId,resourceId,sources:items.map((item:any)=>{if(!item.resourceId||item.visible===undefined)throw new Error('Streamlabs retornou item de cena sem resourceId/visibilidade verificável.');return {id:String(item.sceneItemId??item.sourceId),resourceId:String(item.resourceId),name:String(item.name||item.sourceName||item.sourceId||'Fonte sem nome'),visible:Boolean(item.visible)};})};
    }));
  }
  public async getStreamlabsStreamingStatus(): Promise<boolean> {
    const response=await this.rpc('streamlabs',{jsonrpc:'2.0',method:'getModel',params:{resource:'StreamingService'},id:'sl-stream-'+Date.now()});
    const value=response.result?.streamingStatus;
    if(typeof value!=='string'||!['live','offline','starting','ending','reconnecting'].includes(value)) throw new Error('Streamlabs não retornou um estado de transmissão reconhecido.');
    return value==='live';
  }
  public async getPrismState(): Promise<{scenes:string[];activeScene:string;streaming:boolean}> {
    this.assertConnected('prism');const client=this.prismClients.get('prism');if(!client)throw new Error('Cliente PRISM indisponível.');
    const [sceneList,current,status]=await Promise.all([client.call('GetSceneList'),client.call('GetCurrentProgramScene'),client.call('GetStreamStatus')]);
    return {scenes:(sceneList.scenes||[]).map((s:any)=>String(s.sceneName)),activeScene:String(current.currentProgramSceneName||''),streaming:Boolean(status.outputActive)};
  }
  public async getStreamerBotActions(): Promise<StreamerBotAction[]> {
    const response=await this.rpc('streamerbot',{request:'GetActions',id:`sb-actions-${Date.now()}`});
    if(response.status!=='ok'||!Array.isArray(response.actions)) throw new Error('Streamer.bot retornou uma lista de ações inválida.');
    return response.actions.map((action:any)=>({id:String(action.id),name:String(action.name),group:String(action.group||''),enabled:Boolean(action.enabled)}));
  }
  public async sendVMixCommand(func:string,input?:number|string,value?:string|number):Promise<{success:boolean;message:string}>{
    this.assertConnected('vmix');const q=new URLSearchParams({Function:func});if(input!==undefined)q.set('Input',String(input));if(value!==undefined)q.set('Value',String(value));
    const response=await this.httpRequest('vmix',`/api/?${q.toString()}`);const body=await response.text();const xml=new DOMParser().parseFromString(body,'application/xml');if(xml.querySelector('parsererror')||xml.documentElement?.tagName.toLowerCase()!=='vmix')throw new Error('vMix não retornou um snapshot XML válido após '+func+'.');this.log('vmix',func,q.toString());return{success:true,message:`vMix aceitou ${func} e devolveu um estado XML válido; a camada de interface deve confirmar o estado final.`};
  }
  public async sendStreamlabsRPC(method:string,resource:string,args:any[]=[]):Promise<{success:boolean;message:string}>{
    const result=await this.rpc('streamlabs',{jsonrpc:'2.0',method,params:{resource,args},id:`sl-${Date.now()}`});this.log('streamlabs',`${resource}.${method}`,JSON.stringify(result));return{success:true,message:`Streamlabs confirmou ${resource}.${method}.`};
  }
  public async sendPrismCommand(requestType:string,requestData:Record<string,any>={}):Promise<{success:boolean;message:string}>{
    this.assertConnected('prism');const client=this.prismClients.get('prism');if(!client)throw new Error('Cliente OBS WebSocket do PRISM indisponível.');
    await client.call(requestType as any,requestData);this.log('prism',requestType,JSON.stringify(requestData));return{success:true,message:`PRISM confirmou ${requestType}.`};
  }
  public async sendWirecastCommand(_endpoint:string,_body?:any):Promise<{success:boolean;message:string}>{
    throw new Error('Comandos Wirecast indisponíveis: falta uma API local oficial/documentada compatível. Nenhum comando foi simulado ou enviado.');
  }
  public async sendMeldCommand(method:string,...args:any[]):Promise<{success:boolean;message:string}>{
    this.assertConnected('meld');if(!this.meldApi)throw new Error('Canal oficial QWebChannel do Meld não está pronto.');
    const fn=this.meldApi[method];if(typeof fn!=='function')throw new Error('Método '+method+' não existe na API publicada pelo Meld Studio.');
    if(fn.length<=args.length)throw new Error('A API QWebChannel deste método não declara callback de confirmação. Comando não enviado para evitar sucesso fictício.');
    const result=await new Promise((resolve,reject)=>{const timer=window.setTimeout(()=>reject(new Error('Meld Studio não confirmou o comando '+method+'.')),7000);fn(...args,(response:any)=>{window.clearTimeout(timer);if(response?.success===false||response?.error)reject(new Error(response.error||'Meld Studio rejeitou '+method+'.'));else resolve(response);});});
    this.log('meld',method,JSON.stringify(args));return{success:true,message:'Meld Studio confirmou o comando '+method+'.'};
  }
  public async sendStreamerBotAction(actionNameOrId:string,args:Record<string,any>={}):Promise<{success:boolean;message:string}>{
    const available=await this.getStreamerBotActions();if(!available.some(a=>a.id===actionNameOrId||a.name===actionNameOrId))throw new Error("Ação '"+actionNameOrId+"' não existe na lista atual do Streamer.bot.");const result=await this.rpc('streamerbot',{request:'DoAction',id:'sb-'+Date.now(),action:{name:actionNameOrId},args});if(result.status!=='ok')throw new Error(result.error||'Streamer.bot não confirmou a execução da ação.');this.log('streamerbot','DoAction: '+actionNameOrId,JSON.stringify(result));return{success:true,message:'Streamer.bot confirmou a ação "'+actionNameOrId+'".'};
  }
}
export const multiSoftwareService=new MultiSoftwareService();
