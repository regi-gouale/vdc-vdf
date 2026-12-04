# VDC / VDF · Version Next.js

Next.js App Router et TypeScript pour l’interface et les routes serveur. L’interface utilise shadcn/ui sur Base UI, les icônes Tabler et nuqs pour les états d’URL. Les routes Next.js exécutent Better Auth et valident les entrées avec Zod. Elles lisent et écrivent dans Cloudflare D1 (SQLite) via son API HTTP.

## Vérifier localement

Depuis `web/`, avec Node 26 et npm.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:api
# Recette complète avec Chromium
npx playwright-core install chromium
npm run test:local
```

La recette démarre le serveur de production Next.js avec une base D1 locale isolée et des données fictives. Elle exerce la connexion, les droits de consultation et d’édition, les notes privées, les deux actes enregistrés par Ruth, la liste du jour J, la délégation de Leslie et une inscription enfant. `test:local` ajoute la vérification des écrans avec axe, les paliers de 10, 20 et 30 clients locaux et une restauration de contrôle dans une deuxième D1 locale.

Pour lancer un aperçu interactif, créer `.dev.vars` avec `BETTER_AUTH_URL=http://127.0.0.1:4174` et un secret local `BETTER_AUTH_SECRET` d’au moins 32 caractères. Exécuter `npm run db:local`, préparer les comptes avec `npm run account` selon la procédure ci-dessous, puis lancer `npm run build` et `npm run preview`. Pour travailler avec rechargement automatique, utiliser `npm run dev`. Ouvrir [la version Next.js](http://127.0.0.1:4174/).

## Importer une ancienne base SQLite

1. Sauvegarder le fichier SQLite de l’ancienne application et créer une D1 dédiée. Appliquer les migrations sur la destination.
2. Depuis `web/`, exécuter une seule fois `npm run db:import -- --from /chemin/vdc.sqlite3 --local` sur la base D1 locale vide. Pour la mise en ligne, utiliser `--remote` et la configuration de production dédiée. Les dossiers conservent leurs identifiants, référents, affectations, notes, décisions, listes et historique.
3. Créer les identifiants Better Auth pour chaque membre avec le même e-mail. Saisir le mot de passe dans l’environnement du terminal sous `VDC_ACCOUNT_PASSWORD`, puis lancer `npm run account -- --local --email adresse@example.test --nom "Nom du membre"`. Pour une base sans import, utiliser `--responsable` pour Leslie et `--decisions-pastorales` pour Ruth. Les profils importés gardent leurs rôles. Chaque membre utilise le mot de passe défini pour son compte Better Auth.
4. Vérifier sur la destination les comptes, le nombre de dossiers et d’affectations, la capacité à ouvrir une note privée avec le compte référent et les trois formulaires avant de communiquer les liens.

## Gérer les accès de l’équipe

Dans **Équipe → Inviter un membre**, le responsable saisit l’adresse e-mail du membre. useSend envoie un lien valable jusqu’à 48 heures. Le membre choisit son mot de passe et rejoint l’équipe après avoir utilisé ce lien. Chaque membre peut ensuite changer son mot de passe dans **Paramètres → Mon compte**. Le changement ferme les autres sessions du compte.

Dans **Administration de l’équipe → Droits des collaborateurs**, le responsable autorise un collaborateur à consigner les décisions pastorales et à confirmer les dates de bénédiction sur ses dossiers. Dans **Réception des inscriptions**, il désigne séparément les référents d’EP1MR, d’EP1MT et de la présentation des enfants. Tout membre de l’équipe peut recevoir les inscriptions. Le droit de consigner les décisions pastorales est attribué séparément.

## Préparer la livraison

Vercel exécute Next.js, y compris Better Auth et les traitements métier. Le serveur interroge D1 avec un [jeton côté serveur](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/query/). Miniflare sert à la recette et à la démonstration locales. Wrangler sert à gérer le schéma et les données D1.

1. Relier le dépôt au projet Vercel. Utiliser `web` comme répertoire racine, Node 26 et `production` comme branche de production. Exposer les variables système pour `VERCEL_GIT_COMMIT_SHA`. Créer un [Deploy Hook](https://vercel.com/docs/deploy-hooks) sur cette branche et réserver l’avancement de la branche au workflow.
2. Dans Vercel Production, définir `BETTER_AUTH_URL` sur l’origine HTTPS canonique sans barre oblique finale, `CLOUDFLARE_ACCOUNT_ID` et `VDC_D1_ID` sur les identifiants Cloudflare. Enregistrer `BETTER_AUTH_SECRET` et `VDC_D1_API_TOKEN` en variables sensibles. Le jeton de l’application requiert le droit D1 Write. Conserver le même secret Better Auth d’une livraison à l’autre pour maintenir les sessions.
3. Dans l’environnement GitHub `vdc-production`, définir les variables `CLOUDFLARE_ACCOUNT_ID`, `VDC_D1_DATABASE`, `VDC_D1_ID`, `VDC_APP_ORIGIN`, les secrets `CLOUDFLARE_API_TOKEN` pour la gestion de D1 et `VERCEL_PRODUCTION_HOOK` pour le déploiement Vercel.
4. Lancer **VDC VDF · Vérifier et livrer** manuellement depuis `main`. GitHub vérifie la branche et le SHA, enregistre un [point de restauration D1](https://developers.cloudflare.com/d1/reference/time-travel/), applique les migrations, puis avance `production`. Le contrôle vérifie le SHA via `/api/health` et `/release.json`, ainsi que la connexion à D1.

### Vérifier avant de partager les liens

- Sur une base neuve, créer les comptes réels avec `npm run account -- --remote --email adresse@example.org --nom "Nom du membre"` et les options de rôle indiquées plus haut. Saisir le mot de passe initial via `VDC_ACCOUNT_PASSWORD`. Si des données réelles sont à reprendre, suivre la procédure de transfert et vérifier son résultat avant l’ouverture à l’équipe.
- Sur le domaine de production, vérifier la connexion, les droits du responsable et du référent, et l’accès aux trois formulaires en navigation privée. Vérifier la concordance des SHA et exercer la restauration sur une D1 de recette dédiée.
- En cas d’échec de livraison, utiliser le SHA et le point de restauration du résumé GitHub Actions pour diagnostiquer l’étape en défaut. Une relance du même SHA reprend les migrations déjà appliquées et peut demander un nouveau build Vercel. En cas de régression du code, livrer un correctif ou un commit de réversion compatible avec les migrations appliquées. Évaluer séparément la restauration des données, qui remplace les écritures faites après le point choisi.

Après la première livraison, activer `VDC_MONITOR_ENABLED=true` dans les variables du dépôt GitHub pour le contrôle toutes les quinze minutes.

Les liens publics sur le domaine de production seront `/inscriptions/fiances/`, `/inscriptions/regularisation/` et `/inscriptions/enfants/`. La page enfants propose les cérémonies ouvertes et à venir.

Les questionnaires d’origine restent disponibles. [Google Forms EP1MR](https://forms.gle/cCnt45N8aV38QLaC7) · [Google Forms EP1MT](https://forms.gle/8sBQaN7924pbwrUN7)

### Mails d’inscription avec useSend

Dans useSend, vérifier le domaine expéditeur et créer une clé dédiée à VDC/VDF. Dans Vercel Production, renseigner `VDC_MAIL_FROM` avec l’adresse expéditrice vérifiée, `VDC_USESEND_API_KEY` avec la clé d’envoi et `VDC_MAIL_RETRY_SECRET` avec un secret aléatoire. Définir aussi ce dernier dans l’environnement GitHub `vdc-production` pour activer la reprise des envois.

Une inscription publique ou saisie par l’équipe déclenche un accusé de réception et une alerte au référent. Une inscription groupée de plusieurs enfants produit une seule paire de mails. Sans expéditeur et clé configurés, l’inscription reste disponible et les nouveaux mails ne sont pas mis en file. Après activation, D1 conserve les messages en attente et les échecs définitifs. Les relances utilisent la même clé d’idempotence, que useSend conserve pendant 24 heures.
