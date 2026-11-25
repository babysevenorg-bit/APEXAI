import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { recommendMode, resolveLaunchMode, scanSystem } from "./system-profile.mjs";

const base = {
  totalMemoryGb: 8,
  freeMemoryGb: 4,
  cpuCores: 4,
  storage: "ssd",
};

describe("Apex mode scanner", () => {
  it("recommends Max for a capable desktop", () => {
    const result = recommendMode(base);
    assert.equal(result.mode, "max");
    assert.match(result.headline, /Max/);
  });

  it("recommends Light for 4 GB RAM and HDD", () => {
    const result = recommendMode({ ...base, totalMemoryGb: 4, cpuCores: 2, storage: "hdd" });
    assert.equal(result.mode, "light");
    assert.match(result.headline, /Light/);
  });

  it("respects an explicit mode override", () => {
    const scanned = { recommendation: { mode: "light" } };
    assert.deepEqual(resolveLaunchMode({ arg: "max", env: "", scanned }), {
      mode: "max",
      source: "requested",
    });
    assert.deepEqual(resolveLaunchMode({ arg: "", env: "light", scanned }), {
      mode: "light",
      source: "requested",
    });
    assert.deepEqual(resolveLaunchMode({ arg: "", env: "", scanned }), {
      mode: "light",
      source: "auto",
    });
  });

  it("scans local capability signals without credentials", () => {
    const scanned = scanSystem();
    assert.ok(scanned.totalMemoryGb > 0);
    assert.ok(scanned.cpuCores >= 1);
    assert.ok(["light", "max"].includes(scanned.recommendation.mode));
    assert.ok(Array.isArray(scanned.profiles));
  });
});
