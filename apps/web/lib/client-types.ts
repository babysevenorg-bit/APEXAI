export type ModelTier = "small" | "medium" | "large" | "unknown";
export type AgentRole = "classifier" | "planner" | "coder" | "repair" | "summarizer" | "vision";

export interface ModelProfileView {
  id: string;
  vendor: string;
  family: string;
  tier: ModelTier;
  usable: boolean;
  rejectReason?: string;
  capabilities: {
    jsonMode: boolean;
    tools: boolean;
    vision: boolean;
    code: boolean;
    reasoning: boolean;
  };
}

export interface CredentialStatus {
  configured: boolean;
  source?: "user" | "apex" | null;
  userConfigured?: boolean;
  sharedKeyAvailable?: boolean;
  maskedApiKey?: string;
  baseUrl?: string;
  updatedAt?: string;
  productionSecret: boolean;
}

export interface ModelsResponse {
  models: ModelProfileView[];
  recommendations: Record<AgentRole, string>;
  total: number;
  usable: number;
}

import type { ProviderId } from "@apex/models";

export type { ProviderId } from "@apex/models";

export interface ProviderStatusView {
  id: ProviderId;
  label: string;
  shortLabel: string;
  configured: boolean;
  source: "user" | "apex" | null;
  userConfigured: boolean;
  sharedKeyAvailable: boolean;
  maskedApiKey?: string;
  baseUrl: string;
  credentialKind: "apiKey" | "aws";
  apiStyle: "openai" | "anthropic" | "cohere" | "bedrock";
  keyPlaceholder: string;
  baseUrlRequired: boolean;
  updatedAt?: string;
  docsUrl: string;
}

export interface ActiveProviderView {
  provider: ProviderId;
  model: string;
  tested?: boolean;
  credentialSource?: "user" | "apex";
  updatedAt: string;
}

export interface ProviderModelView extends ModelProfileView {}

export interface ProviderTestResult {
  ok: boolean;
  provider: ProviderId;
  model: string;
  content?: string;
  latencyMs?: number;
  error?: string;
}

export interface ProvidersResponse {
  providers: ProviderStatusView[];
  active: ActiveProviderView | null;
}

export interface TraceView {
  stage: string;
  status: "started" | "completed" | "failed" | "skipped";
  message: string;
  modelId?: string;
  at: string;
}

export interface BuildResultView {
  spec: {
    name: string;
    kind: string;
    summary: string;
    audience: string;
    pages: Array<{ name: string; slug: string; sections: string[] }>;
    entities: Array<{ name: string; fields: Array<{ name: string; type: string }> }>;
    features: Array<{ name: string }>;
  };
  files: Array<{ path: string; content: string; language?: string }>;
  commands: Array<{ label: string; command: string }>;
  notes: string[];
  verification: {
    ok: boolean;
    checks: Array<{ name: string; ok: boolean; output: string }>;
  };
  trace: TraceView[];
  selectedModels: Record<string, string>;
  projectId?: string;
  snapshotId?: string;
}

export interface SnapshotView {
  id: string;
  projectId: string;
  label: string;
  createdAt: string;
  checksum: string;
  fileCount: number;
}

export interface HybridToolView {
  name: string;
  description: string;
  input: Record<string, string>;
}

export type ApexAgentModeView = "build" | "plan" | "review";

export interface ApexCapabilityView {
  id: string;
  label: string;
  description: string;
}

export interface ApexProfileView {
  id: ApexAgentModeView;
  label: string;
  description: string;
  guidance: string[];
}

export interface ApexCommandView {
  name: string;
  description: string;
  mode: ApexAgentModeView | null;
}

export interface HybridCapabilitiesView {
  mode: ApexAgentModeView;
  profiles: ApexProfileView[];
  skills: ApexCapabilityView[];
  commands: ApexCommandView[];
}

export interface HybridPrepareView {
  prompt: string;
  mode: ApexAgentModeView;
  command: { name: string; description: string } | null;
  skills: ApexCapabilityView[];
  systemPrompt: string;
}

export interface HybridInfoView {
  projectId: string;
  snapshots: SnapshotView[];
  tools: HybridToolView[];
  mode: ApexAgentModeView;
  capabilities: HybridCapabilitiesView;
}

export interface HybridRunView {
  name: string;
  output: string;
  files: BuildResultView["files"];
}
