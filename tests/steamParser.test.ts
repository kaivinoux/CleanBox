import { describe, expect, it } from "vitest";
import {
  parseSteamAppManifestAcf,
  parseSteamLibraryFoldersVdf,
} from "../src/main/scanner/steamParser.js";

describe("steamParser", () => {
  it("parses libraryfolders.vdf paths", () => {
    const sample = `
"libraryfolders"
{
  "0"
  {
    "path"    "C:\\\\Program Files (x86)\\\\Steam"
  }
  "1"
  {
    "path"    "D:\\\\SteamLibrary"
  }
}
`;
    expect(parseSteamLibraryFoldersVdf(sample)).toEqual([
      "C:\\Program Files (x86)\\Steam",
      "D:\\SteamLibrary",
    ]);
  });

  it("parses appmanifest_*.acf metadata", () => {
    const acf = `
"AppState"
{
  "appid"       "1091500"
  "name"        "Cyberpunk 2077"
  "installdir"  "Cyberpunk 2077"
  "SizeOnDisk"  "74238050304"
  "LastUpdated" "1760000000"
}
`;
    const parsed = parseSteamAppManifestAcf(acf, "D:\\SteamLibrary");
    expect(parsed).not.toBeNull();
    expect(parsed?.appId).toBe("1091500");
    expect(parsed?.name).toBe("Cyberpunk 2077");
    expect(parsed?.installDir).toBe("D:\\SteamLibrary\\steamapps\\common\\Cyberpunk 2077");
    expect(parsed?.sizeOnDiskBytes).toBe(74238050304);
    expect(parsed?.lastUpdatedIso).toContain("2025-");
  });
});
