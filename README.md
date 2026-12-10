<p align="center">
  <img src="build/icon.png" width="120" height="120" alt="IA For EveryOne — CleanBox" />
</p>

<h1 align="center">IA For EveryOne — CleanBox (Windows)</h1>

<p align="center">
  <strong><a href="#français">Français</a></strong> · <strong><a href="#english">English</a></strong>
</p>

---

## Français

Application Windows **100 % locale et hors ligne** permettant d’analyser les logiciels installés, de retrouver le **poids réel** et le **disque exact** lorsque les Paramètres Windows n’affichent rien, et de désinstaller proprement les applications inutiles (seul ou en lot) avec nettoyage optionnel des restes vers la Corbeille Windows.

**Aucune publicité · Aucun compte · Aucune télémétrie · Aucune connexion réseau.**

> **Signature de code :** Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/). *(Intégration prête dans [SIGNING.md](SIGNING.md) ; tant que la signature n’est pas encore active sur une release, Windows Defender SmartScreen ou Smart App Control peuvent bloquer l’exécutable non signé — il est toujours possible de lancer l’app directement depuis les sources avec `npm.cmd start`.)*

### Pourquoi CleanBox ?

Les Paramètres Windows affichent souvent une taille vide (`—`) car ils se contentent de lire la valeur `EstimatedSize` dans le Registre. CleanBox va plus loin en restant simple et transparent :

1. **Ouverture instantanée & mémo local :** sauvegarde le dernier scan localement pour afficher immédiatement vos logiciels dès l’ouverture (avec la date du scan) sans attendre un nouveau scan complet.
2. **Poids réel calculé :** retrouve automatiquement le dossier d’installation (via `InstallLocation`, `Inno Setup`, `UninstallString`, `DisplayIcon`, manifestes locaux de jeux, ou correspondance sûre dans `Program Files` / `AppData\Local\Programs`) et mesure son poids exact sur le disque + les données liées (`AppData`, `ProgramData`, `Packages` Store).
3. **Multi-sources unifiées :** programmes classiques Win32 (64/32 bits & utilisateur), installateurs MSI, applications Microsoft Store (`Appx`), et jeux locaux (**Steam**, **Epic Games / Unreal Engine**, **Riot Games**, **GOG Galaxy**, **Ubisoft Connect**, **EA App**, **Battle.net**).
4. **Badges d’aide à la décision :**
   - **Démarrage :** repère automatiquement les applications qui se lancent au démarrage de Windows (`Run` + dossier Démarrage, en lecture seule).
   - **Dossier partagé :** signale les dossiers partagés entre plusieurs logiciels (ex. suite Adobe) sans double comptage ni risque de suppression des autres apps.
   - **Statut de prudence :** *Appli standard*, *À vérifier*, *Composant système* (runtimes C++, .NET, WebView2, pilotes).
5. **Désinstallation simple ou groupée & compteur de session :**
   - Lance le désinstalleur officiel (unitaire ou en chaîne par sélection multiple), détecte les dossiers résiduels après coup et propose de les envoyer dans la **Corbeille Windows**.
   - Affiche en direct l’**Espace libéré (session)** et un onglet **Orphelins & restes**.
6. **Analyse personnalisable (« Quoi analyser ») & restes `AppData` / `ProgramData` (`v0.3.0`) :**
   - **Choix complet type CCleaner :** profils rapides (*Complet*, *Chasse aux restes*, *Inventaire applis*), cases par source (Win32/MSI, Store, Steam, Epic, Riot, GOG, Ubisoft), démarrage, calcul de taille, disques ciblés, seuil minimum réglable (`5` à `250 Mo`) et dossiers personnalisés.
   - **Orphelins `AppData\Local`, `AppData\Roaming` & `ProgramData` :** repère les gros dossiers abandonnés d'anciennes applis désinstallées avant CleanBox, avec garde-fous stricts (protège Windows, pilotes, SDK, coffres et éditeurs installés), badge d'activité `< 14 j`, exclusion en 1 clic (**Ignorer**) et mise à la Corbeille groupée.

### Commandes de développement & packaging

> Sous PowerShell Windows, utilise `npm.cmd` si l’exécution de scripts `.ps1` est restreinte.

```powershell
# Installer les dépendances
npm.cmd install

# Vérifier les types TypeScript & lancer les tests unitaires
npm.cmd run typecheck
npm.cmd test

# Compiler le backend Electron et l'interface React
npm.cmd run build

# Lancer l'application en local
npm.cmd start

# Générer les installeurs Windows (.exe / .zip) ou le package Microsoft Store (.appx) dans release/
npm.cmd run dist:win
npm.cmd run dist:store
```

### Confidentialité

- **0 requête réseau :** CleanBox ne communique avec aucun serveur externe.
- **0 pub, 0 compte :** logiciel libre sous licence MIT ([LICENSE](LICENSE)).
- Voir [PRIVACY.md](PRIVACY.md).

---

## English

A **100% local, offline** Windows application to inspect installed software, recover the **real disk size** and **exact drive** when Windows Settings shows missing info, and cleanly uninstall unwanted software (single or batch) with safe Recycle Bin leftover cleanup.

**No ads · No account · No telemetry · Zero network connections.**

> **Code Signing:** Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/). *(Ready in [SIGNING.md](SIGNING.md); until signing is enabled on a release, Windows Defender SmartScreen or Smart App Control may block the unsigned executable — you can also run directly from source via `npm.cmd start`.)*

### Features

1. **Instant Startup via Local Cache:** stores the latest scan snapshot locally so the window opens immediately with your last results and scan timestamp.
2. **Real Disk Size Measurement:** resolves install directories from Registry keys (`InstallLocation`, `Inno Setup`, `UninstallString`, `DisplayIcon`), local game launcher manifests, and safe `Program Files` / `AppData\Local\Programs` matching, then calculates actual folder size plus linked `AppData` / `ProgramData` folders.
3. **Unified Local Inventory:** Win32 (64-bit, 32-bit, per-user), MSI, Microsoft Store (`Appx`), and local game launchers (**Steam**, **Epic Games / Unreal Engine**, **Riot Games**, **GOG Galaxy**, **Ubisoft Connect**, **EA App**, **Battle.net**).
4. **Clear Decision Aids:**
   - **Startup badge:** read-only detection of apps registered to launch at Windows startup (`Run` keys & Startup folder).
   - **Shared folder badge:** highlights apps sharing a single directory (e.g. Adobe Creative Cloud) to avoid double counting and protect sibling apps during cleanup.
   - **Safety status:** *Standard app*, *Review first*, *System component* with built-in explanations.
5. **Single & Batch Uninstall + Session Freed Counter:** runs official uninstallers sequentially for multi-selected apps, merges detected leftovers, moves confirmed folders to the **Windows Recycle Bin**, and tracks total **Freed space (session)**.
6. **Custom Scan Setup & `AppData` / `ProgramData` Orphan Cleanup (`v0.3.0`):**
   - **CCleaner-style granular analyzer:** 1-click scan presets (*Full*, *Leftover Hunt*, *Apps Only*), per-source toggles (Win32/MSI, Store, Steam, Epic, Riot, GOG, Ubisoft), startup check, drive filters, custom folders picker, adjustable minimum size threshold (`5–250 MB`), and persistent allowlist exclusions.
   - **Guarded `AppData\Local`, `AppData\Roaming` & `ProgramData` detection:** surfaces heavy leftovers from long-removed software using strict allowlists for Windows, runtimes, sensitive vaults, and installed vendors/publishers, with `< 14d` activity warnings and batch Recycle Bin cleanup.

### Development & Build Commands

```powershell
npm.cmd install
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd start
npm.cmd run dist:win
npm.cmd run dist:store
```

### Privacy & License

- **Zero outbound network calls.** See [PRIVACY.md](PRIVACY.md).
- Licensed under [MIT](LICENSE).
