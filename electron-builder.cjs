// Fabrique l'installateur (npm run setup) → setup/Streamtiz-Setup.exe
// "files" est une liste fermée : le fichier .env (clés LiveKit) n'y est pas et ne doit jamais y être.
// Où l'appli cherche ses mises à jour : le dépôt GitHub public écrit dans package.json, "depot": "compte/nom".
const { depot } = require('./package.json');
const [owner, repo] = (depot || '').split('/');

module.exports = {
  publish: process.env.MAJ_TEST ? { provider: 'generic', url: process.env.MAJ_TEST } : repo ? { provider: 'github', owner, repo, releaseType: 'release' } : null,
  appId: 'fr.stream-entre-amis.app',
  productName: 'Streamtiz',
  // Numéro et copyright fixes DANS Streamtiz.exe : le fichier reste identique tant qu'Electron ne change pas,
  // et l'antivirus ne le revoit pas comme inconnu à chaque mise à jour. La vraie version vient de package.json.
  copyright: 'Streamtiz',
  extraMetadata: { shortVersion: '1.0.0', shortVersionWindows: '1.0.0.0' },
  directories: { output: 'setup' },
  files: ['package.json', 'dist/**', 'electron/**', 'native/cloudflared.exe', 'native/bin/out/capture.exe', '!**/.env*'],
  asar: false, // capture.exe et cloudflared.exe doivent être de vrais fichiers pour pouvoir démarrer
  npmRebuild: false,
  electronLanguages: ['fr', 'en-US'],
  win: { target: 'nsis', icon: 'electron/icon.png' },
  // La fenêtre du setup est dessinée dans installeur/ ; les mises à jour, elles, restent invisibles.
  nsis: { oneClick: false, perMachine: false, include: 'installeur/installer.nsh', warningsAsErrors: false, artifactName: 'Streamtiz-Setup.exe', installerLanguages: ['fr_FR'], language: '1036', shortcutName: 'Streamtiz' },
};
