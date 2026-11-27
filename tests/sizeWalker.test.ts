import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  measureDirectoriesBatch,
  walkDirectoryStats,
} from "../src/main/scanner/sizeWalker.js";

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});

describe("sizeWalker", () => {
  it("computes total bytes and file count across nested directories", async () => {
    const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), "cleanbox-walk-"));
    tempDirs.push(tmp);

    const sub = path.join(tmp, "nested");
    await fs.promises.mkdir(sub, { recursive: true });
    await fs.promises.writeFile(path.join(tmp, "a.bin"), Buffer.alloc(1024, 1));
    await fs.promises.writeFile(path.join(sub, "b.bin"), Buffer.alloc(2048, 2));

    const stats = await walkDirectoryStats(tmp);
    expect(stats.accessible).toBe(true);
    expect(stats.fileCount).toBe(2);
    expect(stats.sizeBytes).toBe(3072);
    expect(stats.lastModifiedMs).toBeGreaterThan(0);
  });

  it("handles missing directories gracefully", async () => {
    const stats = await walkDirectoryStats(
      path.join(os.tmpdir(), "does-not-exist-cleanbox-123"),
    );
    expect(stats.accessible).toBe(false);
    expect(stats.sizeBytes).toBe(0);
    expect(stats.fileCount).toBe(0);
  });

  it(
    "measures multiple folders in batch accurately",
    async () => {
      const tmpA = await fs.promises.mkdtemp(path.join(os.tmpdir(), "cleanbox-batch-a-"));
      const tmpB = await fs.promises.mkdtemp(path.join(os.tmpdir(), "cleanbox-batch-b-"));
      tempDirs.push(tmpA, tmpB);

      await fs.promises.writeFile(path.join(tmpA, "one.bin"), Buffer.alloc(4096, 1));
      await fs.promises.writeFile(path.join(tmpB, "two.bin"), Buffer.alloc(8192, 2));

      const map = await measureDirectoriesBatch([tmpA, tmpB]);
      expect(map.get(tmpA.toLowerCase())?.sizeBytes).toBe(4096);
      expect(map.get(tmpB.toLowerCase())?.sizeBytes).toBe(8192);
    },
    25_000,
  );

  it(
    "handles hundreds of long paths without hitting ENAMETOOLONG",
    async () => {
      const tmpRoot = await fs.promises.mkdtemp(
        path.join(os.tmpdir(), "cleanbox-many-paths-test-"),
      );
      tempDirs.push(tmpRoot);

      const sampleDir = path.join(tmpRoot, "real_folder");
      await fs.promises.mkdir(sampleDir, { recursive: true });
      await fs.promises.writeFile(path.join(sampleDir, "data.bin"), Buffer.alloc(2048, 3));

      const longPaths = [sampleDir];
      for (let i = 0; i < 400; i += 1) {
        longPaths.push(
          path.join(
            tmpRoot,
            `very_long_application_directory_name_segment_${i}_1234567890abcdef`,
          ),
        );
      }

      const map = await measureDirectoriesBatch(longPaths);
      expect(map.get(sampleDir.toLowerCase())?.sizeBytes).toBe(2048);
      expect(map.size).toBe(longPaths.length);
    },
    25_000,
  );
});
