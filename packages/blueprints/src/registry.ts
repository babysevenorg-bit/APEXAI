import type { AppKind, AppSpec, GeneratedProject } from "@apex/core";
import { generateApi } from "./api";
import { generateDashboard } from "./dashboard";
import { generateWebsite } from "./website";

export interface Blueprint {
  kind: AppKind;
  label: string;
  generate: (spec: AppSpec) => GeneratedProject;
}

export const blueprints: Record<AppKind, Blueprint> = {
  website: { kind: "website", label: "Marketing website", generate: generateWebsite },
  dashboard: { kind: "dashboard", label: "Internal dashboard", generate: generateDashboard },
  api: { kind: "api", label: "Python API", generate: generateApi }
};

export function generateProject(spec: AppSpec): GeneratedProject {
  return blueprints[spec.kind].generate(spec);
}

export function listBlueprints(): Blueprint[] {
  return Object.values(blueprints);
}
