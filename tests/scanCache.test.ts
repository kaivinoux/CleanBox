import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadCachedScan, saveCachedScan } from "../src/main/scanner/scanCache.js";
import type { ScanSummary } from "../src/shared/types.js";

const tempDirs: string[] = [];

afterEach(async () => {
  for (const d of tempDirs.splice(0, tempDirs.length)) {
    await fs.promises.rm(d, { recursive: true, force: true });
  }
});

describe("scanCache", () => {
  it("saves and restores cached scan summaries with fromCache flag", async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "cleanbox-cache-"));
    tempDirs.push(tmp);

    expect(await loadCachedScan(tmp)).toBeNull();

    const summary: ScanSummary = {
      apps: [],
      orphans: [],
      drives: [],
      scannedAtIso: "2026-11-27T15:00:00.000Z",
      durationMs: 1200,
      recoveredSizeCount: 3,
      totalMeasuredBytes: 123456,
    };

    await saveCachedScan(tmp, summary);
    const loaded = await loadCachedScan(tmp);
    expect(loaded).not.toBeNull();
    expect(loaded?.fromCache).toBe(true);
    expect(loaded?.recoveredSizeCount).toBe(3);
    expect(loaded?.totalMeasuredBytes).toBe(123456);
  });
});
