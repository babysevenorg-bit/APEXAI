import { describe, expect, it } from "vitest";
import {
  getApexAgentProfile,
  matchesCapabilityPattern,
  resolveCapability,
  toolsAllowedInProfile,
  type ApexAgentProfile
} from "./agent-capabilities";

describe("Apex agent capability profiles", () => {
  it("allows the full built toolset in build mode", () => {
    const profile = getApexAgentProfile("build");
    expect(resolveCapability(profile, "edit_file").allowed).toBe(true);
    expect(resolveCapability(profile, "set_env_var").allowed).toBe(true);
    expect(resolveCapability(profile, "deploy_prep").allowed).toBe(true);
  });

  it("blocks write tools in plan and review modes", () => {
    for (const mode of ["plan", "review"] as const) {
      const profile = getApexAgentProfile(mode);
      expect(resolveCapability(profile, "edit_file").allowed).toBe(false);
      expect(resolveCapability(profile, "npm_install").allowed).toBe(false);
      expect(resolveCapability(profile, "set_env_var").allowed).toBe(false);
      expect(resolveCapability(profile, "deploy_prep").allowed).toBe(false);
      expect(resolveCapability(profile, "view_project").allowed).toBe(true);
      expect(resolveCapability(profile, "verify_project").allowed).toBe(true);
    }
  });

  it("uses the last matching rule and supports wildcards", () => {
    const profile: ApexAgentProfile = {
      id: "build",
      label: "Test",
      description: "Test profile",
      guidance: [],
      permissions: [
        { action: "*", resource: "*", effect: "deny" },
        { action: "edit_file", resource: "src/**", effect: "allow" }
      ]
    };

    expect(matchesCapabilityPattern("src/**", "src/App.tsx")).toBe(true);
    expect(resolveCapability(profile, "edit_file", "src/App.tsx").allowed).toBe(true);
    expect(resolveCapability(profile, "edit_file", "docs/App.tsx").allowed).toBe(false);
  });

  it("filters executable tools by profile", () => {
    const allowed = toolsAllowedInProfile(
      [{ name: "view_project" }, { name: "edit_file" }, { name: "npm_install" }],
      getApexAgentProfile("plan"),
    );
    expect(allowed.map((tool) => tool.name)).toEqual(["view_project"]);
  });
});
