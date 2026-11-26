interface ApexWindowBridge {
  restore: () => Promise<void>;
  isHidden: () => Promise<boolean>;
}

declare global {
  interface Window {
    apexWindow?: ApexWindowBridge;
  }
}

export {};
