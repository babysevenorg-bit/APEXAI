import type { ApexWindowBridge } from '../../electron/preload/index';

declare global {
  interface Window {
    apexWindow?: ApexWindowBridge;
  }
}

export {};
