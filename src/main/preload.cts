import { contextBridge, ipcRenderer } from "electron";
import type {
  CleanupOutcome,
  InstalledApp,
  LeftoverCandidate,
  ScanOptions,
  ScanProgressEvent,
  ScanSummary,
  UninstallOutcome,
} from "../shared/types.js";

const api = {
  scanner: {
    getCached: (): Promise<ScanSummary | null> =>
      ipcRenderer.invoke("scanner:getCached"),
    getOptions: (): Promise<ScanOptions> =>
      ipcRenderer.invoke("scanner:getOptions"),
    saveOptions: (options: ScanOptions): Promise<ScanOptions> =>
      ipcRenderer.invoke("scanner:saveOptions", options),
    scan: (options?: ScanOptions): Promise<ScanSummary> =>
      ipcRenderer.invoke("scanner:scan", options),
    onProgress: (cb: (ev: ScanProgressEvent) => void) => {
      const listener = (_: unknown, ev: ScanProgressEvent) => cb(ev);
      ipcRenderer.on("scan:progress", listener);
      return (): void => {
        ipcRenderer.removeListener("scan:progress", listener);
      };
    },
  },
  apps: {
    uninstall: (
      app: InstalledApp,
      mode: "quiet" | "interactive",
    ): Promise<UninstallOutcome> =>
      ipcRenderer.invoke("apps:uninstall", app, mode),
    findLeftovers: (app: InstalledApp): Promise<LeftoverCandidate[]> =>
      ipcRenderer.invoke("apps:findLeftovers", app),
  },
  system: {
    openFolder: (targetPath: string): Promise<string> =>
      ipcRenderer.invoke("system:openFolder", targetPath),
    pickFolder: (): Promise<string | null> =>
      ipcRenderer.invoke("system:pickFolder"),
    trashPaths: (paths: string[]): Promise<CleanupOutcome> =>
      ipcRenderer.invoke("system:trashPaths", paths),
    copyText: (text: string): Promise<void> =>
      ipcRenderer.invoke("system:copyText", text),
  },
};

contextBridge.exposeInMainWorld("cleanbox", api);
export type CleanBoxApi = typeof api;
