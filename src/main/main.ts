import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from "electron";
import type { InstalledApp, ScanOptions, ScanProgressEvent } from "../shared/types.js";
import { loadCachedScan, saveCachedScan } from "./scanner/scanCache.js";
import { loadScanOptions, saveScanOptions } from "./scanner/scanOptionsStore.js";
import { scanWindowsPc } from "./scanner/windowsScanner.js";
import {
  findLeftoversForApp,
  trashValidatedPaths,
  uninstallApplication,
} from "./uninstaller/uninstallerService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;

function sendToUi(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow(): void {
  const iconPath = path.join(__dirname, "../../build/icon.png");
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "IA For EveryOne — CleanBox",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: "#020617",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, "../../dist/index.html"));
  }
}

async function boot(): Promise<void> {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }

  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  await app.whenReady();
  const userDataDir = app.getPath("userData");

  ipcMain.handle("scanner:getCached", async () => {
    return loadCachedScan(userDataDir);
  });

  ipcMain.handle("scanner:getOptions", async () => {
    return loadScanOptions(userDataDir);
  });

  ipcMain.handle("scanner:saveOptions", async (_, options: ScanOptions) => {
    return saveScanOptions(userDataDir, options);
  });

  ipcMain.handle("scanner:scan", async (_, providedOptions?: ScanOptions) => {
    const activeOptions = providedOptions
      ? await saveScanOptions(userDataDir, providedOptions)
      : await loadScanOptions(userDataDir);
    const summary = await scanWindowsPc((ev: ScanProgressEvent) => {
      sendToUi("scan:progress", ev);
    }, activeOptions);
    await saveCachedScan(userDataDir, summary);
    return summary;
  });

  ipcMain.handle("system:pickFolder", async () => {
    const res = mainWindow
      ? await dialog.showOpenDialog(mainWindow, {
          properties: ["openDirectory"],
        })
      : await dialog.showOpenDialog({
          properties: ["openDirectory"],
        });
    if (res.canceled || res.filePaths.length === 0) {
      return null;
    }
    return res.filePaths[0];
  });

  ipcMain.handle(
    "apps:uninstall",
    async (_, targetApp: InstalledApp, mode: "quiet" | "interactive") => {
      return uninstallApplication(targetApp, mode);
    },
  );

  ipcMain.handle("apps:findLeftovers", async (_, targetApp: InstalledApp) => {
    return findLeftoversForApp(targetApp);
  });

  ipcMain.handle("system:openFolder", async (_, targetPath: string) => {
    if (!targetPath || !fs.existsSync(targetPath)) {
      return "Folder does not exist on disk.";
    }
    return shell.openPath(targetPath);
  });

  ipcMain.handle("system:trashPaths", async (_, paths: string[]) => {
    return trashValidatedPaths(paths);
  });

  ipcMain.handle("system:copyText", async (_, text: string) => {
    clipboard.writeText(String(text || ""));
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

boot().catch((err) => {
  console.error("Failed to boot CleanBox:", err);
  app.quit();
});
