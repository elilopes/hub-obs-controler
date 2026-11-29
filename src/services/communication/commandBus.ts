export type StudioCommandResult<T> = { commandId:string; confirmed:true; data:T; confirmedAt:number };
export type StudioCommandEvent = { commandId:string; adapter:string; operation:string; phase:'started'|'confirmed'|'failed'; error?:string; at:number };

export interface StudioAdapter {
  readonly id:string;
  isConnected():boolean;
}

type CommandOptions<T> = { adapter:StudioAdapter; operation:string; execute:()=>Promise<unknown>; verify:()=>Promise<T>; timeoutMs?:number };

export class VerifiedCommandBus {
  private locks=new Map<string,Promise<unknown>>();
  private listeners=new Set<(event:StudioCommandEvent)=>void>();
  subscribe(listener:(event:StudioCommandEvent)=>void){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  private emit(event:StudioCommandEvent){for(const listener of this.listeners){try{listener(event);}catch(error){console.error('Listener do CommandBus falhou:',error);}}}
  async execute<T>(options:CommandOptions<T>):Promise<StudioCommandResult<T>> {
    const {adapter,operation}=options;
    let connected=false;try{connected=adapter.isConnected();}catch(error){throw new Error('Não foi possível verificar a conexão do adaptador '+adapter.id+': '+(error instanceof Error?error.message:String(error)));}
    if(!connected) throw new Error(adapter.id+' não está conectado; comando '+operation+' bloqueado.');
    const key=adapter.id+':'+operation;
    if(this.locks.has(key)) throw new Error('Já existe uma operação '+operation+' em andamento.');
    const commandId=crypto.randomUUID();
    const run=(async()=>{
      this.emit({commandId,adapter:adapter.id,operation,phase:'started',at:Date.now()});
      try {
        await options.execute();
        const deadline=Date.now()+(options.timeoutMs??5000);
        let lastError:unknown;
        while(Date.now()<deadline) {
          try { const remaining=Math.max(1,deadline-Date.now());const data=await Promise.race([options.verify(),new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('Tempo esgotado na verificação do estado.')),Math.min(remaining,2000)))]);const result={commandId,confirmed:true as const,data,confirmedAt:Date.now()};this.emit({commandId,adapter:adapter.id,operation,phase:'confirmed',at:Date.now()});return result; }
          catch(error){lastError=error;await new Promise(resolve=>setTimeout(resolve,200));}
        }
        throw new Error('Comando enviado, mas não confirmado por leitura de estado: '+(lastError instanceof Error?lastError.message:String(lastError||'timeout')));
      } catch(error) {
        this.emit({commandId,adapter:adapter.id,operation,phase:'failed',error:error instanceof Error?error.message:String(error),at:Date.now()});
        throw error;
      }
    })();
    this.locks.set(key,run);
    try{return await run as StudioCommandResult<T>;}finally{this.locks.delete(key);}
  }
}
export const commandBus=new VerifiedCommandBus();
