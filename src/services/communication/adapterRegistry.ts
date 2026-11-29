import { StudioAdapter } from './commandBus';
import { obsAdapter } from './obsAdapter';
import { multiSoftwareService, BroadcastSoftwareId } from '../multiSoftwareService';

export class MultiSoftwareAdapter implements StudioAdapter {
  constructor(readonly id:BroadcastSoftwareId){}
  isConnected(){return multiSoftwareService.configs[this.id]?.connected===true;}
}
export class StudioAdapterRegistry {
  private adapters=new Map<string,StudioAdapter>();
  register(adapter:StudioAdapter){if(this.adapters.has(adapter.id))throw new Error('Adaptador '+adapter.id+' já registrado.');this.adapters.set(adapter.id,adapter);return adapter;}
  get(id:string){return this.adapters.get(id);}
  require(id:string){const adapter=this.get(id);if(!adapter)throw new Error('Nenhum adaptador registrado para '+id+'.');return adapter;}
  list(){return [...this.adapters.values()];}
}
export const studioAdapterRegistry=new StudioAdapterRegistry();
studioAdapterRegistry.register(obsAdapter);
(['vmix','streamlabs','prism','wirecast','meld','streamerbot'] as BroadcastSoftwareId[]).forEach(id=>studioAdapterRegistry.register(new MultiSoftwareAdapter(id)));
