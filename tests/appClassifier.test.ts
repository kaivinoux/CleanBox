import { describe, expect, it } from "vitest";
import {
  classifyAppSafety,
  detectLauncherSourceFromRegistry,
  extractDriveLetter,
  extractExecutablePath,
  extractMsiProductCode,
  filterSharedVendorDataDirs,
  isGenericSystemDir,
  isSafeFolderMatch,
  markSharedInstallDirs,
  matchStartupEntryToApp,
  parseWindowsInstallDate,
  resolveCandidateInstallDirs,
  splitCommandLine,
} from "../src/shared/appClassifier.js";

describe("appClassifier", () => {
  it("extracts drive letters cleanly", () => {
    expect(extractDriveLetter("C:\\Program Files\\Git")).toBe("C:");
    expect(extractDriveLetter('"d:\\Games\\Cyberpunk"')).toBe("D:");
    expect(extractDriveLetter("steam://uninstall/123")).toBeNull();
  });

  it("parses Windows InstallDate formats", () => {
    expect(parseWindowsInstallDate("20261127")).toBe("2026-11-27");
    expect(parseWindowsInstallDate("2025-04-12T10:00:00Z")).toBe("2025-04-12");
    expect(parseWindowsInstallDate("invalid")).toBeNull();
  });

  it("extracts executable paths from DisplayIcon and UninstallString", () => {
    expect(
      extractExecutablePath('"C:\\Program Files\\Krita (x64)\\uninstall.exe" /S'),
    ).toBe("C:\\Program Files\\Krita (x64)\\uninstall.exe");

    expect(
      extractExecutablePath("C:\\Program Files\\Android\\Android Studio\\uninstall.exe"),
    ).toBe("C:\\Program Files\\Android\\Android Studio\\uninstall.exe");

    expect(
      extractExecutablePath("C:\\Program Files\\7-Zip\\7zFM.exe,0"),
    ).toBe("C:\\Program Files\\7-Zip\\7zFM.exe");
  });

  it("splits command lines preserving quoted paths", () => {
    expect(
      splitCommandLine('"C:\\Program Files\\App\\unins000.exe" /SILENT /NORESTART'),
    ).toEqual({
      file: "C:\\Program Files\\App\\unins000.exe",
      args: ["/SILENT", "/NORESTART"],
    });
  });

  it("extracts MSI product GUID only when msiexec is invoked", () => {
    expect(
      extractMsiProductCode("MsiExec.exe /X{12345678-1234-1234-1234-1234567890AB}"),
    ).toBe("{12345678-1234-1234-1234-1234567890AB}");
    expect(extractMsiProductCode('"C:\\App\\uninstall.exe"')).toBeNull();
  });

  it("rejects generic or protected OS folders", () => {
    expect(isGenericSystemDir("C:\\")).toBe(true);
    expect(isGenericSystemDir("C:\\Program Files")).toBe(true);
    expect(isGenericSystemDir("C:\\Windows\\System32")).toBe(true);
    expect(isGenericSystemDir("C:\\Users\\kevin\\AppData\\Local")).toBe(true);
    expect(isGenericSystemDir("C:\\Program Files\\Krita (x64)")).toBe(false);
  });

  it("resolves install directory candidates when InstallLocation is missing", () => {
    const dirs = resolveCandidateInstallDirs({
      installLocation: null,
      uninstallString: "C:\\Program Files\\Android\\Android Studio\\uninstall.exe",
      displayIcon: "C:\\Program Files\\Android\\Android Studio\\bin\\studio64.exe,0",
    });
    expect(dirs[0]).toEqual({
      dir: "C:\\Program Files\\Android\\Android Studio",
      source: "uninstall_string",
    });
  });

  it("matches folder names safely without ambiguous false positives", () => {
    expect(isSafeFolderMatch("Discord", "Discord Inc.", "Discord")).toBe(true);
    expect(isSafeFolderMatch("Krita (x64) 5.3.2", "Krita Foundation", "krita")).toBe(true);
    expect(isSafeFolderMatch("Git", "The Git Community", "Git")).toBe(false); // < 4 chars
    expect(isSafeFolderMatch("My App", "Microsoft", "Microsoft")).toBe(false); // generic
    expect(
      isSafeFolderMatch("NVIDIA FrameView SDK", "NVIDIA Corporation", "NVIDIA Corporation", false),
    ).toBe(false); // shared publisher data dir must not attach to sub-tools
  });

  it("classifies system runtimes vs caution vs standard user apps", () => {
    expect(
      classifyAppSafety(
        "Microsoft Visual C++ 2022 X64 Minimum Runtime",
        "Microsoft Corporation",
        false,
        "msi",
      ).safetyLevel,
    ).toBe("system");

    expect(
      classifyAppSafety("Git", "The Git Development Community", false, "win32").safetyLevel,
    ).toBe("caution");

    expect(
      classifyAppSafety("Krita (x64)", "Krita Foundation", false, "win32").safetyLevel,
    ).toBe("safe");
  });

  it("drops shared vendor data folders claimed by multiple sub-components", () => {
    const items = [
      { name: "NVIDIA FrameView SDK", matchedDataDirs: ["C:\\ProgramData\\NVIDIA"] },
      { name: "NVIDIA ShadowPlay", matchedDataDirs: ["C:\\ProgramData\\NVIDIA"] },
      { name: "Discord", matchedDataDirs: ["C:\\Users\\kevin\\AppData\\Roaming\\Discord"] },
    ];
    filterSharedVendorDataDirs(items);
    expect(items[0].matchedDataDirs).toEqual([]);
    expect(items[1].matchedDataDirs).toEqual([]);
    expect(items[2].matchedDataDirs).toEqual(["C:\\Users\\kevin\\AppData\\Roaming\\Discord"]);
  });

  it("marks shared install directories and matches startup entries accurately", () => {
    const apps = [
      {
        name: "Adobe Premiere Pro 2026",
        publisher: "Adobe Inc.",
        installLocation: "C:\\Program Files\\Adobe",
        isSharedInstallDir: false,
        sharedWithCount: 1,
      },
      {
        name: "Adobe Photoshop 2026",
        publisher: "Adobe Inc.",
        installLocation: "C:\\Program Files\\Adobe",
        isSharedInstallDir: false,
        sharedWithCount: 1,
      },
      {
        name: "Corsair iCUE5 Software",
        publisher: "Corsair",
        installLocation: "C:\\Program Files\\Corsair\\Corsair iCUE5 Software",
        isSharedInstallDir: false,
        sharedWithCount: 1,
      },
    ];
    markSharedInstallDirs(apps);
    expect(apps[0].isSharedInstallDir).toBe(true);
    expect(apps[0].sharedWithCount).toBe(2);
    expect(apps[2].isSharedInstallDir).toBe(false);

    const startup = [
      {
        name: "Corsair iCUE5 Software",
        command: '"C:\\Program Files\\Corsair\\Corsair iCUE5 Software\\iCUE Launcher.exe" --autorun',
        exePath: "C:\\Program Files\\Corsair\\Corsair iCUE5 Software\\iCUE Launcher.exe",
        source: "HKLM Run",
      },
    ];
    expect(matchStartupEntryToApp(apps[2], startup)?.name).toBe("Corsair iCUE5 Software");
    expect(matchStartupEntryToApp(apps[0], startup)).toBeNull();
  });

  it("detects game launcher sources from registry hints", () => {
    expect(
      detectLauncherSourceFromRegistry(
        "League of Legends",
        "Riot Games",
        '"C:\\Riot Games\\Riot Client\\RiotClientServices.exe" --uninstall-product=league_of_legends',
        "C:\\Riot Games\\League of Legends",
      ),
    ).toBe("riot");
    expect(
      detectLauncherSourceFromRegistry(
        "Epic Games Launcher",
        "Epic Games",
        "msiexec /x {123}",
        "C:\\Program Files (x86)\\Epic Games\\Launcher",
      ),
    ).toBeNull();
  });
});
