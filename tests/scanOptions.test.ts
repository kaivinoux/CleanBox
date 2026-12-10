import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  loadScanOptions,
  saveScanOptions,
} from "../src/main/scanner/scanOptionsStore.js";
import {
  applyScanPreset,
  createDefaultScanOptions,
  isValidCustomOrphanDir,
  normalizeScanOptions,
} from "../src/shared/scanOptions.js";

const tempDirs: string[] = [];

afterEach(async () => {
  for (const d of tempDirs.splice(0, tempDirs.length)) {
    await fs.promises.rm(d, { recursive: true, force: true });
  }
});

describe("scanOptions", () => {
  it("applies presets cleanly and infers preset identity", () => {
    const base = createDefaultScanOptions();
    expect(base.preset).toBe("full");

    const hunt = applyScanPreset("orphans_focus", {
      ...base,
      orphanScopes: {
        ...base.orphanScopes,
        customDirs: ["D:\\Portables"],
      },
      orphanMinSizeMb: 50,
    });
    expect(hunt.preset).toBe("orphans_focus");
    expect(hunt.measureAppSizes).toBe(false);
    expect(hunt.orphanScopes.appDataLocal).toBe(true);
    expect(hunt.orphanScopes.customDirs).toEqual(["D:\\Portables"]);
    expect(hunt.orphanMinSizeMb).toBe(50);

    const quick = applyScanPreset("quick_apps", hunt);
    expect(quick.preset).toBe("quick_apps");
    expect(quick.measureAppSizes).toBe(true);
    expect(quick.orphanScopes.programFiles).toBe(false);
    expect(quick.orphanScopes.appDataRoaming).toBe(false);

    const custom = normalizeScanOptions({
      ...base,
      sources: {
        ...base.sources,
        launchers: { ...base.sources.launchers, riot: false },
      },
    });
    expect(custom.preset).toBe("custom");
  });

  it("rejects dangerous system paths as custom scan folders", () => {
    expect(isValidCustomOrphanDir("C:\\")).toBe(false);
    expect(isValidCustomOrphanDir("C:\\Windows")).toBe(false);
    expect(isValidCustomOrphanDir("C:\\Program Files")).toBe(false);
    expect(isValidCustomOrphanDir("D:\\Portables")).toBe(true);

    const normalized = normalizeScanOptions({
      drives: ["d:", "D:", "invalid", "c:\\"],
      orphanScopes: {
        customDirs: ["C:\\Windows", "D:\\Portables", "d:\\portables\\"],
      },
      orphanMinSizeMb: 100,
    });
    expect(normalized.drives).toEqual(["D:", "C:"]);
    expect(normalized.orphanScopes.customDirs).toEqual(["D:\\Portables"]);
    expect(normalized.orphanMinSizeMb).toBe(100);
  });

  it("persists and loads scan options cleanly from disk", async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "cleanbox-opts-"));
    tempDirs.push(tmp);

    const initial = await loadScanOptions(tmp);
    expect(initial.preset).toBe("full");

    const updated = {
      ...applyScanPreset("orphans_focus", initial),
      excludedPaths: ["C:\\Users\\kevin\\AppData\\Roaming\\Spotify"],
      orphanMinSizeMb: 10,
    };
    await saveScanOptions(tmp, updated);

    const reloaded = await loadScanOptions(tmp);
    expect(reloaded.preset).toBe("orphans_focus");
    expect(reloaded.measureAppSizes).toBe(false);
    expect(reloaded.orphanMinSizeMb).toBe(10);
    expect(reloaded.excludedPaths).toEqual([
      "C:\\Users\\kevin\\AppData\\Roaming\\Spotify",
    ]);
  });
});
