# Stream entre amis

Appli de bureau (Electron + React) pour streamer ton écran **et le son de ton PC** à tes amis, avec peu de latence, grâce à WebRTC et LiveKit.

## Démarrer

1. Crée un compte gratuit sur https://cloud.livekit.io et un projet.
2. Copie `.env.example` en `.env` et remplis `LIVEKIT_URL`, `LIVEKIT_API_KEY` et `LIVEKIT_API_SECRET`.
3. Lance l'appli :
   - `npm run dev` : mode développement (l'interface se recharge à chaque modification)
   - `npm start` : compile puis lance

## Utilisation

- **Streamer** : choisis un écran ou une fenêtre, une qualité, puis « Passer en direct ».
- **Inviter** : si `native/cloudflared.exe` est présent, un seul lien pour tout le groupe est copié dès le passage en direct (à coller dans Discord ; il meurt à la fin du live). Sinon, un lien par ami.
- **Relier Discord** (bulle en bas à gauche) : colle l'URL d'un webhook, le lien de chaque live part alors tout seul dans le salon. L'URL est chiffrée par Windows (`electron/discord.cjs`).
- **Discord** : les voix de Discord ne sont pas envoyées dans le son du stream, pour éviter l'écho.

## Organisation du code

| Fichier | Rôle |
|---|---|
| `electron/main.cjs` | Fenêtre, capture d'écran, création des accès LiveKit (la clé secrète reste ici) |
| `electron/share.cjs`, `regarder.html`, `src/viewer.jsx` | Lien du groupe et page web des amis |
| `electron/native.cjs`, `native/` | Programme natif (C#) : son du PC et conversion HDR. Compilé par `npm run native` (demande le SDK .NET 10) |
| `electron/preload.cjs` | Pont sécurisé entre l'interface et `main.cjs` |
| `src/stream.js` | Envoi et réception du stream (LiveKit) |
| `src/App.jsx` | Interface React |
| `src/styles.css` | Style |

## Installateur et site

- `npm run setup` crée `setup/Stream-entre-amis-Setup.exe` (sans tes clés LiveKit). Le projet doit être dans un dossier au chemin court, par exemple `C:\projets\stream-amis`, sinon l'outil NSIS échoue.
- `site/` : la page de téléchargement. Copie le setup à côté de `index.html` pour que le bouton marche.
- Dans l'appli installée, on colle ses clés LiveKit depuis l'accueil (« Je veux diffuser »). Regarder un ami n'en demande pas.
- Amis et invitations : `electron/friends.cjs` (messages chiffrés par ntfy.sh), `spam.cjs` (anti-spam), `popups.cjs` (notification et mini-fenêtre).

## Publier une mise à jour

1. Une seule fois : écrire le dépôt GitHub **public** dans `package.json`, `"depot": "compte/nom"`, avant de donner le setup.
2. Augmenter `"version"` dans `package.json` (1.0.0 → 1.0.1), puis push sur `main`.
3. GitHub fabrique et publie le setup (`.github/workflows/publier.yml`). Les applis affichent « Mettre à jour » en haut (`electron/update.cjs`).

Un push sans changer `"version"` ne publie rien. `.env` ne doit jamais être envoyé (il est dans `.gitignore`).
