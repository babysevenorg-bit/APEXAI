export type ModelTier = "small" | "medium" | "large" | "unknown";

export type AgentRole =
  | "classifier"
  | "planner"
  | "coder"
  | "repair"
  | "summarizer"
  | "vision";

export interface ModelCapabilities {
  jsonMode: boolean;
  tools: boolean;
  vision: boolean;
  code: boolean;
  reasoning: boolean;
}

export interface ModelProfile {
  id: string;
  vendor: string;
  family: string;
  tier: ModelTier;
  capabilities: ModelCapabilities;
  parameterEstimate: number | null;
  usable: boolean;
  rejectReason?: string;
}

export interface ProviderCredentials {
  /** API key, or the AWS secret access key for credentialKind "aws". */
  apiKey: string;
  baseUrl?: string;
  credentialKind?: "apiKey" | "aws";
  region?: string;
  accessKeyId?: string;
  sessionToken?: string;
  roleModelIds?: Partial<Record<AgentRole, string>>;
}

export interface CredentialSummary {
  configured: boolean;
  maskedApiKey?: string;
  baseUrl?: string;
  updatedAt?: string;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  responseFormat?: { type: "json_object" };
}

export interface ChatResponse {
  content: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  model?: string;
}

export interface TraceEvent {
  stage: string;
  status: "started" | "completed" | "failed" | "skipped";
  message: string;
  modelId?: string;
  at: string;
}
