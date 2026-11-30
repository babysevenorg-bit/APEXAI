import { ipcRenderer, contextBridge, type IpcRendererEvent } from 'electron';

console.debug('start preload.', ipcRenderer);

export interface ApexWindowBridge {
  restore: () => Promise<void>;
  isHidden: () => Promise<boolean>;
}

export interface ApexAgentToolRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type ApexAgentToolResponse =
  | { id: string; ok: true; result: unknown }
  | { id: string; ok: false; error: string };

export interface ApexAgentToolsBridge {
  onRequest: (handler: (request: ApexAgentToolRequest) => void) => () => void;
  respond: (response: ApexAgentToolResponse) => Promise<void>;
}

const apexWindow: ApexWindowBridge = {
  restore: () => ipcRenderer.invoke('apex:window-restore'),
  isHidden: () => ipcRenderer.invoke('apex:window-is-hidden'),
};

const apexAgentTools: ApexAgentToolsBridge = {
  onRequest(handler) {
    const listener = (_event: IpcRendererEvent, request: ApexAgentToolRequest) => {
      if (request && typeof request.id === 'string' && typeof request.name === 'string') {
        handler(request);
      }
    };

    ipcRenderer.on('apex:agent-tool-request', listener);

    return () => ipcRenderer.removeListener('apex:agent-tool-request', listener);
  },
  respond(response) {
    return ipcRenderer.invoke('apex:agent-tool-result', response);
  },
};

const ipc = {
  invoke(...args: any[]) {
    return ipcRenderer.invoke('ipcTest', ...args);
  },
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  on(channel: string, func: Function) {
    const f = (event: IpcRendererEvent, ...args: any[]) => func(...[event, ...args]);
    console.debug('register listener', channel, f);
    ipcRenderer.on(channel, f);

    return () => {
      console.debug('remove listener', channel, f);
      ipcRenderer.removeListener(channel, f);
    };
  },
};

contextBridge.exposeInMainWorld('ipc', ipc);
contextBridge.exposeInMainWorld('apexWindow', apexWindow);
contextBridge.exposeInMainWorld('apexAgentTools', apexAgentTools);
