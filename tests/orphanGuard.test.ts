import { describe, expect, it } from "vitest";
import {
  buildInstalledAppFingerprints,
  classifyOrphanConfidence,
  evaluateOrphanCandidatePath,
  isFolderRecentlyActive,
  isPathExcluded,
} from "../src/shared/orphanGuard.js";

describe("orphanGuard", () => {
  it("protects OS infrastructure, vaults, and installed app vendors across AppData and ProgramData", () => {
    const fingerprints = buildInstalledAppFingerprints([
      {
        name: "NVIDIA FrameView SDK",
        publisher: "NVIDIA Corporation",
        installLocation: "C:\\Program Files\\NVIDIA Corporation\\FrameViewSDK",
      },
      {
        name: "Discord",
        publisher: "Discord Inc.",
        installLocation: "C:\\Users\\kevin\\AppData\\Local\\Discord",
        matchedDataDirs: ["C:\\Users\\kevin\\AppData\\Roaming\\discord"],
      },
      {
        name: "Adobe Premiere Pro 2026",
        publisher: "Adobe Inc.",
        installLocation: "C:\\Program Files\\Adobe",
      },
    ]);

    const guardedPaths = [
      {
        name: "Microsoft",
        fullPath: "C:\\Users\\kevin\\AppData\\Local\\Microsoft",
        category: "appdata_local" as const,
      },
      {
        name: "Packages",
        fullPath: "C:\\Users\\kevin\\AppData\\Local\\Packages",
        category: "appdata_local" as const,
      },
      {
        name: "Temp",
        fullPath: "C:\\Users\\kevin\\AppData\\Local\\Temp",
        category: "appdata_local" as const,
      },
      {
        name: "ssh",
        fullPath: "C:\\Users\\kevin\\AppData\\Roaming\\ssh",
        category: "appdata_roaming" as const,
      },
      {
        name: "ia-for-everyone-cleanbox",
        fullPath: "C:\\Users\\kevin\\AppData\\Roaming\\ia-for-everyone-cleanbox",
        category: "appdata_roaming" as const,
      },
      {
        name: "NVIDIA",
        fullPath: "C:\\ProgramData\\NVIDIA",
        category: "programdata" as const,
      },
      {
        name: "Adobe",
        fullPath: "C:\\ProgramData\\Adobe",
        category: "programdata" as const,
      },
      {
        name: "discord",
        fullPath: "C:\\Users\\kevin\\AppData\\Roaming\\discord",
        category: "appdata_roaming" as const,
      },
      {
        name: "discord-updater",
        fullPath: "C:\\Users\\kevin\\AppData\\Local\\discord-updater",
        category: "appdata_local" as const,
      },
    ];

    for (const item of guardedPaths) {
      expect(
        evaluateOrphanCandidatePath({
          ...item,
          fingerprints,
          excludedPaths: [],
        }).allowed,
      ).toBe(false);
    }
  });

  it("detects genuinely orphaned AppData and ProgramData folders from uninstalled apps", () => {
    const fingerprints = buildInstalledAppFingerprints([
      {
        name: "Krita (x64)",
        publisher: "Krita Foundation",
        installLocation: "C:\\Program Files\\Krita (x64)",
      },
    ]);

    expect(
      evaluateOrphanCandidatePath({
        name: "Spotify",
        fullPath: "C:\\Users\\kevin\\AppData\\Roaming\\Spotify",
        category: "appdata_roaming",
        fingerprints,
        excludedPaths: [],
      }).allowed,
    ).toBe(true);

    expect(
      evaluateOrphanCandidatePath({
        name: "BlueStacks_nxt",
        fullPath: "C:\\ProgramData\\BlueStacks_nxt",
        category: "programdata",
        fingerprints,
        excludedPaths: [],
      }).allowed,
    ).toBe(true);

    expect(
      evaluateOrphanCandidatePath({
        name: "Spotify",
        fullPath: "C:\\Users\\kevin\\AppData\\Roaming\\Spotify",
        category: "appdata_roaming",
        fingerprints,
        excludedPaths: ["C:\\Users\\kevin\\AppData\\Roaming\\Spotify"],
      }).allowed,
    ).toBe(false);
  });

  it("respects exclusions and classifies confidence based on scope and recency", () => {
    expect(
      isPathExcluded("C:\\Users\\kevin\\AppData\\Roaming\\Spotify", [
        "c:/users/kevin/appdata/roaming/spotify/",
      ]),
    ).toBe(true);
    expect(
      isPathExcluded("D:\\Portables\\MyTool\\sub", ["D:\\Portables\\MyTool"]),
    ).toBe(true);

    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(isFolderRecentlyActive(now - 3 * 86_400_000, now)).toBe(true);
    expect(isFolderRecentlyActive(now - 30 * 86_400_000, now)).toBe(false);

    expect(classifyOrphanConfidence("program_files", false)).toBe("high");
    expect(classifyOrphanConfidence("program_files", true)).toBe("review");
    expect(classifyOrphanConfidence("appdata_roaming", false)).toBe("review");
    expect(classifyOrphanConfidence("programdata", false)).toBe("review");
  });
});
