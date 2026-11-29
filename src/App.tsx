import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Header 
} from './components/Header';
import { 
  MasterControlTab 
} from './components/MasterControlTab';
import { 
  MediaAudioTab 
} from './components/MediaAudioTab';
import { 
  TickerOverlayTab 
} from './components/TickerOverlayTab';
import { 
  VDONinjaTab 
} from './components/VDONinjaTab';
import { 
  MultiRTMPTab 
} from './components/MultiRTMPTab';
import { 
  SceneSwitcherTab 
} from './components/SceneSwitcherTab';
import { 
  LoginsTab 
} from './components/LoginsTab';
import { 
  ManualTab 
} from './components/ManualTab';
import { 
  VideoQualityTab 
} from './components/VideoQualityTab';
import { 
  ScriptsAutomationsTab 
} from './components/ScriptsAutomationsTab';
import { 
  ScreenRecorderTab 
} from './components/ScreenRecorderTab';
import { 
  QuickShareModal 
} from './components/QuickShareModal';
import { 
  OBSConnectionModal 
} from './components/OBSConnectionModal';
import { 
  HotkeysModal,
  HotkeyMapping,
  DEFAULT_HOTKEYS
} from './components/HotkeysModal';
import {
  VoiceCommandsBar
} from './components/VoiceCommandsBar';
import {
  MultiSoftwareBroadcastTab
} from './components/MultiSoftwareBroadcastTab';
import { 
  OBSConnectionConfig, 
  StreamStats, 
  SceneItem, 
  OBSSceneSource,
  RTMPDestination, 
  CrossStreamCopyPayload,
  AutomationRule,
  StudioProfile,
  ConnectionMode,
  LiveQualityConfig,
  RecordQualityConfig
} from './types';
import { 
  Sliders, 
  Volume2, 
  Type, 
  Users, 
  Radio, 
  Workflow, 
  Key, 
  BookOpen,
  Sparkles,
  Layers,
  Smartphone,
  Film,
  Monitor,
  Keyboard,
  Scissors,
  Tv
} from 'lucide-react';
import { obsService } from './services/obsWebSocketService';
import { ProfileManager } from './services/profileManager';
import { OBSSceneSourcesTab } from './components/OBSSceneSourcesTab';
import { obsAdapter } from './services/communication/obsAdapter';
import { commandBus } from './services/communication/commandBus';
import { studioAdapterRegistry } from './services/communication/adapterRegistry';
import { smartDuckingController } from './services/audio/smartDuckingController';
import { eventAutomationService } from './services/automation/eventAutomationService';
import { sendPTZCommand } from './services/ptz/ptzClient';
import {reportHubError} from './services/errorReporting';
import OAuthConnectionCenter from './components/OAuthConnectionCenter';

export default function App() {
  const [lang, setLang] = useState<"pt" | "en">("pt");

  const t = {
    pt: {
      master: "Controle & Cenas",
      multisoftware: "Multi-Software Broadcast",
      screen_recorder: "Gravador de Tela & Cortes",
      quality: "Qualidade Vídeo & Gravação",
      scripts: "Scripts & Embelezamento",
      media: "Mídia & Áudio",
      ticker: "Letreiro Dinâmico",
      vdo: "VDO.Ninja Room",
      multirtmp: "Multi-RTMP & Aitum",
      switcher: "Automações & Regras",
      logins: "Logins & APIs",
      manual: "Manual Técnico"
    },
    en: {
      master: "Control & Scenes",
      multisoftware: "Multi-Software Broadcast",
      screen_recorder: "Screen Recorder & Clips",
      quality: "Video Quality & Recording",
      scripts: "Scripts & Beautification",
      media: "Media & Audio",
      ticker: "Dynamic Ticker",
      vdo: "VDO.Ninja Room",
      multirtmp: "Multi-RTMP & Aitum",
      switcher: "Automations & Rules",
      logins: "Logins & APIs",
      manual: "Technical Manual"
    }
  };

  const currentLabels = t[lang];
  // Navigation
  const [activeTab, setActiveTab] = useState<
    'master' | 'multisoftware' | 'quality' | 'screen_recorder' | 'scripts' | 'media' | 'ticker' | 'vdo' | 'multirtmp' | 'switcher' | 'sources' | 'logins' | 'manual'
  >('master');

  // Modals
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isHotkeysModalOpen, setIsHotkeysModalOpen] = useState(false);

  // Hotkeys state
  const [hotkeys, setHotkeys] = useState<HotkeyMapping>(() => {
    try {
      const saved = localStorage.getItem('central_hub_hotkeys');
      return saved ? JSON.parse(saved) : DEFAULT_HOTKEYS;
    } catch {
      return DEFAULT_HOTKEYS;
    }
  });

  // Profiles State
  const [profiles, setProfiles] = useState<StudioProfile[]>(() => ProfileManager.getProfiles());
  const [activeProfile, setActiveProfile] = useState<StudioProfile>(() => ProfileManager.getActiveProfile());

  // Status Message Feedback
  const [studioVisualEffects, setStudioVisualEffects] = useState<Record<string, unknown>>({ type: 'studio', confetti: false, snow: false, fireworks: false, disco: false, applause: false, dskEnabled: false, captionsEnabled: false });
  const [maskOriginalTransforms, setMaskOriginalTransforms] = useState<Record<string, Record<string, unknown>>>({});

  const [statusMessage, setStatusMessage] = useState<{ text: string; color: string }>({
    text: 'OBS desconectado — conecte ao serviço para habilitar comandos reais.',
    color: '#d97706',
  });

  // OBS Connection State
  const [obsConfig, setObsConfig] = useState<OBSConnectionConfig>({
    mode: activeProfile.mode,
    activeProfileId: activeProfile.id,
    host: activeProfile.host,
    port: activeProfile.port,
    password: activeProfile.password,
    connected: false,
    connecting: false,
    version: undefined,
    webSocketVersion: undefined,
  });

  // Telemetry & Broadcast Stats
  const [stats, setStats] = useState<StreamStats>({
    isStreaming: false,
    isRecording: false,
    streamingTime: 0,
    recordingTime: 0,
    cpuUsage: 0,
    fps: 0,
    bitrate: 0,
    droppedFrames: 0,
    totalFrames: 0,
    memoryUsageMb: 0,
  });

  // Scenes
  const [scenes, setScenes] = useState<SceneItem[]>([]);
  const [currentScene, setCurrentScene] = useState('');
  const [sceneSources,setSceneSources]=useState<OBSSceneSource[]>([]);
  const [sceneSourcesLoading,setSceneSourcesLoading]=useState(false);

  // PTZ Virtual Camera state
  const [ptzState, setPtzState] = useState({ panX: 0, panY: 0, zoom: 1.0 });
  const [isVirtualCamActive, setIsVirtualCamActive] = useState(false);

  // Audio Mixer State (Microfone inicia sempre desativado por padrão / Proteção Hot Mic)
  const [volume, setVolume] = useState(0);
  const [filtersEnabled, setFiltersEnabled] = useState(false);
  const [smartDucking, setSmartDucking] = useState(false);
  const [audioMeterLevel,setAudioMeterLevel]=useState(0);

  // Stream Key State (Status da Chave de Transmissão para o LED Stream Key ON/OFF)
  const [activeStreamKey, setActiveStreamKey] = useState('');
  const [streamKeyLabel, setStreamKeyLabel] = useState('Nenhuma conta autenticada');

  // Multi-RTMP Destinations
  const [destinations, setDestinations] = useState<RTMPDestination[]>([]);

  // Aitum Vertical state
  const [aitumStreaming, setAitumStreaming] = useState(false);
  const [obsPluginStatus, setObsPluginStatus] = useState<{multiRtmp:'unknown'|'installed'|'missing'|'unavailable';aitum:'unknown'|'installed'|'missing'|'unavailable'}>({multiRtmp:'unknown',aitum:'unknown'});

  // Automation Rules
  const [rules, setRules] = useState<AutomationRule[]>([
    {
      id: 'rule-1',
      condition: 'stream_start',
      targetScene: 'Cena_Principal',
      delayMs: 1000,
      enabled: true,
      description: 'Ao Iniciar Transmissão -> Cortar para Cena_Principal',
    },
    {
      id: 'rule-2',
      condition: 'media_ended',
      targetScene: 'Apresentacao',
      delayMs: 500,
      enabled: true,
      description: 'Fim da Mídia da Intro -> Cortar para Apresentação',
    },
    {
      id: 'rule-3',
      condition: 'stream_stop',
      targetScene: 'Encerramento',
      delayMs: 0,
      enabled: true,
      description: 'Ao Encerrar Transmissão -> Cena de Encerramento',
    },
  ]);
  const [isMonitoring, setIsMonitoring] = useState(true);

  // Connection handlers
  const handleConnectProfile = useCallback(async (profile: StudioProfile) => {
    const previousProfile=activeProfile;
    setObsConfig((prev) => ({
      ...prev,
      mode: profile.mode,
      activeProfileId: profile.id,
      host: profile.host,
      port: profile.port,
      password: profile.password,
      connecting: profile.mode === 'direct',
    }));

    if (profile.mode === 'direct') {
      setStatusMessage({ text: `Conectando ao OBS em ${profile.host}:${profile.port}...`, color: '#eab308' });
      try {
        const res = await obsService.connect(profile.host, profile.port, profile.password);
        const [multiRtmpDiscovery,aitumDiscovery]=await Promise.all([
          obsService.discoverVendorPlugin('sorayuki.multi_rtmp'),
          obsService.discoverVendorPlugin('aitum-vertical-canvas'),
        ]);
        setObsPluginStatus({multiRtmp:multiRtmpDiscovery.status,aitum:aitumDiscovery.status});
        if(multiRtmpDiscovery.status==='unavailable')setStatusMessage({text:'OBS conectado; descoberta Multi-RTMP inconclusiva: '+multiRtmpDiscovery.detail,color:'#d97706'});
        if(aitumDiscovery.status==='unavailable')setStatusMessage({text:'OBS conectado; descoberta Aitum inconclusiva: '+aitumDiscovery.detail,color:'#d97706'});
        if(aitumDiscovery.status==='installed'){
          try{
            const aitumState=await obsService.verifyAitumVerticalCanvas(1080,1920);
            setAitumStreaming(aitumState.streaming);
          }catch(aitumStateError){
            setObsPluginStatus(prev=>({...prev,aitum:'unavailable'}));
            setStatusMessage({text:'Aitum detectado, mas a API/canvas não pôde ser validado: '+(aitumStateError instanceof Error?aitumStateError.message:String(aitumStateError)),color:'#d97706'});
          }
        }
        try { const scene=await obsService.getCurrentScene();setSceneSources(await obsService.getSceneItems(scene)); } catch(sourceError){reportHubError(sourceError,'OBS · fontes iniciais','OBS conectou, mas não foi possível carregar as fontes da cena inicial. Atualize a lista de fontes.');}
        if(multiRtmpDiscovery.status==='installed'){
          try {
            const outputs=await obsService.getMultiRtmpOutputStatuses();
            setDestinations(outputs.map(item=>({id:item.id,name:item.name,server:item.server||'',key:'',enabled:item.enabled,status:item.streaming?'streaming':'idle'})));
          } catch(pluginError) {
            setObsPluginStatus(prev=>({...prev,multiRtmp:'unavailable'}));
            setStatusMessage({text:'Plugin Multi-RTMP detectado, mas o inventário não pôde ser lido: '+(pluginError instanceof Error?pluginError.message:String(pluginError)),color:'#d97706'});
          }
        }
        try { const [micDb,micMute]=await Promise.all([obsService.getInputVolume('Mic/Aux'),obsService.getInputMute('Mic/Aux')]);setVolume(micMute?0:Math.max(0,Math.min(100,((micDb+60)/60)*100))); } catch(error){reportHubError(error,'OBS · mixer inicial','OBS conectou, mas o estado inicial do microfone não pôde ser lido. O painel manterá o valor anterior até nova consulta.');}
        try { const filters=await obsService.getSourceFilters('Mic/Aux');if(filters.length)setFiltersEnabled(filters.every(filter=>filter.filterEnabled)); } catch(error){reportHubError(error,'OBS · filtros iniciais','OBS conectou, mas os filtros do microfone não puderam ser consultados. Atualize os filtros antes de alterá-los.');}
        setActiveProfile(profile);
        setObsConfig((prev) => ({
          ...prev,
          connected: true,
          connecting: false,
          version: res.version,
          webSocketVersion: res.wsVersion,
          error: undefined,
        }));
        setStatusMessage({ text: `✅ Conectado via obs-websocket-js (${profile.host}:${profile.port})`, color: '#16a34a' });
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setActiveProfile(previousProfile);
        setObsConfig((prev) => ({
          ...prev,
          mode: previousProfile.mode,
          activeProfileId: previousProfile.id,
          host: previousProfile.host,
          port: previousProfile.port,
          password: previousProfile.password,
          connected: false,
          connecting: false,
          error: errorMsg,
        }));
        setStatusMessage({ text: `❌ Falha ao conectar no OBS: ${errorMsg}`, color: '#dc2626' });
      }
    } else {
      // Demo profile does not represent a real OBS connection and cannot execute commands.
      try{await obsService.disconnect();}catch(error){reportHubError(error,'OBS · desconexão para modo demonstração','O OBS não encerrou a sessão de forma limpa; o Hub bloqueará os comandos reais no modo demonstração.');}
      setActiveProfile(profile);
      setObsConfig((prev) => ({ ...prev, mode:profile.mode,activeProfileId:profile.id,host:profile.host,port:profile.port,password:profile.password,connected: false, connecting: false, error: 'Perfil de demonstração: sem conexão com OBS.' }));
      setStatusMessage({ text: `Perfil de demonstração selecionado (${profile.name}); comandos reais permanecem desabilitados.`, color: '#d97706' });
    }
  }, [activeProfile]);

  // Hook up OBS service events on mount
  useEffect(() => {
    obsService.onConnectionStateChange = (connected, error) => {
      if(!connected){setSmartDucking(false);void smartDuckingController.stop().catch(restoreError=>reportHubError(restoreError,'Smart Ducking · restauração pendente','O ganho original não pôde ser restaurado porque o OBS está desconectado. A restauração será tentada na próxima conexão.'));}
      else {void smartDuckingController.stop().catch(restoreError=>setStatusMessage({text:'OBS conectado, mas não foi possível restaurar o ganho anterior do Smart Ducking: '+(restoreError instanceof Error?restoreError.message:String(restoreError)),color:'#dc2626'}));}
      setObsConfig((prev) => ({
        ...prev,
        connected,
        connecting: false,
        error,
      }));
      if (connected) {
        setStatusMessage({ text: '✅ Conexão OBS WebSocket ativa', color: '#16a34a' });
      } else if (error) {
        setStatusMessage({ text: `❌ OBS Desconectado: ${error}`, color: '#dc2626' });
      }
    };

    obsService.onSceneChange = (sceneName) => {
      setCurrentScene(sceneName);
      void obsService.getSceneItems(sceneName).then(setSceneSources).catch(error=>reportHubError(error,'OBS · atualização de fontes','A cena mudou, mas não foi possível atualizar suas fontes. Os dados anteriores foram mantidos.'));
      setScenes((prev) =>
        prev.map((s) => ({ ...s, active: s.name === sceneName }))
      );
    };

    obsService.onSceneListChange = (newScenes) => {
      setScenes(newScenes);
    };

    obsService.onStreamStateChange = (isStreaming) => {
      setStats((prev) => ({ ...prev, isStreaming }));
    };

    obsService.onRecordStateChange = (isRecording) => {
      setStats((prev) => ({ ...prev, isRecording }));
    };

    obsService.onStatsUpdate = (updatedStats) => {
      setStats((prev) => ({ ...prev, ...updatedStats }));
    };
    obsService.onInputVolumeMeters=(levels)=>{const mic=levels.find(item=>item.inputName==='Mic/Aux');if(mic)setAudioMeterLevel(Math.max(0,Math.min(100,(mic.peakDb+60)/60*100)));};

    // Auto-connect if initial active profile has autoConnect
    if (activeProfile.autoConnect && activeProfile.mode === 'direct') {
      void handleConnectProfile(activeProfile).catch(error=>reportHubError(error,'OBS · conexão automática','A conexão automática não pôde ser concluída. Abra as configurações e tente conectar manualmente.'));
    }

    return () => {
      void obsService.disconnect().catch(error=>reportHubError(error,'OBS · encerramento da aplicação','A conexão OBS não foi encerrada normalmente ao desmontar a interface.'));
    };
  }, [activeProfile, handleConnectProfile]);

  // Telemetry is sourced exclusively from OBS WebSocket events and GetStats.
  useEffect(()=>{eventAutomationService.setRules(rules);if(obsConfig.connected&&obsConfig.mode==='direct'&&isMonitoring)eventAutomationService.start();else eventAutomationService.stop();return()=>eventAutomationService.stop();},[rules,obsConfig.connected,obsConfig.mode,isMonitoring]);

  // Actions
  const handleRefreshSceneSources=async()=>{
    try{if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('OBS desconectado.');setSceneSourcesLoading(true);const scene=await obsService.getCurrentScene();const items=await obsService.getSceneItems(scene);setCurrentScene(scene);setSceneSources(items);}
    catch(error){setStatusMessage({text:'Falha ao consultar fontes OBS: '+(error instanceof Error?error.message:String(error)),color:'#dc2626'});}
    finally{setSceneSourcesLoading(false);}
  };
  const handleToggleSceneSource=async(source:OBSSceneSource)=>{
    try{if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('OBS desconectado.');const actualScene=await obsService.getCurrentScene();if(actualScene!==currentScene)throw new Error('A cena ativa mudou; atualize a lista de fontes antes de controlar este item.');const next=!source.sceneItemEnabled;const command=await commandBus.execute({adapter:studioAdapterRegistry.require('obs'),operation:'source-visibility:'+currentScene+':'+source.sceneItemId,execute:()=>obsAdapter.setSceneItemVisibility(currentScene,source.sceneItemId,next),verify:async()=>{const items=await obsService.getSceneItems(currentScene);const item=items.find(entry=>entry.sceneItemId===source.sceneItemId);if(!item||item.sceneItemEnabled!==next)throw new Error('Visibilidade não confirmada.');return items;}});setSceneSources(command.data);setStatusMessage({text:'OBS confirmou fonte '+source.sourceName+' '+(next?'visível':'oculta')+'.',color:'#16a34a'});}
    catch(error){setStatusMessage({text:'Falha ao alterar fonte OBS: '+(error instanceof Error?error.message:String(error)),color:'#dc2626'});}
  };

  const handleToggleStream = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('Conecte ao OBS em modo Direct. Demonstração não executa transmissões reais.');
      if (stats.isStreaming) { await obsService.stopStream(); setStatusMessage({ text: 'Solicitação de parada confirmada pelo OBS.', color: '#d97706' }); }
      else { await obsService.startStream(); setStatusMessage({ text: 'Solicitação de início confirmada pelo OBS; aguardando evento de estado.', color: '#16a34a' }); }
    } catch (err) { setStatusMessage({ text: `Falha ao controlar transmissão: ${err instanceof Error ? err.message : String(err)}`, color: '#dc2626' }); }
  };

  const handleToggleRecord = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('Conecte ao OBS em modo Direct. Demonstração não executa gravações reais.');
      if (stats.isRecording) { await obsService.stopRecord(); setStatusMessage({ text: 'Solicitação de parada da gravação confirmada pelo OBS.', color: '#d97706' }); }
      else { await obsService.startRecord(); setStatusMessage({ text: 'Solicitação de gravação confirmada pelo OBS; aguardando evento de estado.', color: '#16a34a' }); }
    } catch (err) { setStatusMessage({ text: `Falha ao controlar gravação: ${err instanceof Error ? err.message : String(err)}`, color: '#dc2626' }); }
  };

  // Global Hotkeys Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // Ignora se estiver digitando em campos de formulário
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      let keyStr = e.key.toUpperCase();
      if (e.key === ' ') keyStr = 'SPACE';

      const modifiers: string[] = [];
      if (e.ctrlKey) modifiers.push('Ctrl');
      if (e.shiftKey) modifiers.push('Shift');
      if (e.altKey) modifiers.push('Alt');

      const fullKey = modifiers.length > 0 ? `${modifiers.join('+')}+${keyStr}` : keyStr;

      const matches = (targetHotkey: string) => {
        return (
          targetHotkey.toUpperCase() === keyStr ||
          targetHotkey.toUpperCase() === fullKey.toUpperCase()
        );
      };

      if (matches(hotkeys.toggleStream)) {
        e.preventDefault();
        handleToggleStream();
      } else if (matches(hotkeys.toggleRecord)) {
        e.preventDefault();
        handleToggleRecord();
      } else if (matches(hotkeys.toggleVirtualCam)) {
        e.preventDefault();
        handleToggleVirtualCam();
      } else if (matches(hotkeys.toggleMute)) {
        e.preventDefault();
        setVolume((prev) => {
          const next = prev > 0 ? 0 : 85;
          setStatusMessage({
            text: next === 0 ? '🔇 Microfone silenciado (Atalho de Teclado)' : '🎙️ Microfone ativado (Atalho de Teclado)',
            color: next === 0 ? '#dc2626' : '#16a34a',
          });
          return next;
        });
      } else if (matches(hotkeys.saveReplay)) {
        e.preventDefault();
        handleSaveReplay();
      } else if (matches(hotkeys.openScreenRecorder)) {
        e.preventDefault();
        setActiveTab('screen_recorder');
        setStatusMessage({ text: '📹 Gravador de Tela Aberto (Atalho de Teclado)', color: '#2563eb' });
      } else if (matches(hotkeys.scene1)) {
        e.preventDefault();
        if (scenes[0]) handleSelectScene(scenes[0].name);
      } else if (matches(hotkeys.scene2)) {
        e.preventDefault();
        if (scenes[1]) handleSelectScene(scenes[1].name);
      } else if (matches(hotkeys.scene3)) {
        e.preventDefault();
        if (scenes[2]) handleSelectScene(scenes[2].name);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, [hotkeys, stats.isStreaming, stats.isRecording, isVirtualCamActive, scenes]);

  const handleSelectScene = async (sceneName: string): Promise<boolean> => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      const command=await commandBus.execute({adapter:studioAdapterRegistry.require('obs'),operation:'switch-scene:'+sceneName,execute:()=>obsAdapter.switchScene(sceneName),verify:async()=>{const current=await obsService.getCurrentScene();if(current!==sceneName)throw new Error('Cena atual: '+current);return current;}});
      const confirmedScene = command.data;
      setCurrentScene(confirmedScene);
      setScenes((prev) => prev.map((s) => ({ ...s, active: s.name === confirmedScene })));
      setStatusMessage({ text: 'OBS confirmou a troca para a cena: '+confirmedScene, color: '#16a34a' });
      return true;
    } catch (err) { setStatusMessage({ text: 'Falha ao trocar cena: '+(err instanceof Error ? err.message : String(err)), color: '#dc2626' }); return false; }
  };

  const handleCreateDefaultScenes = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('Conecte ao OBS em Produção Real antes de criar a coleção.');
      await obsService.createSceneCollection('Hub - Transmissão');
      const current = await obsService.getCurrentSceneCollectionName();
      if (current !== 'Hub - Transmissão') throw new Error('OBS não confirmou a coleção ativa solicitada.');
      setStatusMessage({ text: 'Coleção Hub - Transmissão criada e confirmada pelo OBS.', color: '#16a34a' });
    } catch(err) { setStatusMessage({ text: 'Falha ao criar coleção: '+(err instanceof Error?err.message:String(err)), color: '#dc2626' }); }
  };

  const handleInjectSources = async (vdoUrl: string, mediaPath: string) => {
    try {
      if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('Conecte ao OBS em Produção Real.');
      if(!vdoUrl.trim()&&!mediaPath.trim())throw new Error('Informe uma URL VDO.Ninja ou um caminho de arquivo local.');
      const scene=await obsService.getCurrentScene();const operations:Array<{name:string;run:()=>Promise<unknown>}>=[];
      if(vdoUrl.trim())operations.push({name:'VDO.Ninja Browser Source',run:()=>obsAdapter.addBrowserSource(scene,'VDO.Ninja - Convidados',vdoUrl,1920,1080)});
      if(mediaPath.trim())operations.push({name:'Fonte de mídia local',run:()=>obsAdapter.addMediaSource(scene,'Hub - Mídia',mediaPath)});
      const results:Array<{status:'fulfilled';value:{name:string;result:unknown}}|{status:'rejected';name:string;reason:unknown}>=[];
      for(const operation of operations){try{results.push({status:'fulfilled',value:{name:operation.name,result:await operation.run()}});}catch(reason){results.push({status:'rejected',name:operation.name,reason});}}
      const added=results.filter(item=>item.status==='fulfilled').map(item=>item.value.name);
      const failed=results.filter((item):item is {status:'rejected';name:string;reason:unknown}=>item.status==='rejected');
      if(added.length){const refreshed=await obsService.getSceneItems(scene);setSceneSources(refreshed);}
      if(failed.length)throw new Error((added.length?added.join(' e ')+' confirmada(s); ':'')+failed.map(item=>item.name+': '+String(item.reason instanceof Error?item.reason.message:item.reason)).join('; '));
      setStatusMessage({text:added.join(' e ')+' adicionada(s)/atualizada(s) na cena '+scene+' e confirmada(s) pelo OBS.',color:'#16a34a'});
    }
    catch(err){setStatusMessage({text:'Falha ao adicionar fonte no OBS: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'});}
  };

  const handleTriggerMacro = async (macroName: string) => {
    if (macroName === 'Focar_Camera') { await handlePTZControl('focus_auto'); return; }
    if (macroName === 'Modo_Gameplay') {
      const changed = await handleSelectScene('Gameplay');
      if (!changed) return;
      setStatusMessage({ text: 'Cena Gameplay confirmada pelo OBS. Controle PTZ não foi executado porque não há adaptador PTZ real conectado.', color: '#d97706' });
    }
  };

  const handleSaveReplay = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      await obsService.saveReplayBuffer();
      setStatusMessage({ text: 'OBS confirmou o comando de salvar Replay Buffer.', color: '#16a34a' });
    } catch (err) { setStatusMessage({ text: `Não foi possível salvar o Replay Buffer: ${err instanceof Error ? err.message : String(err)}`, color: '#dc2626' }); }
  };

  const handlePTZControl = async (action: 'up' | 'down' | 'left' | 'right' | 'zoom_in' | 'zoom_out' | 'reset' | 'focus_auto') => {
    try { if(obsConfig.mode!=='direct')throw new Error('PTZ bloqueado em Simulação.');await sendPTZCommand(action);if(action!=='reset'&&action!=='focus_auto'){await new Promise(resolve=>window.setTimeout(resolve,250));await sendPTZCommand(action.startsWith('zoom_')?'zoom_stop':'stop');}setStatusMessage({text:action==='focus_auto'?'Autofoco confirmado pela câmera PTZ.':action==='reset'?'Posição Home confirmada pela câmera PTZ.':'Câmera PTZ confirmou o movimento '+action+' e a parada.',color:'#16a34a'}); }
    catch(err){if(action!=='reset'&&action!=='focus_auto'){try{await sendPTZCommand(action.startsWith('zoom_')?'zoom_stop':'stop');}catch(stopError){reportHubError(stopError,'PTZ · parada de emergência','O comando principal falhou e a parada de emergência também não foi confirmada. Interrompa o controle e verifique a câmera.');}}setStatusMessage({text:'Falha PTZ: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'});}
  };

  const handleApplyVisualEffect = async (patch: Record<string, unknown>): Promise<void> => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      const sourceFilter = patch.sourceFilter as { sourceName: string; filterName: string; filterKind: string; settings: Record<string, unknown>; enabled?: boolean } | undefined;
      const sceneTransform = patch.sceneItemTransform as { sourceName: string; positionXPercent: number; positionYPercent: number; scaleFactor: number; restore?: boolean } | undefined;
      let transformRollback: { sceneName: string; sceneItemId: number; transform: Record<string, unknown> } | undefined;
      let transformOperation: { key: string; original: Record<string, unknown>; restore: boolean; hadOriginal: boolean } | undefined;
      if (sceneTransform) {
        const sceneName = await obsService.getCurrentScene();
        const item = (await obsService.getSceneItems(sceneName)).find(entry => entry.sourceName === sceneTransform.sourceName);
        if (!item) throw new Error('A fonte ' + sceneTransform.sourceName + ' não está na cena ativa.');
        const currentRaw = await obsService.getSceneItemTransform(sceneName, item.sceneItemId);
        const transformKeys = ['positionX','positionY','rotation','scaleX','scaleY','alignment','boundsType','boundsAlignment','boundsWidth','boundsHeight','cropLeft','cropRight','cropTop','cropBottom'];
        const current = Object.fromEntries(transformKeys.filter(key => key in currentRaw).map(key => [key, currentRaw[key]]));
        transformRollback = { sceneName, sceneItemId: item.sceneItemId, transform: current };
        const key = sceneName + '::' + sceneTransform.sourceName;
        const hadOriginal = Boolean(maskOriginalTransforms[key]);
        const original = maskOriginalTransforms[key] || current;
        let target = original;
        if (!sceneTransform.restore) {
          const video = await obsService.getVideoSettings();
          target = { ...original, positionX: video.baseWidth * sceneTransform.positionXPercent / 100, positionY: video.baseHeight * sceneTransform.positionYPercent / 100, scaleX: Number(original.scaleX || 1) * sceneTransform.scaleFactor, scaleY: Number(original.scaleY || 1) * sceneTransform.scaleFactor };
        }
        try { await obsService.setSceneItemTransform(sceneName, item.sceneItemId, target); }
        catch (transformError) { try { await obsService.setSceneItemTransform(sceneName, item.sceneItemId, current); } catch {} throw transformError; }
        transformOperation = { key, original, restore: Boolean(sceneTransform.restore), hadOriginal };
      }
      const backgroundSource = patch.backgroundSource as { enabled: boolean; theme: string; foregroundSourceName?: string } | undefined;
      if (sourceFilter) {
        try { await obsService.upsertSourceFilter(sourceFilter.sourceName, sourceFilter.filterName, sourceFilter.filterKind, sourceFilter.settings, sourceFilter.enabled !== false); }
        catch (filterError) { if (transformRollback) await obsService.setSceneItemTransform(transformRollback.sceneName, transformRollback.sceneItemId, transformRollback.transform); throw filterError; }
      }
      if (backgroundSource) {
        const scenes = await obsService.fetchScenes();
        if (backgroundSource.enabled) {
          const url = new URL('/obs-background.html', window.location.origin);
          url.searchParams.set('theme', backgroundSource.theme);
          for (const scene of scenes) {
            await obsAdapter.addBrowserSource(scene.name, 'Hub - Virtual Background', url.toString(), 1920, 1080);
            const items = await obsService.getSceneItems(scene.name);
            const item = items.find(entry => entry.sourceName === 'Hub - Virtual Background');
            if (!item) throw new Error('OBS não confirmou o fundo virtual na cena ' + scene.name + '.');
            if (!item.sceneItemEnabled) await obsService.setSceneItemEnabled(scene.name, item.sceneItemId, true);
            if (backgroundSource.foregroundSourceName) await obsService.sendSourceBehindSource(scene.name, 'Hub - Virtual Background', backgroundSource.foregroundSourceName);
            else await obsService.sendSourceToBottom(scene.name, 'Hub - Virtual Background');
          }
          const actual = await obsService.getInputSettings('Hub - Virtual Background');
          if (actual.inputKind !== 'browser_source' || actual.inputSettings?.url !== url.toString()) throw new Error('OBS não confirmou a URL do fundo virtual.');
        } else {
          for (const scene of scenes) {
            const item = (await obsService.getSceneItems(scene.name)).find(entry => entry.sourceName === 'Hub - Virtual Background');
            if (item?.sceneItemEnabled) await obsService.setSceneItemEnabled(scene.name, item.sceneItemId, false);
          }
        }
      }
      const inputOverlay = patch.inputOverlay as { enabled: boolean; device: 'keyboard_mouse' | 'gamepad'; port: number } | undefined;
      if (inputOverlay) {
        const scenes = await obsService.fetchScenes();
        if (inputOverlay.enabled) {
          const url = new URL('/obs-input-overlay.html', window.location.origin);
          url.searchParams.set('device', inputOverlay.device);
          url.searchParams.set('port', String(Math.max(1, Math.min(65535, Math.round(inputOverlay.port || 16899)))));
          const width = inputOverlay.device === 'gamepad' ? 560 : 820;
          const height = inputOverlay.device === 'gamepad' ? 560 : 300;
          for (const scene of scenes) {
            await obsAdapter.addBrowserSource(scene.name, 'Hub - Input Overlay', url.toString(), width, height);
            const item = (await obsService.getSceneItems(scene.name)).find(entry => entry.sourceName === 'Hub - Input Overlay');
            if (!item) throw new Error('OBS não confirmou o Input Overlay na cena ' + scene.name + '.');
            if (!item.sceneItemEnabled) await obsService.setSceneItemEnabled(scene.name, item.sceneItemId, true);
            await obsService.sendSourceToTop(scene.name, 'Hub - Input Overlay');
          }
          const actual = await obsService.getInputSettings('Hub - Input Overlay');
          if (actual.inputKind !== 'browser_source' || actual.inputSettings?.url !== url.toString()) throw new Error('OBS não confirmou a URL do Input Overlay.');
        } else {
          for (const scene of scenes) { const item = (await obsService.getSceneItems(scene.name)).find(entry => entry.sourceName === 'Hub - Input Overlay'); if (item?.sceneItemEnabled) await obsService.setSceneItemEnabled(scene.name, item.sceneItemId, false); }
        }
      }
      if (sourceFilter || backgroundSource || inputOverlay) {
        if (transformOperation) setMaskOriginalTransforms(previous => { const next = { ...previous }; if (transformOperation!.restore) delete next[transformOperation!.key]; else if (!transformOperation!.hadOriginal) next[transformOperation!.key] = transformOperation!.original; return next; });
        const message = inputOverlay ? (inputOverlay.enabled ? 'Fonte Input Overlay instalada e confirmada em todas as cenas; aguardando conexão do servidor WebSocket do plugin Input Overlay.' : 'Input Overlay ocultado e confirmado em todas as cenas.') : sourceFilter && backgroundSource ? 'Filtro de vídeo e composição de fundo confirmados no OBS.' : sourceFilter ? 'Filtro OBS aplicado e verificado em ' + sourceFilter.sourceName + '.' : 'Composição de fundo virtual aplicada e verificada em todas as cenas.';
        setStatusMessage({ text: message, color: '#16a34a' });
        return;
      }
      if (sceneTransform) {
        if (transformOperation) setMaskOriginalTransforms(previous => { const next = { ...previous }; if (transformOperation!.restore) delete next[transformOperation!.key]; else if (!transformOperation!.hadOriginal) next[transformOperation!.key] = transformOperation!.original; return next; });
        setStatusMessage({ text: 'Posição e escala da fonte aplicadas e verificadas no OBS.', color: '#16a34a' });
        return;
      }
      const unsupported = String(patch.requires || '');
      if (unsupported) throw new Error('Este efeito requer integração específica ainda não disponível: ' + unsupported + '. Nenhuma simulação foi aplicada.');
      const next = { ...studioVisualEffects, ...patch, type: 'combined' };
      const scenes = await obsService.fetchScenes();
      if (!scenes.length) throw new Error('OBS não retornou cenas para instalar o compositor visual.');
      const url = new URL('/obs-effects.html', window.location.origin);
      url.searchParams.set('payload', JSON.stringify(next));
      for (const scene of scenes) { await obsAdapter.addBrowserSource(scene.name, 'Hub - Efeitos Visuais', url.toString(), 1920, 1080); await obsService.sendSourceToTop(scene.name, 'Hub - Efeitos Visuais'); }
      const actual = await obsService.getInputSettings('Hub - Efeitos Visuais');
      if (actual.inputKind !== 'browser_source' || actual.inputSettings?.url !== url.toString()) throw new Error('OBS não confirmou a configuração do compositor visual.');
      for (const scene of scenes) { const items = await obsService.getSceneItems(scene.name); if (!items.some(item => item.sourceName === 'Hub - Efeitos Visuais' && item.sceneItemEnabled)) throw new Error('OBS não confirmou o compositor visível na cena ' + scene.name + '.'); }
      setStudioVisualEffects(next);
      setStatusMessage({ text: 'Efeito visual aplicado e confirmado nas ' + scenes.length + ' cenas do OBS.', color: '#16a34a' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatusMessage({ text: 'Efeito não aplicado à transmissão: ' + message, color: '#dc2626' });
      throw err;
    }
  };

  const handleUpdateTicker = async (text: string, isBlinking: boolean, color: string, speed: string, badge?: string, textEffect?: string, boxEffect?: string) => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      const scenes = await obsService.fetchScenes();
      if (!scenes.length) throw new Error('OBS não retornou cenas para aplicar o letreiro.');
      const payload = { ...studioVisualEffects, type: 'combined', tickerEnabled: Boolean(text || badge), tickerText: text, tickerBadge: badge || '', tickerColor: color, tickerSpeed: speed, tickerBlinking: isBlinking, tickerTextEffect: textEffect || 'none', tickerBoxEffect: boxEffect || 'minimal_dark' };
      const url = new URL('/obs-effects.html', window.location.origin);
      url.searchParams.set('payload', JSON.stringify(payload));
      for (const scene of scenes) { await obsAdapter.addBrowserSource(scene.name, 'Hub - Efeitos Visuais', url.toString(), 1920, 1080); await obsService.sendSourceToTop(scene.name, 'Hub - Efeitos Visuais'); }
      const actual = await obsService.getInputSettings('Hub - Efeitos Visuais');
      if (actual.inputKind !== 'browser_source' || actual.inputSettings?.url !== url.toString()) throw new Error('OBS não confirmou a URL do compositor de efeitos.');
      for (const scene of scenes) { const items = await obsService.getSceneItems(scene.name); if (!items.some(item => item.sourceName === 'Hub - Efeitos Visuais' && item.sceneItemEnabled)) throw new Error('Letreiro não confirmado na cena ' + scene.name + '.'); }
      setStudioVisualEffects(payload);
      setStatusMessage({ text: text ? 'Letreiro renderizado e confirmado em todas as cenas do OBS.' : 'Letreiro removido e confirmado em todas as cenas do OBS.', color: '#16a34a' });
    } catch (err) { setStatusMessage({ text: 'Falha ao aplicar efeito visual no OBS: '+(err instanceof Error ? err.message : String(err)), color: '#dc2626' }); throw err; }
  };

  const handleApplyCustomProfile = async (platform: string, server: string, key: string) => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      if (!server.trim() || !key.trim()) throw new Error('Servidor RTMP e chave real são obrigatórios.');
      await obsService.setStreamServiceSettings('rtmp_custom', server, key);
      const actual = await obsService.getStreamServiceSettings();
      if (actual.streamServiceType !== 'rtmp_custom' || actual.streamServiceSettings.server !== server || actual.streamServiceSettings.key !== key) throw new Error('OBS não confirmou servidor e chave do perfil solicitado.');
      setStatusMessage({ text: `Perfil ${platform.toUpperCase()} aplicado e verificado pelo OBS.`, color: '#16a34a' });
    } catch (err) { setStatusMessage({ text: `Falha ao aplicar perfil: ${err instanceof Error ? err.message : String(err)}`, color: '#dc2626' }); }
  };

  const handleAddDestination = async (dest: Omit<RTMPDestination, 'id'>) => {
    try {
      if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('Conecte ao OBS em Produção Real.');
      await obsService.verifyMultiRtmpPlugin();
      const created=await obsService.addMultiRtmpTarget(dest.name,dest.server,dest.key,'RTMP');
      const outputs=await obsService.getMultiRtmpOutputStatuses();
      setDestinations(outputs.map(item=>({id:item.id,name:item.name,server:'',key:'',enabled:item.enabled,status:item.streaming?'streaming':'idle'})));
      setStatusMessage({text:'Destino '+created.name+' criado e configuração de servidor/chave confirmada pelo plugin Multi-RTMP.',color:'#16a34a'});
    } catch(err){setStatusMessage({text:'Falha ao adicionar destino Multi-RTMP: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'});throw err;}
  };

  const handleDeleteDestination = async (id: string) => {
    try {
      if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('Conecte ao OBS em Produção Real.');
      await obsService.deleteMultiRtmpTarget(id);
      const outputs=await obsService.getMultiRtmpOutputStatuses();
      setDestinations(outputs.map(item=>({id:item.id,name:item.name,server:'',key:'',enabled:item.enabled,status:item.streaming?'streaming':'idle'})));
      setStatusMessage({text:'Destino removido e ausência confirmada pelo plugin.',color:'#16a34a'});
    } catch(err){setStatusMessage({text:'Falha ao remover destino: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'});}
  };

  const runVendorAction = async (vendor: string, request: string, successText: string) => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      await obsService.callVendor(vendor, request);
      setStatusMessage({ text: successText, color: '#16a34a' }); return true;
    } catch (err) { setStatusMessage({ text: `Falha ${vendor}: ${err instanceof Error ? err.message : String(err)}`, color: '#dc2626' }); return false; }
  };
  const handleStartAllRTMP = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado.');
      await obsService.verifyMultiRtmpPlugin();
      const before=await obsService.getMultiRtmpOutputStatuses();
      if(!before.length)throw new Error('O plugin não possui destinos configurados.');
      const startAck=await obsService.callVendor('sorayuki.multi_rtmp','start_all');
      if(startAck.status!=='start_all_requested')throw new Error('Plugin não confirmou a solicitação start_all.');
      const enabledTargets=before.filter(d=>d.enabled);if(!enabledTargets.length)throw new Error('Nenhum destino está habilitado. Ative pelo menos um destino antes de iniciar.');const expected=before.map(d=>({name:d.name,streaming:d.enabled?true:d.streaming}));const actual=await obsService.waitForMultiRtmpTargetStates(expected);if(actual.filter(d=>d.enabled).length!==enabledTargets.length||actual.some(d=>d.enabled&&!d.streaming))throw new Error('Nem todos os destinos habilitados foram confirmados transmitindo.');
      setDestinations(actual.map(d=>({id:d.id,name:d.name,server:'',key:'',enabled:d.enabled,status:d.streaming?'streaming':'idle'})));
      setStatusMessage({text:'Todos os '+actual.length+' destinos reais do plugin foram confirmados transmitindo.',color:'#16a34a'});
    } catch(err) { setStatusMessage({text:'Falha ao confirmar destinos: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'}); }
  };
  const handleStopAllRTMP = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado.');
      await obsService.verifyMultiRtmpPlugin();
      const before=await obsService.getMultiRtmpOutputStatuses();
      if(!before.length)throw new Error('O plugin não possui destinos configurados.');
      const stopAck=await obsService.callVendor('sorayuki.multi_rtmp','stop_all');
      if(stopAck.status!=='stop_all_requested')throw new Error('Plugin não confirmou a solicitação stop_all.');
      const actual=await obsService.waitForMultiRtmpTargetStates(before.map(d=>({name:d.name,streaming:false})));
      setDestinations(actual.map(d=>({id:d.id,name:d.name,server:'',key:'',enabled:d.enabled,status:'idle'})));
      setStatusMessage({text:'Parada confirmada em todos os '+actual.length+' destinos reais do plugin.',color:'#16a34a'});
    } catch(err) { setStatusMessage({text:'Falha ao confirmar parada: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'}); }
  };
  const handleSyncAitum = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado.');
      const result = await obsService.syncAitumVerticalScene(1080,1920);
      setAitumStreaming(result.streaming);
      setStatusMessage({text:'Aitum Vertical '+result.version+': cena '+result.scene+' sincronizada e confirmada no canvas 1080x1920. Transmissão '+(result.streaming?'ativa':'inativa')+'.',color:'#16a34a'});
    } catch(err) { setStatusMessage({text:'Validação Aitum falhou: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'}); }
  };
  const handleStartAitum = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado.');
      await obsService.callVendor('aitum-vertical-canvas','start_streaming',{width:1080,height:1920});
      const status = await obsService.waitForAitumVerticalStatus(true,1080,1920);
      setAitumStreaming(true); setStatusMessage({text:'Aitum confirmou streaming vertical ativo.',color:'#16a34a'});
    } catch(err) { setStatusMessage({text:'Falha ao iniciar Aitum: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'}); }
  };
  const handleStopAitum = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado.');
      await obsService.callVendor('aitum-vertical-canvas','stop_streaming',{width:1080,height:1920});
      const status = await obsService.waitForAitumVerticalStatus(false,1080,1920);
      setAitumStreaming(false); setStatusMessage({text:'Aitum confirmou streaming vertical encerrado.',color:'#16a34a'});
    } catch(err) { setStatusMessage({text:'Falha ao parar Aitum: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'}); }
  };

  const handleToggleVirtualCam = async () => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      const nextState = !isVirtualCamActive;
      if (nextState) await obsService.startVirtualCam(); else await obsService.stopVirtualCam();
      const confirmed = await obsService.getVirtualCamStatus();
      if (confirmed !== nextState) throw new Error('OBS não confirmou o estado solicitado da câmera virtual.');
      setIsVirtualCamActive(confirmed);
      setStatusMessage({ text: confirmed ? 'OBS confirmou a ativação da câmera virtual.' : 'OBS confirmou a desativação da câmera virtual.', color: '#16a34a' });
    } catch (err) { setStatusMessage({ text: 'Falha na câmera virtual: '+(err instanceof Error ? err.message : String(err)), color: '#dc2626' }); }
  };

  const handleExecuteCrossStreamCopy = (payload: CrossStreamCopyPayload) => {
    setDestinations((prev) => {
      let updated = prev.map((dest) => {
        if (payload.targetDestinationIds.includes(dest.id)) {
          return {
            ...dest,
            server: payload.sourceServer,
            key: payload.sourceKey,
          };
        }
        return dest;
      });

      if (payload.cloneAsNew) {
        const newDest: RTMPDestination = {
          id: `cross-dest-${Date.now()}`,
          name: payload.newDestinationName || `Clone de ${payload.sourceName}`,
          server: payload.sourceServer,
          key: payload.sourceKey,
          enabled: true,
          status: 'idle',
          platform: 'custom',
        };
        updated = [...updated, newDest];
      }

      return updated;
    });

    setStatusMessage({
      text: `⚡ Cópia Cruzada de Stream: Parâmetros de "${payload.sourceName}" replicados com sucesso!`,
      color: '#4f46e5',
    });
  };

  const handleAddRule = (rule: Omit<AutomationRule, 'id'>) => {
    setRules((prev) => [...prev, { ...rule, id: `rule-${Date.now()}` }]);
    setStatusMessage({ text: 'Regra de automação cadastrada!', color: '#16a34a' });
  };

  const handleDeleteRule = (id: string) => {
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleClearRules = () => {
    setRules([]);
    setStatusMessage({ text: 'Todas as regras foram limpas.', color: '#64748b' });
  };

  const handleToggleRule = (id: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r))
    );
  };

  const handleTriggerRule = async (rule: AutomationRule) => {
    const confirmed = await handleSelectScene(rule.targetScene);
    if (confirmed) setStatusMessage({ text: 'Regra executada e cena '+rule.targetScene+' confirmada pelo OBS.', color: '#16a34a' });
  };

  const handleExportSwitcher = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(rules, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', 'advanced_scene_switcher_rules.json');
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setStatusMessage({ text: 'Arquivo JSON exportado para importação no OBS!', color: '#16a34a' });
  };

  const handleApplyVideoQuality = async (
    type: 'live' | 'record' | 'all',
    liveConfig: LiveQualityConfig,
    recordConfig: RecordQualityConfig
  ): Promise<boolean> => {
    try {
      if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado ou em modo de demonstração.');
      if (type === 'record') throw new Error('Este formulário ainda não envia as configurações de encoder/gravação para o OBS.');
      await obsService.setVideoSettings(Math.round(liveConfig.fps * 100),100,liveConfig.width,liveConfig.height,liveConfig.width,liveConfig.height);
      const actual = await obsService.getVideoSettings();
      if(actual.outputWidth!==liveConfig.width||actual.outputHeight!==liveConfig.height||Math.abs(actual.fpsNumerator/actual.fpsDenominator-liveConfig.fps)>0.01) throw new Error('OBS não confirmou os parâmetros de vídeo solicitados.');
      setStatusMessage({ text: 'OBS confirmou resolução '+actual.outputWidth+'x'+actual.outputHeight+' e '+(actual.fpsNumerator/actual.fpsDenominator)+' FPS. Bitrate e encoder não foram alterados.', color: '#16a34a' });
      return true;
    } catch (err) { setStatusMessage({ text: `Falha ao aplicar qualidade: ${err instanceof Error ? err.message : String(err)}`, color: '#dc2626' }); return false; }
  };

  const handleTriggerScriptSim = (scriptId: string, name: string) => {
    setStatusMessage({ text: 'SIMULAÇÃO: script "'+name+'" ('+scriptId+') não foi executado no OBS. Integração de scripts ainda não conectada.', color: '#d97706' });
  };

  const handleTestConnection = async (profile: StudioProfile): Promise<{ success: boolean; message: string }> => {
    if (profile.mode === 'direct') {
      try {
        const res = await obsService.connect(profile.host, profile.port, profile.password);
        return {
          success: true,
          message: `✅ Conexão WebSocket v5 estabelecida com sucesso! (OBS v${res.version} / RPC v${res.wsVersion})`,
        };
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        return {
          success: false,
          message: `❌ Erro de conexão com o OBS (${profile.host}:${profile.port}): ${errorMsg}`,
        };
      }
    } else {
      return {
        success: true,
        message: '✅ Modo Simulação Central Hub verificado e pronto para testes locais.',
      };
    }
  };

  const handleSaveProfiles = (updatedProfiles: StudioProfile[], activeId: string) => {
    setProfiles(updatedProfiles);
    const active = updatedProfiles.find((p) => p.id === activeId) || updatedProfiles[0];
    if (active) {
      setActiveProfile(active);
      setObsConfig((prev) => ({
        ...prev,
        mode: active.mode,
        activeProfileId: active.id,
        host: active.host,
        port: active.port,
        password: active.password,
      }));
    }
  };

  const handleDisconnect = async () => {
    await obsService.disconnect();
    setObsPluginStatus({multiRtmp:'unknown',aitum:'unknown'});
    setObsConfig((prev) => ({ ...prev, connected: false }));
    setStatusMessage({ text: 'Desconectado do OBS Studio', color: '#d97706' });
  };

  const navTabs = [
    { id: 'master', label: 'Controle & Cenas', icon: <Sliders className="w-4 h-4" /> },
    { id: 'multisoftware', label: 'Multi-Software Broadcast', icon: <Tv className="w-4 h-4" /> },
    { id: 'screen_recorder', label: 'Gravador de Tela & Cortes', icon: <Monitor className="w-4 h-4" /> },
    { id: 'quality', label: 'Qualidade Vídeo & Gravação', icon: <Film className="w-4 h-4" /> },
    { id: 'scripts', label: 'Scripts & Embelezamento', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'media', label: 'Mídia & Áudio', icon: <Volume2 className="w-4 h-4" /> },
    { id: 'ticker', label: 'Letreiro Dinâmico', icon: <Type className="w-4 h-4" /> },
    { id: 'vdo', label: 'VDO.Ninja Room', icon: <Users className="w-4 h-4" /> },
    { id: 'multirtmp', label: 'Multi-RTMP & Aitum', icon: <Radio className="w-4 h-4" /> },
    { id: 'switcher', label: 'Automações & Regras', icon: <Workflow className="w-4 h-4" /> },
    { id: 'sources', label: 'Fontes OBS', icon: <Layers className="w-4 h-4" /> },
    { id: 'logins', label: 'Logins & APIs', icon: <Key className="w-4 h-4" /> },
    { id: 'manual', label: 'Manual Técnico', icon: <BookOpen className="w-4 h-4" /> },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans">
      
      {obsConfig.mode === 'simulation' && (
        <div className="bg-amber-100 border-b border-amber-300 px-4 py-2 text-center text-xs font-black tracking-widest text-amber-900">
          Simulação — comandos reais do OBS e de programas externos estão bloqueados
        </div>
      )}
      {/* Top Header */}
      <Header
        obsConfig={obsConfig}
        stats={stats}
        lang={lang}
        onToggleLang={() => setLang(prev => prev === "pt" ? "en" : "pt")}
        hasStreamKey={!!activeStreamKey && activeStreamKey.trim().length > 0}
        streamKeyLabel={streamKeyLabel}
        isVirtualCamActive={isVirtualCamActive}
        onToggleVirtualCam={handleToggleVirtualCam}
        onNavigateToLogins={() => setActiveTab('logins')}
        onOpenCrossStream={() => setActiveTab('multirtmp')}
        onToggleStream={handleToggleStream}
        onToggleRecord={handleToggleRecord}
        onOpenShareModal={() => setIsShareModalOpen(true)}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
        statusMessage={statusMessage}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        {/* Navigation Tabs Bar */}
        <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-1.5 overflow-x-auto flex items-center justify-between gap-1">
          <div className="flex gap-1 overflow-x-auto">
            {navTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Botão de Atalhos Globais */}
          <button
            type="button"
            onClick={() => setIsHotkeysModalOpen(true)}
            className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition shadow-xs cursor-pointer ml-2"
            title="Programar e visualizar Teclas de Atalho (Hotkeys)"
          >
            <Keyboard className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden sm:inline">Teclas de Atalho</span>
          </button>
        </div>

        {/* Barra Superior de Controle por Voz para a Live */}
        <VoiceCommandsBar
          onStartStream={() => {
            if (!stats.isStreaming) handleToggleStream();
          }}
          onStopStream={() => {
            if (stats.isStreaming) handleToggleStream();
          }}
          onStartRecord={() => {
            if (!stats.isRecording) handleToggleRecord();
          }}
          onStopRecord={() => {
            if (stats.isRecording) handleToggleRecord();
          }}
          onToggleVirtualCam={handleToggleVirtualCam}
          onMuteMic={() => {
            setVolume(0);
            setStatusMessage({ text: '🔇 Microfone silenciado por comando de voz', color: '#e11d48' });
          }}
          onUnmuteMic={() => {
            setVolume(85);
            setStatusMessage({ text: '🎙️ Microfone aberto (85%) por comando de voz', color: '#16a34a' });
          }}
          onSelectScene={handleSelectScene}
          onSaveReplay={handleSaveReplay}
          isStreaming={stats.isStreaming}
          isRecording={stats.isRecording}
          currentScene={currentScene}
        />

        {/* Tab Content Panels */}
        <div className="animate-in fade-in duration-200">
          {activeTab === 'multisoftware' && (
            <MultiSoftwareBroadcastTab simulationMode={obsConfig.mode === 'simulation'} />
          )}

          {activeTab === 'master' && (
            <MasterControlTab
              scenes={scenes}
              currentScene={currentScene}
              onSelectScene={handleSelectScene}
              onCreateDefaultScenes={handleCreateDefaultScenes}
              onInjectSources={handleInjectSources}
              onTriggerMacro={handleTriggerMacro}
              onSaveReplay={handleSaveReplay}
              onPTZControl={handlePTZControl}
              ptzState={ptzState}
              isStreaming={stats.isStreaming}
            />
          )}

          {activeTab === 'screen_recorder' && (
            <ScreenRecorderTab
              openLastRecordingEnabled={true}
              onRecordingFinished={(_blob, filename) => {
                setStatusMessage({ text: `✅ Gravação WebM salva: ${filename}`, color: '#16a34a' });
              }}
            />
          )}

          {activeTab === 'quality' && (
            <VideoQualityTab
              onApplyToOBS={handleApplyVideoQuality}
              isStreaming={stats.isStreaming}
              isRecording={stats.isRecording}
              obsConnected={obsConfig.connected}
            />
          )}

          {activeTab === 'scripts' && (
            <ScriptsAutomationsTab
              onTriggerScriptSim={handleTriggerScriptSim}
              onApplyVisualEffect={handleApplyVisualEffect}
              sourceNames={sceneSources.map(source => source.sourceName)}
              isStreaming={stats.isStreaming}
            />
          )}

          {activeTab === 'media' && (
            <MediaAudioTab
              volume={volume}
              onVolumeChange={async (val) => {
                try {
                  if (obsConfig.mode !== 'direct' || !obsService.getIsConnected()) throw new Error('OBS desconectado. Controle de áudio real indisponível.');
                  const dbVal = val === 0 ? -100 : (val / 100) * 60 - 60;
                  const [previousDb,previousMute]=await Promise.all([obsService.getInputVolume('Mic/Aux'),obsService.getInputMute('Mic/Aux')]);
                  try {
                    await obsService.setVolume('Mic/Aux', dbVal);
                    await obsService.setInputMute('Mic/Aux', val === 0);
                    const [actualDb, actualMute] = await Promise.all([obsService.getInputVolume('Mic/Aux'),obsService.getInputMute('Mic/Aux')]);
                    if (Math.abs(actualDb-dbVal)>0.2 || actualMute!==(val===0)) throw new Error('OBS não confirmou volume e mute solicitados.');
                  } catch(operationError) {
                    await obsService.setVolume('Mic/Aux',previousDb);
                    await obsService.setInputMute('Mic/Aux',previousMute);
                    const [rollbackDb,rollbackMute]=await Promise.all([obsService.getInputVolume('Mic/Aux'),obsService.getInputMute('Mic/Aux')]);
                    if(Math.abs(rollbackDb-previousDb)>0.2||rollbackMute!==previousMute)throw new Error('Falha na operação e também na restauração do mixer; verifique o estado diretamente no OBS.');
                    throw operationError;
                  }
                  setVolume(val);
                  if (val === 0) setStatusMessage({ text: 'OBS confirmou microfone silenciado.', color: '#16a34a' });
                  else setStatusMessage({ text: 'OBS confirmou volume '+val+'% ('+dbVal.toFixed(1)+' dB).', color: '#16a34a' });
                } catch(err) { setStatusMessage({text:'Falha no controle de áudio: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'}); }
              }}
              filtersEnabled={filtersEnabled}
              audioMeterLevel={audioMeterLevel}
              audioSourceName="Mic/Aux"
              onToggleFilters={async (sourceName,enabled) => {
                try { if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('OBS desconectado.');const filters=await obsService.getSourceFilters(sourceName);if(!filters.length)throw new Error('Nenhum filtro real encontrado na fonte '+sourceName+'.');try{for(const filter of filters)if(filter.filterEnabled!==enabled)await obsAdapter.setFilterEnabled(sourceName,filter.filterName,enabled);const verified=await obsService.getSourceFilters(sourceName);if(verified.some(filter=>filter.filterEnabled!==enabled))throw new Error('Nem todos os filtros foram confirmados.');}catch(operationError){for(const filter of filters)await obsService.setSourceFilterEnabled(sourceName,filter.filterName,filter.filterEnabled);const restored=await obsService.getSourceFilters(sourceName);if(restored.some(item=>filters.find(old=>old.filterName===item.filterName)?.filterEnabled!==item.filterEnabled))throw new Error('Falha ao aplicar filtros e ao restaurar os estados anteriores.');throw operationError;}setFiltersEnabled(enabled);setStatusMessage({text:'OBS confirmou '+filters.length+' filtros '+(enabled?'ativados':'desativados')+' em '+sourceName+'.',color:'#16a34a'}); }
                catch(err){setStatusMessage({text:'Falha nos filtros OBS: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'});}
              }}
              smartDucking={smartDucking}
              onApplyCompressor={async (sourceName,settings) => {
                if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('OBS desconectado.');
                const filters=await obsService.getSourceFilters(sourceName);
                const compressor=filters.find(filter=>filter.filterKind==='compressor_filter');
                if(!compressor)throw new Error('A fonte '+sourceName+' não possui filtro Compressor nativo. Adicione-o no OBS e tente novamente.');
                const previous=compressor.filterSettings;
                try {
                  await obsService.setSourceFilterSettings(sourceName,compressor.filterName,settings);
                  const actual=(await obsService.getSourceFilters(sourceName)).find(filter=>filter.filterName===compressor.filterName);
                  for(const key of Object.keys(settings) as Array<keyof typeof settings>)if(Number(actual?.filterSettings[key])!==settings[key])throw new Error('OBS não confirmou o parâmetro '+key+'.');
                } catch(error) {
                  await obsService.setSourceFilterSettings(sourceName,compressor.filterName,previous);
                  const restored=(await obsService.getSourceFilters(sourceName)).find(filter=>filter.filterName===compressor.filterName);
                  if(!restored||Object.keys(previous).some(key=>JSON.stringify(restored.filterSettings[key])!==JSON.stringify(previous[key])))throw new Error('Falha ao aplicar o compressor e ao restaurar as configurações anteriores.');
                  throw error;
                }
                setStatusMessage({text:'Compressor '+compressor.filterName+' atualizado e verificado no OBS.',color:'#16a34a'});
              }}
              onToggleSmartDucking={async (voiceInput,musicInput,enabled) => {
                try { if(obsConfig.mode!=='direct'||!obsService.getIsConnected())throw new Error('OBS desconectado.');if(enabled){smartDuckingController.configure({voiceInput,musicInput,thresholdDb:-32,duckDb:-15,attackMs:120,releaseMs:800,enabled:true});await smartDuckingController.start();}else await smartDuckingController.stop();setSmartDucking(enabled);setStatusMessage({text:enabled?'Smart Ducking ativo: medição real de '+voiceInput+' controla '+musicInput+'.':'Smart Ducking desativado; volume original da música restaurado e confirmado.',color:'#16a34a'}); }
                catch(err){setStatusMessage({text:'Falha Smart Ducking: '+(err instanceof Error?err.message:String(err)),color:'#dc2626'});}
              }}
              onControlVideo={(action) => {
                setStatusMessage({ text: `SIMULAÇÃO: comando de vídeo ${action.toUpperCase()} não enviado a um player externo.`, color: '#d97706' });
              }}
              onAdvanceSlide={() => {
                setStatusMessage({ text: 'SIMULAÇÃO: avanço de slide não conectado a um software de apresentação.', color: '#d97706' });
              }}
              onPreviousSlide={() => {
                setStatusMessage({ text: 'SIMULAÇÃO: retrocesso de slide não conectado a um software de apresentação.', color: '#d97706' });
              }}
              isStreaming={stats.isStreaming}
            />
          )}

          {activeTab === 'ticker' && (
            <TickerOverlayTab onUpdateTicker={handleUpdateTicker} />
          )}

          {activeTab === 'vdo' && (
            <VDONinjaTab
              onInjectVDONinja={(url) => {
                handleInjectSources(url, '');
              }}
            />
          )}

          {activeTab === 'multirtmp' && (
            <MultiRTMPTab
              destinations={destinations}
              onAddDestination={handleAddDestination}
              onDeleteDestination={handleDeleteDestination}
              onStartAllRTMP={handleStartAllRTMP}
              onStopAllRTMP={handleStopAllRTMP}
              onSyncAitumCanvas={handleSyncAitum}
              onStartAitumVertical={handleStartAitum}
              onStopAitumVertical={handleStopAitum}
              aitumStreaming={aitumStreaming}
              pluginStatus={obsPluginStatus}
              activeStreamKey={activeStreamKey}
              streamKeyLabel={streamKeyLabel}
              onExecuteCrossCopy={handleExecuteCrossStreamCopy}
            />
          )}

          {activeTab === 'sources' && (
            <OBSSceneSourcesTab sceneName={currentScene} sources={sceneSources} connected={obsConfig.connected&&obsConfig.mode==='direct'} loading={sceneSourcesLoading} onRefresh={handleRefreshSceneSources} onToggle={handleToggleSceneSource} />
          )}

          {activeTab === 'switcher' && (
            <SceneSwitcherTab
              scenes={scenes}
              rules={rules}
              onAddRule={handleAddRule}
              onDeleteRule={handleDeleteRule}
              onClearRules={handleClearRules}
              onToggleRule={handleToggleRule}
              isMonitoring={isMonitoring}
              onToggleMonitoring={() => {
                setIsMonitoring(!isMonitoring);
                setStatusMessage({
                  text: isMonitoring ? 'Chaveador automático pausado' : 'Chaveador automático rodando',
                  color: '#2563eb',
                });
              }}
              onExportSwitcherConfig={handleExportSwitcher}
              onTriggerRule={handleTriggerRule}
            />
          )}

          {activeTab === 'logins' && (<>
            <OAuthConnectionCenter />
            <LoginsTab
              isVirtualCamActive={isVirtualCamActive}
              onToggleVirtualCam={handleToggleVirtualCam}
              onKeySelected={(key, label) => {
                setActiveStreamKey(key);
                setStreamKeyLabel(label);
              }}
              onCrossStreamCopy={(sourceName, server, key) => {
                handleExecuteCrossStreamCopy({
                  sourceName,
                  sourceServer: server,
                  sourceKey: key,
                  targetDestinationIds: destinations.map((d) => d.id),
                  cloneAsNew: false,
                });
              }}
              onApplyYouTubeKeyToOBS={async (key) => {
                setActiveStreamKey(key);
                setStreamKeyLabel('YouTube Live');
                if (obsConfig.mode === 'direct') {
                  await obsService.setStreamServiceSettings('rtmp_custom', 'rtmp://a.rtmp.youtube.com/live2', key);
                }
                setStatusMessage({ text: '✅ Chave do YouTube gravada no OBS Studio!', color: '#16a34a' });
              }}
              onApplyWPStreamToOBS={async (server, key) => {
                setActiveStreamKey(key);
                setStreamKeyLabel('WPStream');
                if (obsConfig.mode === 'direct') {
                  await obsService.setStreamServiceSettings('rtmp_custom', server, key);
                }
                setStatusMessage({ text: '✅ Credenciais WPStream aplicadas no OBS Studio!', color: '#16a34a' });
              }}
              onApplyCustomProfileToOBS={(platform, server, key) => {
                setActiveStreamKey(key);
                setStreamKeyLabel(platform);
                handleApplyCustomProfile(platform, server, key);
              }}
            />
          </>)}

          {activeTab === 'manual' && <ManualTab />}
        </div>

      </main>

      {/* Modals */}
      <QuickShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
      />

      <OBSConnectionModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        config={obsConfig}
        profiles={profiles}
        onSaveProfiles={handleSaveProfiles}
        onConnect={handleConnectProfile}
        onDisconnect={handleDisconnect}
        onTestConnection={handleTestConnection}
        onNavigateToMultiSoftware={() => {
          setIsSettingsModalOpen(false);
          setActiveTab('multisoftware');
        }}
      />

      <HotkeysModal
        isOpen={isHotkeysModalOpen}
        onClose={() => setIsHotkeysModalOpen(false)}
        hotkeys={hotkeys}
        onSaveHotkeys={(newHotkeys) => {
          setHotkeys(newHotkeys);
          setStatusMessage({ text: '✅ Teclas de atalho reprogramadas com sucesso!', color: '#16a34a' });
        }}
      />

      {/* Footer */}
      <footer className="bg-slate-900 border-t border-slate-800 text-slate-400 text-xs py-4 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p>
            <strong>Central Hub OBS</strong> — Painel de Controle de Transmissão por Elias Lopes
          </p>
          <div className="flex items-center gap-4 text-[11px] text-slate-500">
            <span>OBS WebSocket v5 Protocol</span>
            <span>•</span>
            <span>Aitum Vertical & Multi-RTMP</span>
            <span>•</span>
            <span>VDO.Ninja WebRTC</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
