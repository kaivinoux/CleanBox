import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { shell } from "electron";
import {
  extractMsiProductCode,
  isGenericSystemDir,
  normalizeWinPath,
  splitCommandLine,
} from "../../shared/appClassifier.js";
import type {
  CleanupOutcome,
  InstalledApp,
  LeftoverCandidate,
  UninstallOutcome,
} from "../../shared/types.js";
import { walkDirectoryStats } from "../scanner/sizeWalker.js";

const execFileAsync = promisify(execFile);

function encodePowerShellScript(script: string): string {
  return Buffer.from(script, "utf16le").toString("base64");
}

function escapePwshSingleQuoted(value: string): string {
  return value.replace(/'/g, "''");
}

function getProtectedBaseDirs(): string[] {
  return [
    process.env.ProgramFiles || "C:\\Program Files",
    process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
    process.env.LOCALAPPDATA || "",
    process.env.APPDATA || "",
    process.env.ProgramData || "C:\\ProgramData",
    process.env.LOCALAPPDATA
      ? path.win32.join(process.env.LOCALAPPDATA, "Programs")
      : "",
  ].filter(Boolean);
}

function isAllowedLauncherUninstallUri(raw: string): boolean {
  return (
    /^steam:\/\/uninstall\/\d+$/i.test(raw) ||
    /^com\.epicgames\.launcher:\/\/apps\/[A-Za-z0-9%_.:-]+\?action=uninstall$/i.test(raw) ||
    /^(uplay|upc):\/\/uninstall\/\d+$/i.test(raw)
  );
}

/**
 * Checks whether known install & data directories for an app still exist on disk.
 * Never flags a shared install directory used by sibling apps (e.g., C:\Program Files\Adobe).
 */
export async function findLeftoversForApp(
  app: InstalledApp,
): Promise<LeftoverCandidate[]> {
  const protectedDirs = getProtectedBaseDirs();
  const candidates: Array<{
    path: string;
    kind: LeftoverCandidate["kind"];
  }> = [];

  if (
    app.installLocation &&
    !app.isSharedInstallDir &&
    !isGenericSystemDir(app.installLocation, protectedDirs)
  ) {
    candidates.push({ path: app.installLocation, kind: "install_dir" });
  }

  const roamingRoot = normalizeWinPath(process.env.APPDATA || "");
  const localRoot = normalizeWinPath(process.env.LOCALAPPDATA || "");
  const progDataRoot = normalizeWinPath(process.env.ProgramData || "C:\\ProgramData");

  for (const dataDir of app.matchedDataDirs) {
    if (isGenericSystemDir(dataDir, protectedDirs)) continue;
    const norm = normalizeWinPath(dataDir);
    let kind: LeftoverCandidate["kind"] = "appdata_local";
    if (roamingRoot && norm.startsWith(roamingRoot)) kind = "appdata_roaming";
    else if (localRoot && norm.startsWith(localRoot)) kind = "appdata_local";
    else if (progDataRoot && norm.startsWith(progDataRoot)) kind = "programdata";
    candidates.push({ path: dataDir, kind });
  }

  const out: LeftoverCandidate[] = [];
  const seen = new Set<string>();

  for (const item of candidates) {
    const norm = normalizeWinPath(item.path);
    if (seen.has(norm)) continue;
    seen.add(norm);
    if (!fs.existsSync(item.path)) continue;
    const stats = await walkDirectoryStats(item.path, { maxFiles: 50_000 });
    out.push({
      path: item.path,
      kind: item.kind,
      sizeBytes: stats.sizeBytes,
      exists: true,
    });
  }

  return out;
}

async function computeFreedByUninstaller(
  app: InstalledApp,
  leftovers: LeftoverCandidate[],
): Promise<number> {
  if (app.isSharedInstallDir || !app.diskSizeBytes) return 0;
  const remainingInstall = leftovers.find((l) => l.kind === "install_dir");
  const remainingBytes = remainingInstall ? remainingInstall.sizeBytes : 0;
  return Math.max(0, app.diskSizeBytes - remainingBytes);
}

async function runStartProcess(
  filePath: string,
  args: string[],
): Promise<{ ok: boolean; exitCode: number | null; message: string }> {
  const argsList =
    args.length > 0
      ? `@(${args.map((a) => `'${escapePwshSingleQuoted(a)}'`).join(", ")})`
      : "@()";

  const script = `
$ErrorActionPreference = 'Stop'
$argArray = ${argsList}
if ($argArray.Count -gt 0) {
  $proc = Start-Process -FilePath '${escapePwshSingleQuoted(filePath)}' -ArgumentList $argArray -Wait -PassThru
} else {
  $proc = Start-Process -FilePath '${escapePwshSingleQuoted(filePath)}' -Wait -PassThru
}
Write-Output $proc.ExitCode
`.trim();

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodePowerShellScript(script)],
      { windowsHide: true, timeout: 15 * 60 * 1000 },
    );
    const code = Number.parseInt(stdout.trim(), 10);
    const exitCode = Number.isFinite(code) ? code : 0;
    return {
      ok: exitCode === 0 || exitCode === 3010,
      exitCode,
      message: exitCode === 0 ? "Completed" : `Exited with code ${exitCode}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, exitCode: null, message: msg };
  }
}

/**
 * Executes an application's official Windows uninstaller safely and reports remaining leftovers.
 */
export async function uninstallApplication(
  app: InstalledApp,
  requestedMode: "quiet" | "interactive",
): Promise<UninstallOutcome> {
  if (!app.canUninstall) {
    return {
      ok: false,
      appId: app.id,
      appName: app.name,
      mode: requestedMode,
      exitCode: null,
      message: "This application cannot be uninstalled automatically.",
      leftovers: [],
      freedByUninstallerBytes: 0,
    };
  }

  // 1. Microsoft Store / Appx
  if (app.source === "store" && app.appxFullName) {
    const script = `
$ErrorActionPreference = 'Stop'
Remove-AppxPackage -Package '${escapePwshSingleQuoted(app.appxFullName)}'
`.trim();
    try {
      await execFileAsync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodePowerShellScript(script)],
        { windowsHide: true, timeout: 5 * 60 * 1000 },
      );
      const leftovers = await findLeftoversForApp(app);
      const freedByUninstallerBytes = await computeFreedByUninstaller(app, leftovers);
      return {
        ok: true,
        appId: app.id,
        appName: app.name,
        mode: "store",
        exitCode: 0,
        message: "Microsoft Store package removed.",
        leftovers,
        freedByUninstallerBytes,
      };
    } catch (err) {
      return {
        ok: false,
        appId: app.id,
        appName: app.name,
        mode: "store",
        exitCode: null,
        message: err instanceof Error ? err.message : String(err),
        leftovers: [],
        freedByUninstallerBytes: 0,
      };
    }
  }

  // 2. Game launcher protocol URIs (Steam, Epic Games, Ubisoft)
  if (app.uninstallString && isAllowedLauncherUninstallUri(app.uninstallString.trim())) {
    await shell.openExternal(app.uninstallString.trim());
    return {
      ok: true,
      appId: app.id,
      appName: app.name,
      mode: "launcher",
      exitCode: 0,
      message: "Launcher uninstall prompt opened in game client.",
      leftovers: [],
      freedByUninstallerBytes: 0,
    };
  }

  // 3. MSI product
  const msiGuid = extractMsiProductCode(app.uninstallString);
  if (msiGuid) {
    const args =
      requestedMode === "quiet" ? ["/x", msiGuid, "/qn", "/norestart"] : ["/x", msiGuid];
    const res = await runStartProcess("msiexec.exe", args);
    const leftovers = res.ok ? await findLeftoversForApp(app) : [];
    const freedByUninstallerBytes = res.ok
      ? await computeFreedByUninstaller(app, leftovers)
      : 0;
    return {
      ok: res.ok,
      appId: app.id,
      appName: app.name,
      mode: requestedMode,
      exitCode: res.exitCode,
      message: res.message,
      leftovers,
      freedByUninstallerBytes,
    };
  }

  // 4. Win32 executable uninstaller
  const useQuiet = requestedMode === "quiet" && Boolean(app.quietUninstallString);
  const rawCmd = useQuiet ? app.quietUninstallString! : app.uninstallString;
  if (!rawCmd) {
    return {
      ok: false,
      appId: app.id,
      appName: app.name,
      mode: requestedMode,
      exitCode: null,
      message: "No uninstall command found.",
      leftovers: [],
      freedByUninstallerBytes: 0,
    };
  }

  const parsed = splitCommandLine(rawCmd);
  if (!parsed) {
    return {
      ok: false,
      appId: app.id,
      appName: app.name,
      mode: requestedMode,
      exitCode: null,
      message: "Unable to parse uninstall command.",
      leftovers: [],
      freedByUninstallerBytes: 0,
    };
  }

  const res = await runStartProcess(parsed.file, parsed.args);
  const leftovers = res.ok ? await findLeftoversForApp(app) : [];
  const freedByUninstallerBytes = res.ok
    ? await computeFreedByUninstaller(app, leftovers)
    : 0;

  return {
    ok: res.ok,
    appId: app.id,
    appName: app.name,
    mode: useQuiet ? "quiet" : "interactive",
    exitCode: res.exitCode,
    message: res.message,
    leftovers,
    freedByUninstallerBytes,
  };
}

/**
 * Safely moves validated leftover or orphan folders to the Windows Recycle Bin.
 */
export async function trashValidatedPaths(paths: string[]): Promise<CleanupOutcome> {
  const protectedDirs = getProtectedBaseDirs();
  const trashed: string[] = [];
  const failed: Array<{ path: string; error: string }> = [];
  let freedBytes = 0;

  for (const target of paths) {
    if (!target || isGenericSystemDir(target, protectedDirs)) {
      failed.push({ path: target, error: "Protected system path cannot be deleted." });
      continue;
    }
    if (!fs.existsSync(target)) {
      continue;
    }

    try {
      const stats = await walkDirectoryStats(target, { maxFiles: 50_000 });
      await shell.trashItem(target);
      trashed.push(target);
      freedBytes += stats.sizeBytes;
    } catch (err) {
      failed.push({
        path: target,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { trashed, failed, freedBytes };
}
