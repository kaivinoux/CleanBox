import fs from "node:fs";
import path from "node:path";
import {
  createDefaultScanOptions,
  normalizeScanOptions,
} from "../../shared/scanOptions.js";
import type { ScanOptions } from "../../shared/types.js";

/**
 * Loads user's persisted scan configuration from userData, falling back to safe defaults.
 */
export async function loadScanOptions(userDataDir: string): Promise<ScanOptions> {
  const filePath = path.join(userDataDir, "scan-options.json");
  try {
    if (!fs.existsSync(filePath)) {
      return createDefaultScanOptions();
    }
    const raw = await fs.promises.readFile(filePath, "utf8");
    return normalizeScanOptions(JSON.parse(raw));
  } catch {
    return createDefaultScanOptions();
  }
}

/**
 * Saves sanitized scan configuration locally in userData (never leaves the machine).
 */
export async function saveScanOptions(
  userDataDir: string,
  options: ScanOptions,
): Promise<ScanOptions> {
  const normalized = normalizeScanOptions(options);
  const filePath = path.join(userDataDir, "scan-options.json");
  try {
    await fs.promises.mkdir(userDataDir, { recursive: true });
    await fs.promises.writeFile(
      filePath,
      JSON.stringify(normalized, null, 2),
      "utf8",
    );
  } catch {
    // Non-fatal persistence error
  }
  return normalized;
}
