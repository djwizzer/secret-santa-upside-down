# 🎄 Secret Santa · Christmas in the Upside Down

Un Secret Santa façon *monde à l’envers* : listes d’envies, tirage secret chiffré, énigmes tout le mois de décembre et révélation finale le soir de la fête.

> ⚠️ **Raphaël, tu joues aussi !** Ne lis pas `js/story.js`, `js/words.js` ni `js/symbols.js` : ils contiennent le jeu (réponses hachées, mais énoncés et mots possibles en clair).

## Comment ça marche

| Acte | Quand | Ce qui se passe |
|---|---|---|
| I · Le Portail | Dès l’invitation | Chacun ouvre son lien perso, choisit un code secret, résout une énigme et remplit sa liste d’envies (lien, titre, image, prix). Seule la personne qui doit le gâter pourra la voir. |
| II · Les lumières parlent | Après le tirage | Énigme de la guirlande, puis le code secret déchiffre le prénom à gâter et un **fragment** (symbole + lettre) à dessiner sur le papier cadeau. |
| III · Les chapitres | En décembre | 6 chapitres (+ bonus de l’admin) qui font avancer l’histoire du Dr Winter et du Krampus. Chacun donne une page de la **légende** (symbole → position). Tout le lore se relit dans « Le Dossier Hawkins ». |
| IV · La Soirée | Le soir J | Avec les cadeaux réunis et la légende, on reconstitue le mot final et on le tape sur la guirlande : révélation de qui offrait à qui. |

## Mini-cadeaux

En plus du Secret Santa (gros cadeau, ~100 €), chaque joueur remplit une **mini-liste** (objets à 20 € max, plafond réglable dans *Admin > Événement*), visible par tous. Chacun offre un petit cadeau à tout le monde. La page « Minis » permet de cocher (pour soi seul) les mini-cadeaux déjà trouvés.

## Sons

Effets sonores et musique d’ambiance synthwave originale, générés dans le navigateur (boutons 🔊 et 🎵 en haut de l’écran). L’organisateur peut la remplacer par sa propre musique dans *Admin > Événement*.

## Anti-triche

- Chaque joueur génère une paire de clés dans son navigateur. Sa clé privée est chiffrée avec son code secret.
- Les listes d’envies sont rangées sous une adresse secrète. Seul le joueur la connaît, et la personne qui doit le gâter la reçoit dans son tirage chiffré.
- Le tirage est chiffré pour chaque joueur avec sa clé publique : ni l’admin ni la console Firebase ne voient le résultat.
- Les règles Firestore interdisent à l’admin de modifier les clés des joueurs ou de réinitialiser un compte après le tirage.
- Les réponses des énigmes sont stockées sous forme d’empreintes (SHA-256), les récompenses sont chiffrées avec la réponse.
- Le mot final est tiré au hasard et seule son empreinte est stockée. Le récapitulatif « qui offre à qui » est chiffré avec ce mot.

## Mise en route (une seule fois)

1. **Firebase** (gratuit) : crée un projet sur https://console.firebase.google.com
   - *Build > Authentication* : active le fournisseur **E-mail/Mot de passe**.
   - *Build > Firestore Database* : crée la base (mode production, région `europe-west`).
   - *Firestore > Règles* : colle le contenu de [`firestore.rules`](firestore.rules) et publie.
   - *Paramètres du projet > Vos applications > Web (</>)* : copie le bloc `firebaseConfig` dans [`js/config.js`](js/config.js).
2. **GitHub Pages** : *Settings > Pages > Deploy from a branch > main / root*.
3. Ouvre le site, va dans **Organisateur** (en bas de page) et crée le compte admin (le premier créé est le seul).

Tant que `js/config.js` contient `null`, le site tourne en **mode démo** (tout est stocké dans le navigateur) : parfait pour tester.

## Tableau de bord admin

- **Événement** : nom, date, lieu, budget, nombre max de participants, message final.
- **Participants** : ajout, liens d’invitation (copier / partager), renommer, réinitialiser (avant tirage), exclusions.
- **Tirage** : lancement (chaîne unique, personne ne se tire soi-même ni en échange direct), annulation.
- **Jeu** : ouverture de chaque acte et chapitre, joker « légende complète », progression des joueurs, énigmes bonus.

## Développement

Site statique sans build : `npx http-server .` puis http://localhost:8080.
Le SDK Firebase est embarqué dans `js/vendor/firebase.js` (v13.4.0, construit avec esbuild).
Les énigmes sont générées par `tools/build-story.mjs` à partir d’une source non publiée.
