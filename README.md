<p align="center">
  <img src="build/icon.png" width="120" height="120" alt="IA For EveryOne — CleanBox" />
</p>

<h1 align="center">IA For EveryOne — CleanBox (Windows)</h1>

<p align="center">
  <strong><a href="#français">Français</a></strong> · <strong><a href="#english">English</a></strong>
</p>

---

## Français

Application Windows **100 % locale et hors ligne** permettant d’analyser les logiciels installés, de retrouver le **poids réel** et le **disque exact** lorsque les Paramètres Windows n’affichent rien, et de désinstaller proprement les applications inutiles avec nettoyage optionnel des restes vers la Corbeille Windows.

**Aucune publicité · Aucun compte · Aucune télémétrie · Aucune connexion réseau.**

### Pourquoi CleanBox ?

Les Paramètres Windows affichent souvent une taille vide (`—`) car ils se contentent de lire la valeur `EstimatedSize` dans le Registre. CleanBox va plus loin en restant simple et transparent :

1. **Poids réel calculé :** retrouve automatiquement le dossier d’installation (via `InstallLocation`, `Inno Setup`, `UninstallString`, `DisplayIcon`, manifestes locaux Steam `.acf`, ou correspondance sûre dans `Program Files` / `AppData\Local\Programs`) et mesure son poids exact sur le disque + les données liées (`AppData`, `ProgramData`, `Packages` Store).
2. **Multi-sources unifiées :** programmes classiques Win32 (64/32 bits & utilisateur), installateurs MSI, applications Microsoft Store (`Appx`), et jeux Steam locaux.
3. **Informations utiles pour décider :**
   - Disque exact (`C:`, `D:`, ...) et filtre par lecteur.
   - Statut de prudence (*Appli standard*, *À vérifier*, *Composant système* avec explication claire pour les runtimes C++, .NET, WebView2, pilotes).
   - Estimation de dernière activité basée sur les fichiers locaux.
4. **Désinstallation & nettoyage sécurisé :**
   - Lance le désinstalleur officiel (mode standard ou silencieux quand disponible).
   - Détecte les dossiers résiduels après désinstallation et propose de les envoyer dans la **Corbeille Windows** (récupérable).
   - Onglet **Dossiers lourds & portables** pour repérer les gros dossiers non référencés (`>= 25 Mo`).

### Commandes de développement & packaging

> Sous PowerShell Windows, utilise `npm.cmd` si l’exécution de scripts `.ps1` est restreinte.

```powershell
# Installer les dépendances
npm.cmd install

# Lancer les tests unitaires
npm.cmd test

# Compiler le backend Electron et l'interface React
npm.cmd run build

# Lancer l'application en local
npm.cmd start

# Générer le package Windows (.zip) dans release/
npm.cmd run dist:win
```

### Confidentialité

- **0 requête réseau :** CleanBox ne communique avec aucun serveur externe.
- **0 pub, 0 compte :** logiciel libre sous licence MIT ([LICENSE](LICENSE)).
- Voir [PRIVACY.md](PRIVACY.md).

---

## English

A **100% local, offline** Windows application to inspect installed software, recover the **real disk size** and **exact drive** when Windows Settings shows missing info, and cleanly uninstall unwanted software with safe Recycle Bin leftover cleanup.

**No ads · No account · No telemetry · Zero network connections.**

### Features

1. **Real Disk Size Measurement:** automatically resolves install directories from Registry keys (`InstallLocation`, `Inno Setup`, `UninstallString`, `DisplayIcon`), local Steam `.acf` manifests, and safe `Program Files` / `AppData\Local\Programs` matching, then calculates actual folder size plus linked `AppData` / `ProgramData` folders.
2. **Unified Local Inventory:** Win32 (64-bit, 32-bit, per-user), MSI, Microsoft Store (`Appx`), and local Steam games.
3. **Clear Decision Aids:** drive filtering (`C:`, `D:`, ...), safety classification (*Standard app*, *Review first*, *System component* with built-in explanations for VC++ runtimes, .NET, WebView2, drivers), and approximate last file activity.
4. **Safe Uninstall & Leftover Cleanup:** runs the official uninstaller (interactive or quiet when supported), detects leftover folders afterwards, and moves confirmed leftovers—or large unlisted/portable folders (`>= 25 MB`)—to the **Windows Recycle Bin**.

### Development & Build Commands

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd start
npm.cmd run dist:win
```

### Privacy & License

- **Zero outbound network calls.** See [PRIVACY.md](PRIVACY.md).
- Licensed under [MIT](LICENSE).
