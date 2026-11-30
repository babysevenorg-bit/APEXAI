interface ApexWindowBridge {
  restore: () => Promise<void>;
  isHidden: () => Promise<boolean>;
}

interface ApexAgentToolRequest {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

type ApexAgentToolResponse = { id: string; ok: true; result: unknown } | { id: string; ok: false; error: string };

interface ApexAgentToolsBridge {
  onRequest: (handler: (request: ApexAgentToolRequest) => void) => () => void;
  respond: (response: ApexAgentToolResponse) => Promise<void>;
}

declare global {
  interface Window {
    apexWindow?: ApexWindowBridge;
    apexAgentTools?: ApexAgentToolsBridge;
  }
}

export {};
