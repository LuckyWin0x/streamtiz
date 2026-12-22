<p align="center">
  <img src="docs/banniere.webp" alt="Streamtiz : ton jeu, chez tes potes. Une invitation de Léa s’affiche en bas à droite." width="100%">
</p>

<p align="center">
  <a href="https://github.com/LuckyWin0x/streamtiz/releases/latest/download/Streamtiz-Setup.exe"><img src="https://img.shields.io/badge/T%C3%A9l%C3%A9charger_pour_Windows-8390ff?style=for-the-badge" alt="Télécharger pour Windows" height="42"></a>
</p>
<p align="center">
  Gratuit, 167 Mo, Windows 10 ou 11<br>
  <a href="https://luckywin0x.github.io/streamtiz/">Voir le site</a> et <a href="https://github.com/LuckyWin0x/streamtiz/releases">les nouveautés</a>
</p>

Vous êtes déjà en vocal sur Discord, mais son partage d’écran ne vous plaît pas ? Restez en vocal, et laissez cette appli s’occuper de l’image. Tu passes en direct, tes amis reçoivent une invitation, et tu retournes jouer.

<img src="docs/accueil.webp" alt="L’accueil de l’appli : l’écran à montrer, la liste d’amis et le dernier live" width="100%">

## Ce qu’elle fait

- **Une image fluide.** Jusqu’à 1080p à 60 images par seconde. Avec une carte NVIDIA, c’est elle qui prépare la vidéo, pas le processeur.
- **Pas d’écho.** Tes amis entendent le jeu, jamais leurs propres voix : le son de Discord est retiré du stream.
- **Les bonnes couleurs en HDR.** L’image d’un écran HDR est convertie avant l’envoi, pour ne pas paraître délavée chez les autres.
- **Regarder sans gêner.** L’invitation arrive en bas à droite. Occupé ? « En petit » ouvre le live dans un coin de l’écran.
- **Pas de spam.** Un ami ne peut pas t’inviter en boucle, et tu peux le mettre en silence une heure.
- **Tout se change en plein live.** Montre une autre fenêtre, change la qualité, ou mets en pause pour cacher ton écran, sans couper tes amis.
- **Coder avec Claude, à plusieurs.** Ton code reste bien lisible, tes amis montrent un endroit du doigt et te proposent des idées.
- **Plusieurs streams dans un salon.** Tes amis diffusent aussi, tous les écrans se rangent en grille ou autour d’un grand.
- **Vidéo à plusieurs.** Choisis une vidéo sur YouTube ou sur Internet, sans quitter l’appli : elle avance, s’arrête et reprend en même temps chez tout le monde.
- **Un lien pour tout le groupe.** Tes amis peuvent aussi regarder dans leur navigateur, sans rien installer. Le lien ne marche plus dès que le live s’arrête.
- **Des mises à jour en un clic.** Un bouton apparaît dans l’appli quand une nouvelle version est prête.

<table>
  <tr>
    <td width="50%"><img src="docs/amis.webp" alt="La carte Mes amis, avec le code ami, la liste et le mode Ne pas déranger"></td>
    <td width="50%"><img src="docs/discord.webp" alt="La carte pour relier un salon Discord en trois étapes"></td>
  </tr>
  <tr>
    <td>Échangez vos codes amis une seule fois, puis invitez-vous d’un clic.</td>
    <td>Relie un salon Discord : le lien de chaque live y part tout seul.</td>
  </tr>
</table>

## Installer

1. [Télécharge le setup](https://github.com/LuckyWin0x/streamtiz/releases/latest/download/Streamtiz-Setup.exe) ouvre-le et clique sur « Installer ». L’appli se lance toute seule à la fin.
2. Choisis un pseudo, copie ton code ami et envoie-le à tes potes.
3. **Pour regarder**, c’est tout. **Pour diffuser**, l’appli te guide pas à pas pour créer un compte gratuit sur [LiveKit Cloud](https://cloud.livekit.io). C’est à faire une seule fois.

> [!NOTE]
> Windows peut afficher « Windows a protégé votre ordinateur », et ton antivirus peut analyser le fichier : l’appli n’a pas de signature payante. Si tu fais confiance à cette page, clique sur « Informations complémentaires », puis « Exécuter quand même ». Ne désactive jamais ton antivirus.

## Vie privée

- Tes clés LiveKit et ton webhook Discord sont chiffrés par Windows et restent sur ton PC.
- La vidéo passe par ton projet LiveKit. Les invitations passent par [ntfy.sh](https://ntfy.sh), chiffrées de bout en bout.
- Le lien de groupe passe par un tunnel Cloudflare temporaire, ouvert seulement pendant le live.

## Pour les développeurs

Electron, React et LiveKit, avec un petit programme en C# pour le son et le HDR.

```bash
npm install
npm run native   # compile le programme C#, demande le SDK .NET 10
npm start        # compile l'interface et lance l'appli
```

Copie `.env.example` en `.env` et remplis-le avec tes clés LiveKit. Ce fichier ne doit jamais être partagé.

<details>
<summary>Organisation du code</summary>

| Fichier | Rôle |
|---|---|
| `electron/main.cjs` | Fenêtres, capture d’écran, accès LiveKit (la clé secrète reste ici) |
| `electron/preload.cjs` | Pont sécurisé entre l’interface et `main.cjs` |
| `electron/native.cjs`, `native/` | Programme C# : son du PC sans Discord, conversion HDR |
| `electron/friends.cjs`, `spam.cjs`, `popups.cjs` | Amis, règles anti-spam, notification et mini-fenêtre |
| `electron/share.cjs`, `regarder.html`, `src/viewer.jsx` | Lien de groupe et page web. Demande `native/cloudflared.exe` |
| `electron/discord.cjs` | Envoi du lien dans un salon Discord |
| `electron/update.cjs` | Mises à jour |
| `installeur/` | La fenêtre du setup, ses images et son essai automatique |
| `src/App.jsx`, `src/hub.jsx`, `src/stream.js` | Interface, accueil, envoi et réception du live |
| `site/` | Le site, mis en ligne par GitHub Pages |

</details>

<details>
<summary>Publier une mise à jour</summary>

Augmente `"version"` dans `package.json` (1.0.0 devient 1.0.1), écris ce qui change dans `NOUVEAUTES.md` sous `## 1.0.1`, puis fais un push sur `main`. GitHub fabrique le setup, l’essaie (installation, mise à jour, désinstallation), puis le publie, et les applis installées proposent la mise à jour. Sans changement de version, rien n’est publié.

Pour fabriquer le setup soi-même : `npm run setup`, depuis un dossier au chemin court, sinon l’outil NSIS échoue.

</details>
