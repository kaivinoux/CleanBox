import { describe, expect, it } from "vitest";
import {
  formatBytesLocalized,
  formatMessage,
  getMessages,
  normalizeLanguage,
} from "../src/shared/i18n.js";

describe("i18n", () => {
  it("normalizes supported languages with French default", () => {
    expect(normalizeLanguage(undefined)).toBe("fr");
    expect(normalizeLanguage("en-US")).toBe("en");
    expect(normalizeLanguage("fr-FR")).toBe("fr");
  });

  it("formats localized sizes accurately", () => {
    expect(formatBytesLocalized(null, "fr")).toBe("—");
    expect(formatBytesLocalized(1024, "fr")).toBe("1.00 Ko");
    expect(formatBytesLocalized(1024, "en")).toBe("1.00 KB");
    expect(formatBytesLocalized(2 * 1024 * 1024 * 1024, "fr")).toBe("2.00 Go");
  });

  it("keeps FR and EN message keys consistent", () => {
    const fr = getMessages("fr");
    const en = getMessages("en");
    expect(Object.keys(fr)).toEqual(Object.keys(en));
    expect(Object.keys(fr.notes)).toEqual(Object.keys(en.notes));
    expect(Object.keys(fr.batch)).toEqual(Object.keys(en.batch));
    expect(Object.keys(fr.locationSources)).toEqual(Object.keys(en.locationSources));
    expect(Object.keys(fr.orphans)).toEqual(Object.keys(en.orphans));
    expect(Object.keys(fr.orphans.categories)).toEqual(Object.keys(en.orphans.categories));
    expect(Object.keys(fr.orphans.reasons)).toEqual(Object.keys(en.orphans.reasons));
    expect(Object.keys(fr.scanConfig)).toEqual(Object.keys(en.scanConfig));
    expect(Object.keys(fr.scanConfig.presets)).toEqual(Object.keys(en.scanConfig.presets));
    expect(formatMessage(fr.uninstallModal.title, { name: "Krita" })).toBe(
      "Désinstaller Krita ?",
    );
  });
});
