import React from 'react';
import { Eye, EyeOff, RefreshCw, Layers } from 'lucide-react';
import { OBSSceneSource } from '../types';

interface Props {
  sceneName:string;
  sources:OBSSceneSource[];
  connected:boolean;
  loading?:boolean;
  onRefresh:()=>void;
  onToggle:(source:OBSSceneSource)=>void;
}
export const OBSSceneSourcesTab:React.FC<Props>=({sceneName,sources,connected,loading=false,onRefresh,onToggle})=>(
  <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="flex items-center gap-2"><Layers className="w-5 h-5 text-blue-600"/><h2 className="font-bold text-slate-900">Fontes reais do OBS</h2></div>
        <p className="text-xs text-slate-500 mt-1">Cena atual: <strong>{sceneName||'não identificada'}</strong>. A visibilidade é lida e gravada pelo OBS WebSocket.</p>
      </div>
      <button type="button" disabled={!connected||loading} onClick={onRefresh} className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold flex items-center gap-2"><RefreshCw className={'w-4 h-4 '+(loading?'animate-spin':'')}/> Atualizar</button>
    </div>
    {!connected?<p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 p-3 rounded-lg">Conecte ao OBS em Produção Real para consultar e controlar as fontes.</p>:sources.length===0?<p className="text-sm text-slate-500 border border-dashed border-slate-300 rounded-lg p-6 text-center">Nenhuma fonte encontrada nesta cena ou a lista ainda não foi atualizada.</p>:(
      <div className="divide-y divide-slate-100">
        {sources.map(source=><div key={source.sceneItemId} className="py-3 flex items-center justify-between gap-3">
          <div className="min-w-0"><p className="text-sm font-semibold text-slate-800 truncate">{source.sourceName}</p><p className="text-[10px] text-slate-400">Scene item ID: {source.sceneItemId}</p></div>
          <button type="button" onClick={()=>onToggle(source)} className={'shrink-0 px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-2 '+(source.sceneItemEnabled?'bg-emerald-50 text-emerald-700 border border-emerald-200':'bg-slate-100 text-slate-600 border border-slate-200')}>
            {source.sceneItemEnabled?<Eye className="w-4 h-4"/>:<EyeOff className="w-4 h-4"/>}{source.sceneItemEnabled?'Visível':'Oculta'}
          </button>
        </div>)}
      </div>
    )}
    <p className="text-[10px] text-slate-400">O botão só altera a interface depois que SetSceneItemEnabled e a leitura GetSceneItemList confirmam o novo estado.</p>
  </div>
);
