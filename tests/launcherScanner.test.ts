import { describe, expect, it } from "vitest";
import {
  parseEpicManifestItem,
  parseRiotClientInstallsJson,
} from "../src/main/scanner/launcherScanner.js";

describe("launcherScanner", () => {
  it("parses standalone Epic Games manifests and ignores host-bound plugins", () => {
    const standalone = JSON.stringify({
      DisplayName: "Unreal Engine 5.8",
      InstallLocation: "C:\\Program Files\\Epic Games\\UE_5.8",
      AppName: "UE_5.8",
      CatalogNamespace: "ue",
      CatalogItemId: "18b3b415bc434c5b974f50488360ca31",
      InstallationGuid: "B16F3470DCCCF48A1F8060D4F05AEA6E",
      HostInstallationGuid: "",
      AppVersionString: "5.8.0",
      InstallSize: 42949672960,
    });

    const parsed = parseEpicManifestItem(standalone);
    expect(parsed).not.toBeNull();
    expect(parsed?.displayName).toBe("Unreal Engine 5.8");
    expect(parsed?.installSizeBytes).toBe(42949672960);
    expect(parsed?.uninstallUri).toContain("com.epicgames.launcher://apps/ue%3A");

    const plugin = JSON.stringify({
      DisplayName: "Fab UE Plugin",
      InstallLocation: "C:\\Program Files\\Epic Games\\UE_5.8",
      HostInstallationGuid: "B16F3470DCCCF48A1F8060D4F05AEA6E",
    });
    expect(parseEpicManifestItem(plugin)).toBeNull();
  });

  it("parses RiotClientInstalls.json entries cleanly", () => {
    const raw = JSON.stringify({
      associated_client: {
        "C:/Riot Games/League of Legends/": "C:/Riot Games/Riot Client/RiotClientServices.exe",
      },
    });
    const list = parseRiotClientInstallsJson(raw);
    expect(list).toEqual([
      {
        id: "league_of_legends",
        displayName: "League of Legends",
        installLocation: "C:\\Riot Games\\League of Legends",
        clientExePath: "C:\\Riot Games\\Riot Client\\RiotClientServices.exe",
      },
    ]);
  });
});
