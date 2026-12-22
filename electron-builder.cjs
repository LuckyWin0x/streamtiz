// Fabrique l'installateur (npm run setup) → setup/Stream-entre-amis-Setup.exe
// "files" est une liste fermée : le fichier .env (clés LiveKit) n'y est pas et ne doit jamais y être.
// Où l'appli cherche ses mises à jour : le dépôt GitHub public écrit dans package.json, "depot": "compte/nom".
const { depot } = require('./package.json');
const [owner, repo] = (depot || '').split('/');

module.exports = {
  publish: process.env.MAJ_TEST ? { provider: 'generic', url: process.env.MAJ_TEST } : repo ? { provider: 'github', owner, repo, releaseType: 'release' } : null,
  appId: 'fr.stream-entre-amis.app',
  productName: 'Stream entre amis',
  directories: { output: 'setup' },
  files: ['package.json', 'dist/**', 'electron/**', 'native/cloudflared.exe', 'native/bin/out/capture.exe', '!**/.env*'],
  asar: false, // capture.exe et cloudflared.exe doivent être de vrais fichiers pour pouvoir démarrer
  npmRebuild: false,
  electronLanguages: ['fr', 'en-US'],
  win: { target: 'nsis', icon: 'electron/icon.png' },
  nsis: { oneClick: true, perMachine: false, artifactName: 'Stream-entre-amis-Setup.exe', installerLanguages: ['fr_FR'], language: '1036', shortcutName: 'Stream entre amis' },
};
