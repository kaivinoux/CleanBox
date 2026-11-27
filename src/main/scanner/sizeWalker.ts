import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface DirectoryWalkStats {
  sizeBytes: number;
  fileCount: number;
  lastModifiedMs: number;
  accessible: boolean;
}

export interface WalkOptions {
  maxDepth?: number;
  maxFiles?: number;
}

/**
 * Safely computes recursive folder size, file count, and latest file modification time
 * using Node.js filesystem APIs (skips symlinks and Windows NTFS junctions).
 */
export async function walkDirectoryStats(
  rootPath: string,
  options: WalkOptions = {},
): Promise<DirectoryWalkStats> {
  const maxDepth = options.maxDepth ?? 24;
  const maxFiles = options.maxFiles ?? 250_000;
  const maxValidTimestamp = Date.now() + 86_400_000;

  let rootStat: fs.Stats;
  try {
    rootStat = await fs.promises.lstat(rootPath);
  } catch {
    return { sizeBytes: 0, fileCount: 0, lastModifiedMs: 0, accessible: false };
  }

  if (rootStat.isSymbolicLink()) {
    return { sizeBytes: 0, fileCount: 0, lastModifiedMs: 0, accessible: false };
  }

  if (rootStat.isFile()) {
    const mtime = rootStat.mtimeMs <= maxValidTimestamp ? rootStat.mtimeMs : 0;
    return {
      sizeBytes: rootStat.size,
      fileCount: 1,
      lastModifiedMs: mtime,
      accessible: true,
    };
  }

  if (!rootStat.isDirectory()) {
    return { sizeBytes: 0, fileCount: 0, lastModifiedMs: 0, accessible: false };
  }

  let sizeBytes = 0;
  let fileCount = 0;
  let lastModifiedMs = rootStat.mtimeMs <= maxValidTimestamp ? rootStat.mtimeMs : 0;
  let accessible = false;

  const queue: Array<{ dir: string; depth: number }> = [{ dir: rootPath, depth: 0 }];

  while (queue.length > 0 && fileCount < maxFiles) {
    const current = queue.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(current.dir, { withFileTypes: true });
      accessible = true;
    } catch {
      continue;
    }

    const statTargets: string[] = [];

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(current.dir, entry.name);

      if (entry.isDirectory()) {
        if (current.depth < maxDepth) {
          queue.push({ dir: fullPath, depth: current.depth + 1 });
        }
      } else if (entry.isFile()) {
        statTargets.push(fullPath);
      }
    }

    const chunkSize = 32;
    for (let i = 0; i < statTargets.length && fileCount < maxFiles; i += chunkSize) {
      const slice = statTargets.slice(i, i + chunkSize);
      const stats = await Promise.all(
        slice.map((filePath) => fs.promises.lstat(filePath).catch(() => null)),
      );
      for (const st of stats) {
        if (!st || st.isSymbolicLink() || !st.isFile()) continue;
        sizeBytes += st.size;
        fileCount += 1;
        if (st.mtimeMs > lastModifiedMs && st.mtimeMs <= maxValidTimestamp) {
          lastModifiedMs = st.mtimeMs;
        }
      }
    }
  }

  return {
    sizeBytes,
    fileCount,
    lastModifiedMs,
    accessible,
  };
}

function buildDotNetBatchWalkerScript(maxDepth: number, maxFiles: number): string {
  return `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'SilentlyContinue'

$code = @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading.Tasks;

public static class CleanBoxFastWalker {
    public struct DirStats {
        public long SizeBytes;
        public long FileCount;
        public long LastModifiedMs;
        public bool Accessible;
    }

    public static DirStats Walk(string rootPath, int maxDepth, int maxFiles) {
        var result = new DirStats { SizeBytes = 0, FileCount = 0, LastModifiedMs = 0, Accessible = false };
        if (string.IsNullOrEmpty(rootPath) || !Directory.Exists(rootPath)) return result;

        try {
            var rootInfo = new DirectoryInfo(rootPath);
            if ((rootInfo.Attributes & FileAttributes.ReparsePoint) != 0) return result;
        } catch {
            return result;
        }

        long maxValidMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + 86400000L;
        var stack = new Stack<Tuple<string, int>>();
        stack.Push(Tuple.Create(rootPath, 0));

        while (stack.Count > 0 && result.FileCount < maxFiles) {
            var current = stack.Pop();
            try {
                var di = new DirectoryInfo(current.Item1);
                foreach (var entry in di.EnumerateFileSystemInfos()) {
                    result.Accessible = true;
                    if ((entry.Attributes & FileAttributes.ReparsePoint) != 0) continue;

                    var file = entry as FileInfo;
                    if (file != null) {
                        result.SizeBytes += file.Length;
                        result.FileCount++;
                        long ms = new DateTimeOffset(file.LastWriteTimeUtc).ToUnixTimeMilliseconds();
                        if (ms > result.LastModifiedMs && ms <= maxValidMs) {
                            result.LastModifiedMs = ms;
                        }
                        if (result.FileCount >= maxFiles) break;
                    } else if (entry is DirectoryInfo && current.Item2 < maxDepth) {
                        stack.Push(Tuple.Create(entry.FullName, current.Item2 + 1));
                    }
                }
            } catch {
                // Ignore protected subdirectories
            }
        }
        return result;
    }

    public static void WalkMany(string[] targets, int maxDepth, int maxFiles) {
        var gate = new object();
        int dop = Math.Max(2, Math.Min(6, Environment.ProcessorCount));
        Parallel.ForEach(targets, new ParallelOptions { MaxDegreeOfParallelism = dop }, (target) => {
            var st = Walk(target, maxDepth, maxFiles);
            string b64Path = Convert.ToBase64String(Encoding.UTF8.GetBytes(target));
            string line = b64Path + "|" + st.SizeBytes + "|" + st.FileCount + "|" + st.LastModifiedMs + "|" + (st.Accessible ? "1" : "0");
            lock (gate) {
                Console.WriteLine(line);
            }
        });
    }
}
'@

Add-Type -TypeDefinition $code -Language CSharp
$pathsFile = $env:CLEANBOX_PATHS_FILE
if ($pathsFile -and (Test-Path -LiteralPath $pathsFile)) {
  [string[]]$targets = @([System.IO.File]::ReadAllLines($pathsFile, [System.Text.Encoding]::UTF8) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
  if ($targets.Count -gt 0) {
    [CleanBoxFastWalker]::WalkMany($targets, ${maxDepth}, ${maxFiles})
  }
}
`.trim();
}

/**
 * Measures many directories in parallel using native Win32 enumeration via .NET on Windows
 * (reads file sizes directly from NTFS directory entries without per-file stat calls).
 */
export async function measureDirectoriesBatch(
  paths: string[],
  onItemComplete?: (done: number, total: number) => void,
  options: WalkOptions = {},
): Promise<Map<string, DirectoryWalkStats>> {
  const results = new Map<string, DirectoryWalkStats>();
  if (paths.length === 0) return results;

  const uniquePaths = Array.from(new Set(paths));

  if (process.platform !== "win32") {
    let done = 0;
    await mapWithConcurrency(uniquePaths, 6, async (dir) => {
      const st = await walkDirectoryStats(dir, options);
      results.set(dir.toLowerCase(), st);
      done += 1;
      onItemComplete?.(done, uniquePaths.length);
    });
    return results;
  }

  const maxDepth = options.maxDepth ?? 24;
  const maxFiles = options.maxFiles ?? 400_000;
  const tmpPathsFile = path.join(
    os.tmpdir(),
    `cleanbox-paths-${process.pid}-${crypto.randomUUID()}.txt`,
  );
  await fs.promises.writeFile(tmpPathsFile, uniquePaths.join("\n"), "utf8");

  const script = buildDotNetBatchWalkerScript(maxDepth, maxFiles);
  const encodedScript = Buffer.from(script, "utf16le").toString("base64");

  let succeeded = false;
  try {
    succeeded = await new Promise<boolean>((resolve) => {
      const child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodedScript],
        {
          windowsHide: true,
          env: {
            ...process.env,
            CLEANBOX_PATHS_FILE: tmpPathsFile,
          },
        },
      );

      let buffer = "";
      let doneCount = 0;

      const processLine = (rawLine: string) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return;
        const parts = trimmed.split("|");
        if (parts.length !== 5) return;
        try {
          const decodedPath = Buffer.from(parts[0], "base64").toString("utf8");
          results.set(decodedPath.toLowerCase(), {
            sizeBytes: Number(parts[1]) || 0,
            fileCount: Number(parts[2]) || 0,
            lastModifiedMs: Number(parts[3]) || 0,
            accessible: parts[4] === "1",
          });
          doneCount += 1;
          onItemComplete?.(doneCount, uniquePaths.length);
        } catch {
          // Ignore malformed output line
        }
      };

      child.stdout.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          processLine(line);
        }
      });

      child.stdout.on("end", () => {
        if (buffer.trim()) {
          processLine(buffer);
          buffer = "";
        }
      });

      child.on("error", () => resolve(false));
      child.on("close", (code) => {
        resolve(code === 0 && results.size > 0);
      });
    });
  } finally {
    await fs.promises.unlink(tmpPathsFile).catch(() => {});
  }

  if (!succeeded) {
    let done = 0;
    await mapWithConcurrency(uniquePaths, 6, async (dir) => {
      if (results.has(dir.toLowerCase())) return;
      const st = await walkDirectoryStats(dir, options);
      results.set(dir.toLowerCase(), st);
      done += 1;
      onItemComplete?.(done, uniquePaths.length);
    });
  }

  return results;
}

/**
 * Lists non-symlink subdirectories of a folder safely.
 */
export async function listImmediateSubdirs(
  parentDir: string,
): Promise<Array<{ name: string; path: string }>> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(parentDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const out: Array<{ name: string; path: string }> = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    out.push({
      name: entry.name,
      path: path.join(parentDir, entry.name),
    });
  }
  return out;
}

/**
 * Runs async tasks with a fixed concurrency cap.
 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runWorker = async () => {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) return;
      results[current] = await worker(items[current], current);
    }
  };

  const count = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}
