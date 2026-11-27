export type AppLanguage = "fr" | "en";

export const DEFAULT_LANGUAGE: AppLanguage = "fr";

export const SUPPORTED_LANGUAGES: Array<{ code: AppLanguage; label: string }> = [
  { code: "fr", label: "Français" },
  { code: "en", label: "English" },
];

export function normalizeLanguage(raw: string | null | undefined): AppLanguage {
  if (!raw) return DEFAULT_LANGUAGE;
  return raw.toLowerCase().startsWith("en") ? "en" : "fr";
}

export function getLocaleForLanguage(lang: AppLanguage): string {
  return lang === "en" ? "en-US" : "fr-FR";
}

export function formatBytesLocalized(bytes: number | null | undefined, lang: AppLanguage): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes) || bytes < 0) {
    return "—";
  }
  const units = lang === "en" ? ["B", "KB", "MB", "GB", "TB"] : ["o", "Ko", "Mo", "Go", "To"];
  if (bytes === 0) return `0 ${units[0]}`;
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  const digits = unitIdx === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unitIdx]}`;
}

export function formatMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

const FR_MESSAGES = {
  app: {
    title: "IA For EveryOne — CleanBox",
    subtitle: "Désinstalleur Windows 100 % local · Sans pub · Sans compte · Poids réel calculé",
    languageAria: "Langue de l’interface",
    scanBtn: "Analyser le PC",
    scanningBtn: "Analyse en cours...",
    lastScan: "Dernier scan :",
    neverScanned: "Jamais analysé",
    localBadge: "100 % Local · Hors ligne",
    close: "Fermer",
  },
  tabs: {
    apps: "Applications",
    orphans: "Dossiers lourds & portables",
    privacy: "Confidentialité",
    mobileApps: "Applis",
    mobileOrphans: "Dossiers",
    mobilePrivacy: "Privé",
  },
  stats: {
    title: "Vue d’ensemble PC",
    appsCount: "Logiciels détectés",
    totalSize: "Poids mesuré total",
    recoveredCount: "Poids retrouvés",
    recoveredHint: "sans poids dans Windows",
    orphansSize: "Portables / orphelins",
    drivesTitle: "Disques détectés",
    driveFree: "{free} libre / {total}",
    driveApps: "{count} logiciels ({size})",
  },
  filters: {
    searchPlaceholder: "Rechercher par nom, éditeur, dossier, disque...",
    allDrives: "Tous les disques",
    allSources: "Toutes sources",
    sourceWin32: "Win32 / Classique",
    sourceMsi: "MSI",
    sourceStore: "Microsoft Store",
    sourceSteam: "Jeux Steam",
    onlyRecovered: "Poids retrouvés uniquement",
    onlySafe: "Sûrs uniquement",
    showSystem: "Afficher composants système",
    sortBy: "Trier par",
    sortSizeDesc: "Poids (du plus lourd)",
    sortNameAsc: "Nom (A → Z)",
    sortDateDesc: "Installation récente",
    sortActivityOldest: "Inactifs depuis longtemps",
  },
  table: {
    app: "Logiciel",
    source: "Source",
    drive: "Disque",
    size: "Poids réel",
    activity: "Activité / Installé",
    safety: "Statut",
    actions: "Actions",
    sizeRecoveredBadge: "Retrouvé",
    sizeMeasuredBadge: "Mesuré",
    sizeEstimatedBadge: "Estimé Win",
    sizeUnknownBadge: "Inconnu",
    diskBreakdown: "Dossier : {disk} · Données : {data}",
    unknownPublisher: "Éditeur inconnu",
    openFolder: "Ouvrir le dossier",
    detailsBtn: "Détails",
    uninstallBtn: "Désinstaller",
    emptyTitle: "Aucune application ne correspond aux filtres",
    emptyBody: "Essaie de vider la recherche ou clique sur « Analyser le PC ».",
    scanningBanner: "Analyse du Registre, Store, Steam et calcul des tailles réelles...",
  },
  safety: {
    safe: "Appli standard",
    caution: "À vérifier",
    system: "Composant système",
  },
  notes: {
    note_vcredist: "Bibliothèque Microsoft C++ utilisée par de nombreux jeux et logiciels. Ne pas supprimer sans certitude.",
    note_dotnet: "Runtime .NET requis par certaines applications Windows. Éviter de supprimer si utilisé.",
    note_webview2: "Moteur navigateur intégré utilisé par de nombreuses applications Windows modernes.",
    note_windows_sdk: "Kit de développement ou pilote Windows.",
    note_graphics_runtime: "Composant graphique/audio partagé souvent requis par les jeux ou logiciels 3D.",
    note_driver: "Pilote matériel ou utilitaire constructeur. Utile au bon fonctionnement du PC.",
    note_windows_core: "Composant intégré de Windows.",
    note_dev_tool: "Outil de développement ou environnement technique.",
    note_security_net: "Logiciel réseau, VPN ou de sécurité.",
    note_ms_suite: "Application Microsoft intégrée ou suite bureautique.",
    note_store_builtin: "Application ou extension Microsoft Store préinstallée.",
    note_system_component: "Marqué comme composant système par Windows.",
  },
  details: {
    title: "Informations détaillées",
    publisher: "Éditeur",
    version: "Version",
    source: "Type / Source",
    drive: "Lecteur / Disque",
    installDir: "Dossier d’installation",
    pathSource: "Méthode de détection",
    reportedSize: "Poids déclaré par Windows",
    measuredDisk: "Poids réel du dossier",
    measuredData: "Données liées (AppData / ProgramData)",
    totalSize: "Total calculé",
    installDate: "Date d’installation",
    lastActivity: "Dernière activité fichiers (approx.)",
    uninstallCmd: "Commande de désinstallation",
    registryKey: "Clé de Registre",
    matchedDataDirs: "Dossiers de données associés",
    none: "Non renseigné",
    openFolderBtn: "Ouvrir le dossier",
    openRegBtn: "Copier clé Registre",
    uninstallInteractiveBtn: "Désinstaller",
    uninstallQuietBtn: "Désinstallation silencieuse",
    checkLeftoversBtn: "Vérifier les restes",
    leftoversTitle: "Traces / dossiers encore présents",
    noLeftovers: "Aucun reste détecté dans les dossiers associés.",
    trashSelectedBtn: "Mettre les restes à la Corbeille",
  },
  locationSources: {
    registry_install_location: "Registre Windows (InstallLocation)",
    inno_app_path: "Registre Inno Setup",
    uninstall_string: "Déduit de la commande de désinstallation",
    display_icon: "Déduit du chemin de l’icône",
    steam_manifest: "Manifeste local Steam (.acf)",
    program_files_match: "Correspondance Program Files / LocalAppData",
    appx_location: "Package Microsoft Store",
  },
  uninstallModal: {
    title: "Désinstaller {name} ?",
    warningSystem: "Attention : ce programme est classé « Composant système ». Le supprimer peut empêcher d’autres logiciels ou jeux de fonctionner.",
    warningCaution: "Vérification conseillée : cet outil peut être utilisé par d’autres logiciels ou pilotes.",
    body: "CleanBox va lancer le désinstalleur officiel du logiciel. Si Windows demande une autorisation administrateur (UAC), valide simplement la fenêtre.",
    running: "Désinstallation en cours… termine ou ferme l’assistant du logiciel pour continuer.",
    doneOk: "Désinstallation terminée.",
    doneWarn: "Le désinstalleur s’est fermé (code : {code}). Vérifie si le logiciel est encore présent.",
    leftoversFound: "{count} dossier(s) résiduel(s) encore présent(s) sur le disque ({size}) :",
    noLeftovers: "Aucun dossier résiduel détecté après désinstallation.",
    trashLeftoversBtn: "Envoyer à la Corbeille ({size})",
    keepLeftoversBtn: "Terminer sans supprimer les restes",
    cancelBtn: "Annuler",
    confirmBtn: "Lancer la désinstallation",
    confirmQuietBtn: "Désinstallation silencieuse",
  },
  orphans: {
    title: "Dossiers lourds non référencés & logiciels portables",
    subtitle: "Dossiers trouvés dans Program Files, AppData\\Local\\Programs ou vos répertoires de jeux qui ne correspondent à aucun logiciel enregistré dans Windows (anciens restes ou applications portables).",
    empty: "Aucun gros dossier orphelin détecté pour le moment.",
    openFolder: "Ouvrir",
    moveToTrash: "Corbeille",
    confirmTrash: "Envoyer le dossier « {name} » ({size}) vers la Corbeille Windows ?",
    filesCount: "{count} fichiers",
    rescannedToast: "Dossier envoyé dans la Corbeille Windows.",
  },
  privacy: {
    title: "Garantie 100 % Local & Confidentialité",
    subtitle: "Conçu sur le même principe de sobriété et de transparence que SortBox E-Mail.",
    points: [
      {
        title: "Zéro connexion réseau",
        body: "CleanBox n’envoie aucune requête sur Internet. Pas de serveur distant, pas de télémétrie, pas de suivi d’usage, pas de vérification de licence.",
      },
      {
        title: "Aucune publicité, aucun compte",
        body: "Pas de création de compte, pas de version « Pro » bridée, pas de faux diagnostics alarmistes pour vendre un abonnement.",
      },
      {
        title: "Lecture locale & Corbeille sécurisée",
        body: "L’analyse lit uniquement le Registre Windows local, vos applications Store/Steam locales et la taille réelle de vos dossiers. Les nettoyages de restes passent par la Corbeille Windows.",
      },
      {
        title: "Code source ouvert (MIT)",
        body: "Tout le code source est public sur GitHub (kaivinoux/CleanBox) et vérifiable ligne par ligne.",
      },
    ],
  },
};

export type TranslationBundle = typeof FR_MESSAGES;

const EN_MESSAGES: TranslationBundle = {
  app: {
    title: "IA For EveryOne — CleanBox",
    subtitle: "100% local Windows uninstaller · No ads · No account · Real disk size calculation",
    languageAria: "Interface language",
    scanBtn: "Scan PC",
    scanningBtn: "Scanning...",
    lastScan: "Last scan:",
    neverScanned: "Not scanned yet",
    localBadge: "100% Local · Offline",
    close: "Close",
  },
  tabs: {
    apps: "Applications",
    orphans: "Heavy & Portable Folders",
    privacy: "Privacy",
    mobileApps: "Apps",
    mobileOrphans: "Folders",
    mobilePrivacy: "Privacy",
  },
  stats: {
    title: "PC Overview",
    appsCount: "Detected apps",
    totalSize: "Total measured size",
    recoveredCount: "Recovered sizes",
    recoveredHint: "missing in Windows",
    orphansSize: "Portable / orphan",
    drivesTitle: "Detected drives",
    driveFree: "{free} free / {total}",
    driveApps: "{count} apps ({size})",
  },
  filters: {
    searchPlaceholder: "Search by name, publisher, folder, drive...",
    allDrives: "All drives",
    allSources: "All sources",
    sourceWin32: "Win32 / Classic",
    sourceMsi: "MSI",
    sourceStore: "Microsoft Store",
    sourceSteam: "Steam Games",
    onlyRecovered: "Recovered sizes only",
    onlySafe: "Safe apps only",
    showSystem: "Show system components",
    sortBy: "Sort by",
    sortSizeDesc: "Size (largest first)",
    sortNameAsc: "Name (A → Z)",
    sortDateDesc: "Recently installed",
    sortActivityOldest: "Least recently active",
  },
  table: {
    app: "Application",
    source: "Source",
    drive: "Drive",
    size: "Real size",
    activity: "Activity / Installed",
    safety: "Status",
    actions: "Actions",
    sizeRecoveredBadge: "Recovered",
    sizeMeasuredBadge: "Measured",
    sizeEstimatedBadge: "Win Estimate",
    sizeUnknownBadge: "Unknown",
    diskBreakdown: "Folder: {disk} · Data: {data}",
    unknownPublisher: "Unknown publisher",
    openFolder: "Open folder",
    detailsBtn: "Details",
    uninstallBtn: "Uninstall",
    emptyTitle: "No applications match these filters",
    emptyBody: "Try clearing your search or click \"Scan PC\".",
    scanningBanner: "Scanning Registry, Microsoft Store, Steam, and measuring real folder sizes...",
  },
  safety: {
    safe: "Standard app",
    caution: "Review first",
    system: "System component",
  },
  notes: {
    note_vcredist: "Microsoft C++ runtime shared by many games and desktop apps. Do not remove unless sure.",
    note_dotnet: ".NET Runtime required by Windows apps. Keep unless unused.",
    note_webview2: "Embedded browser runtime used by many modern Windows applications.",
    note_windows_sdk: "Windows SDK or driver package.",
    note_graphics_runtime: "Shared graphics/audio runtime often required by games and 3D software.",
    note_driver: "Hardware driver or OEM utility needed for device stability.",
    note_windows_core: "Core built-in Windows component.",
    note_dev_tool: "Developer tool or programming runtime.",
    note_security_net: "Security, VPN, or networking software.",
    note_ms_suite: "Built-in Microsoft app or productivity suite.",
    note_store_builtin: "Preinstalled Microsoft Store app or codec extension.",
    note_system_component: "Marked as a system component by Windows.",
  },
  details: {
    title: "Detailed Information",
    publisher: "Publisher",
    version: "Version",
    source: "Type / Source",
    drive: "Drive",
    installDir: "Install folder",
    pathSource: "Detection method",
    reportedSize: "Size reported by Windows",
    measuredDisk: "Actual install folder size",
    measuredData: "Linked user data (AppData / ProgramData)",
    totalSize: "Total calculated",
    installDate: "Install date",
    lastActivity: "Last file activity (approx.)",
    uninstallCmd: "Uninstall command",
    registryKey: "Registry key",
    matchedDataDirs: "Matched data folders",
    none: "Not available",
    openFolderBtn: "Open folder",
    openRegBtn: "Copy Registry key",
    uninstallInteractiveBtn: "Uninstall",
    uninstallQuietBtn: "Quiet uninstall",
    checkLeftoversBtn: "Check leftovers",
    leftoversTitle: "Remaining folders on disk",
    noLeftovers: "No leftover folders detected.",
    trashSelectedBtn: "Send leftovers to Recycle Bin",
  },
  locationSources: {
    registry_install_location: "Windows Registry (InstallLocation)",
    inno_app_path: "Inno Setup Registry key",
    uninstall_string: "Resolved from uninstall command",
    display_icon: "Resolved from icon path",
    steam_manifest: "Local Steam manifest (.acf)",
    program_files_match: "Matched in Program Files / LocalAppData",
    appx_location: "Microsoft Store package",
  },
  uninstallModal: {
    title: "Uninstall {name}?",
    warningSystem: "Warning: this entry is flagged as a System Component. Removing it may break other games or apps.",
    warningCaution: "Caution: this tool may be relied upon by other apps or hardware drivers.",
    body: "CleanBox will launch the software's official uninstaller. If Windows asks for administrator permission (UAC), confirm the prompt.",
    running: "Uninstalling… complete or close the app's uninstaller wizard to continue.",
    doneOk: "Uninstaller finished.",
    doneWarn: "Uninstaller exited with code {code}. Check whether the app is still listed.",
    leftoversFound: "{count} leftover folder(s) still remain on disk ({size}):",
    noLeftovers: "No leftover folders detected after uninstall.",
    trashLeftoversBtn: "Move to Recycle Bin ({size})",
    keepLeftoversBtn: "Finish without deleting leftovers",
    cancelBtn: "Cancel",
    confirmBtn: "Run uninstaller",
    confirmQuietBtn: "Quiet uninstall",
  },
  orphans: {
    title: "Unlisted Heavy Folders & Portable Apps",
    subtitle: "Folders inside Program Files, AppData\\Local\\Programs, or game libraries not linked to any Windows-registered software (old leftovers or portable apps).",
    empty: "No large unlisted folders detected right now.",
    openFolder: "Open",
    moveToTrash: "Recycle Bin",
    confirmTrash: "Send folder \"{name}\" ({size}) to the Windows Recycle Bin?",
    filesCount: "{count} files",
    rescannedToast: "Folder moved to Windows Recycle Bin.",
  },
  privacy: {
    title: "100% Local & Privacy Guarantee",
    subtitle: "Built with the exact same zero-telemetry philosophy as SortBox E-Mail.",
    points: [
      {
        title: "Zero network connections",
        body: "CleanBox makes no outbound internet requests. No backend servers, no analytics, no usage tracking, no license checks.",
      },
      {
        title: "No ads, no accounts",
        body: "No login required, no paywalled cleanup, and no fake scareware warnings.",
      },
      {
        title: "Local read & Recycle Bin safety",
        body: "Scans only local Windows Registry keys, local Store/Steam inventories, and local folders. Cleanup sends leftovers to the Windows Recycle Bin.",
      },
      {
        title: "Open-source (MIT)",
        body: "Every line of code is public on GitHub (kaivinoux/CleanBox) and inspectable.",
      },
    ],
  },
};

export function getMessages(lang: AppLanguage): TranslationBundle {
  return lang === "en" ? EN_MESSAGES : FR_MESSAGES;
}
