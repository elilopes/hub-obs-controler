import React,{Component,ErrorInfo,ReactNode,useEffect,useState} from 'react';
import {describeHubError,HubErrorDetail} from '../services/errorReporting';

type Props={children:ReactNode};
type State={failed:boolean;message:string};
export class AppErrorBoundary extends Component<Props,State> {
  state: State = { failed: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      failed: true,
      message: describeHubError(error, 'Falha inesperada ao renderizar a aplicação.'),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Erro de renderização do Hub:', error, info.componentStack);
  }

  render(): React.ReactNode {
    if (!this.state.failed) return this.props.children;
    return React.createElement(
      'main',
      { className: 'min-h-screen bg-slate-950 text-white p-6 flex items-center justify-center' },
      React.createElement(
        'section',
        { role: 'alert', className: 'max-w-xl rounded-2xl border border-red-500/40 bg-slate-900 p-6 space-y-4' },
        React.createElement('h1', { className: 'text-xl font-bold' }, 'O Hub encontrou um erro'),
        React.createElement('p', { className: 'text-sm text-red-200' }, this.state.message),
        React.createElement('p', { className: 'text-sm text-slate-300' }, 'A interface foi isolada para evitar uma tela parcialmente funcional. Recarregue a aplicação; suas configurações persistidas não serão apagadas.'),
        React.createElement('button', { className: 'rounded-lg bg-indigo-600 px-4 py-2', onClick: () => window.location.reload() }, 'Recarregar aplicação'),
      ),
    );
  }
}
export function GlobalErrorNotice(){
 const [errors,setErrors]=useState<HubErrorDetail[]>([]);
 useEffect(()=>{
  const add=(detail:HubErrorDetail)=>setErrors(current=>[...current,detail].slice(-3));
  const onCustom=(event:Event)=>add((event as CustomEvent<HubErrorDetail>).detail);
  const onRejection=(event:PromiseRejectionEvent)=>{const detail={message:describeHubError(event.reason,'Uma operação assíncrona falhou.'),source:'Promessa não tratada',at:Date.now()};add(detail);console.error(detail.source,event.reason);};
  const onError=(event:ErrorEvent)=>{const detail={message:event.message||'Erro de execução no navegador.',source:'Erro global do navegador',at:Date.now()};add(detail);console.error(detail.source,event.error||event.message);};
  window.addEventListener('hub:client-error',onCustom);window.addEventListener('unhandledrejection',onRejection);window.addEventListener('error',onError);
  return()=>{window.removeEventListener('hub:client-error',onCustom);window.removeEventListener('unhandledrejection',onRejection);window.removeEventListener('error',onError);};
 },[]);
 return <div aria-live="assertive" className="fixed bottom-4 right-4 z-[10000] w-[min(92vw,440px)] space-y-2">{errors.map((error,index)=><div key={error.at+'-'+index} role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 shadow-lg"><div className="flex items-start justify-between gap-3"><div><strong>{error.source}</strong><p className="mt-1 break-words">{error.message}</p></div><button aria-label="Dispensar erro" onClick={()=>setErrors(current=>current.filter((_,i)=>i!==index))} className="font-bold">×</button></div></div>)}</div>;
}
