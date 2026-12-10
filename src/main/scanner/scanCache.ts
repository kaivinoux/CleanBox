import fs from "node:fs";
import path from "node:path";
import { normalizeScanOptions } from "../../shared/scanOptions.js";
import type { OrphanFolder, ScanSummary } from "../../shared/types.js";

function normalizeCachedOrphan(raw: Partial<OrphanFolder>): OrphanFolder {
  const category = raw.category ?? "program_files";
  const confidence = raw.confidence ?? "high";
  const recentlyActive = Boolean(raw.recentlyActive);
  const reasonKey = raw.reasonKey ?? "unlisted_program";
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? ""),
    path: String(raw.path ?? ""),
    drive: String(raw.drive ?? ""),
    parentLabel: String(raw.parentLabel ?? ""),
    category,
    confidence,
    recentlyActive,
    reasonKey,
    sizeBytes: Number(raw.sizeBytes ?? 0),
    fileCount: Number(raw.fileCount ?? 0),
    lastModifiedIso: raw.lastModifiedIso ?? null,
  };
}

/**
 * Reads the last saved local scan snapshot from userData so CleanBox opens instantly.
 */
export async function loadCachedScan(userDataDir: string): Promise<ScanSummary | null> {
  const cachePath = path.join(userDataDir, "last-scan.json");
  try {
    if (!fs.existsSync(cachePath)) return null;
    const raw = await fs.promises.readFile(cachePath, "utf8");
    const parsed = JSON.parse(raw) as ScanSummary;
    if (!parsed || !Array.isArray(parsed.apps) || !Array.isArray(parsed.drives)) {
      return null;
    }
    return {
      ...parsed,
      orphans: Array.isArray(parsed.orphans)
        ? parsed.orphans.map((o) => normalizeCachedOrphan(o))
        : [],
      appliedOptions: parsed.appliedOptions
        ? normalizeScanOptions(parsed.appliedOptions)
        : undefined,
      fromCache: true,
    };
  } catch {
    return null;
  }
}

/**
 * Persists the latest scan snapshot locally (never leaves the user's machine).
 */
export async function saveCachedScan(
  userDataDir: string,
  summary: ScanSummary,
): Promise<void> {
  const cachePath = path.join(userDataDir, "last-scan.json");
  try {
    await fs.promises.mkdir(userDataDir, { recursive: true });
    const payload: ScanSummary = {
      ...summary,
      fromCache: false,
    };
    await fs.promises.writeFile(cachePath, JSON.stringify(payload), "utf8");
  } catch {
    // Non-fatal cache write failure
  }
}
