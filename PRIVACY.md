# Privacy Policy — IA For EveryOne — CleanBox

**Last updated:** November 27, 2026

`IA For EveryOne — CleanBox` is an open-source, **100% offline and local** Windows desktop application. **The project and its maintainer do not operate any backend servers, never require an account, never display ads, and never collect, store, track, or transmit any user data.**

## 1. Zero Network Connections

`IA For EveryOne — CleanBox` makes **zero outbound network requests**:
- No telemetry, no analytics, no crash reporting, no usage tracking.
- No account creation, no license server, no advertising SDKs.
- No automatic update checks or background external requests.

## 2. Local Read & Write Operations Only

All scans run strictly locally on your Windows machine:
- **Read-only inspection:** reads Windows Registry Uninstall entries (`HKLM` / `HKCU`), local `Get-AppxPackage` inventory, local Steam `appmanifest_*.acf` / `libraryfolders.vdf` files (if present), and local directory sizes (`Program Files`, `AppData`, `ProgramData`, and installed app folders).
- **User-triggered actions only:** runs an application's official uninstaller or moves confirmed leftover/orphan folders to the **Windows Recycle Bin** only when you explicitly click and confirm.
- **UI preferences:** stores only your selected UI language (`fr` / `en`) in local Electron renderer storage.

## 3. Source Code Transparency

Because the software is MIT-licensed and open source, every line of code can be audited directly at:
https://github.com/kaivinoux/CleanBox
