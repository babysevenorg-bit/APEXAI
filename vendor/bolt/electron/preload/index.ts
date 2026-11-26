import { ipcRenderer, contextBridge, type IpcRendererEvent } from 'electron';

console.debug('start preload.', ipcRenderer);

export interface ApexWindowBridge {
  restore: () => Promise<void>;
  isHidden: () => Promise<boolean>;
}

const apexWindow: ApexWindowBridge = {
  restore: () => ipcRenderer.invoke('apex:window-restore'),
  isHidden: () => ipcRenderer.invoke('apex:window-is-hidden'),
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
