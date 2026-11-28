# VDC / VDF · Version Next.js

Next.js App Router et TypeScript pour l’interface, shadcn/ui avec les primitives Base UI, icônes Tabler et champs HTML natifs. Nuqs pilote les filtres et les vues dans l’URL. Le Worker Cloudflare vérifie les entrées avec Zod et les sessions avec Better Auth. D1 stocke les données métier et les comptes dans SQLite.

## Vérifier localement

Depuis `web/`, avec Node 24 et npm.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:worker
# Recette complète avec Chromium
npx playwright-core install chromium
npm run test:local
```

La recette démarre un Worker et une base D1 locaux distincts avec des données fictives. Elle exerce la connexion, les droits de consultation et d’édition, les notes privées, les deux actes enregistrés par Ruth, la liste du jour J, la délégation de Leslie et une inscription enfant. `test:local` ajoute la vérification des écrans avec axe, les paliers de 10, 20 et 30 clients locaux et une restauration de contrôle dans une deuxième D1 locale.

Pour lancer un aperçu interactif, créer `.dev.vars` avec `BETTER_AUTH_URL=http://127.0.0.1:4174` et un secret local `BETTER_AUTH_SECRET` d’au moins 32 caractères. Exécuter `npm run db:local`, préparer les comptes, puis lancer `npm run preview`. Ouvrir [la version Next.js](http://127.0.0.1:4174/). La démonstration montée dans ce workspace reprend les quatre comptes fictifs du guide Flask, sur le port 4174.

## Transférer une instance Flask

1. Sauvegarder le fichier SQLite Flask et créer une D1 dédiée. Appliquer les migrations sur la destination.
2. Depuis `web/`, exécuter une seule fois `npm run db:import -- --from /chemin/base-flask.sqlite3 --local` sur la base D1 locale vide. Pour la mise en ligne, utiliser `--remote` et la configuration de production dédiée. Les dossiers conservent leurs identifiants, référents, affectations, notes, décisions, listes et historique.
3. Créer les identifiants Better Auth pour chaque membre avec le même e-mail. Saisir le mot de passe dans l’environnement du terminal sous `VDC_ACCOUNT_PASSWORD`, puis lancer `npm run account -- --local --email adresse@example.test --nom "Nom du membre"`. Pour une base sans import, utiliser `--responsable` pour Leslie et `--decisions-pastorales` pour Ruth. Les profils importés gardent leurs rôles. Les mots de passe et sessions Flask sont remplacés par de nouveaux identifiants Better Auth.
4. Vérifier sur la destination les comptes, le nombre de dossiers et d’affectations, la capacité à ouvrir une note privée avec le compte référent et les trois formulaires avant de communiquer les liens.

## Préparer la livraison

Le montage reprend le dépôt Bancabilité Ivoire. **Next.js est construit sur Vercel**, avec une passerelle de même origine sous `/api`. Celle-ci transmet les requêtes et les cookies au **Cloudflare Worker**, qui authentifie et contrôle chaque accès à **D1**. La V1 suit les pièces par statut. Le workflow de livraison publie le Worker avant d’avancer la branche Vercel `production`, puis compare les SHA servis.

1. Pousser le candidat sur `main` dans un dépôt GitHub privé. Créer la branche `production` sur ce même commit lors de l’initialisation. Réserver ensuite son avancement au workflow par avance rapide.
2. Créer une D1 dédiée et un Worker du même nom, par exemple `vdc-vdf-production`. Choisir les origines HTTPS canoniques sans barre oblique finale. Depuis `web`, générer `wrangler.production.json` avec `node scripts/wrangler-config.mjs`, puis initialiser les secrets du Worker avec `npx wrangler secret put BETTER_AUTH_SECRET --config wrangler.production.json` et la même commande pour `VDC_GATEWAY_SECRET`. Pour un nouveau Worker, Wrangler peut créer un Worker provisoire lors de la première commande. Utiliser des valeurs aléatoires distinctes, dédiées à cette application et d’au moins 32 caractères.
3. Relier le dépôt au projet Vercel dédié. Sélectionner `web` comme répertoire racine, Node 24 et `production` comme branche de production. Exposer les variables système pour `VERCEL_GIT_COMMIT_SHA`. Renseigner `VDC_API_ORIGIN`, `VDC_APP_ORIGIN` et `VDC_GATEWAY_SECRET` dans l’environnement Production. Créer un [Deploy Hook Vercel](https://vercel.com/docs/deploy-hooks) pour la branche `production`. Le build vérifie le SHA du Worker avant de compiler. Seule la branche `production` déclenche un déploiement Git automatique.
4. Dans l’environnement GitHub `vdc-production`, renseigner les variables `CLOUDFLARE_ACCOUNT_ID`, `VDC_WORKER_NAME`, `VDC_D1_DATABASE`, `VDC_D1_ID`, `VDC_API_ORIGIN` et `VDC_APP_ORIGIN`, ainsi que les secrets `CLOUDFLARE_API_TOKEN`, `VDC_GATEWAY_SECRET` et `VERCEL_PRODUCTION_HOOK`. Utiliser un jeton Cloudflare autorisé à gérer D1 et les scripts Workers sur le compte choisi. Enregistrer la même valeur de `VDC_GATEWAY_SECRET` sur GitHub, Vercel et le Worker.
5. Lancer **VDC VDF · Vérifier et livrer** manuellement depuis `main`. Après les tests, le job vérifie la branche, la configuration et la présence des secrets du Worker. Il enregistre le [point de restauration D1](https://developers.cloudflare.com/d1/reference/time-travel/), applique les migrations, déploie le Worker et vérifie son SHA. Il avance enfin la branche `production` et vérifie le SHA commun via `/api/health` et `/release.json`.

### Vérifier avant de partager les liens

- Sur une base neuve, créer les comptes réels avec `npm run account -- --remote --email adresse@example.org --nom "Nom du membre"` et les options de rôle indiquées plus haut. Saisir le mot de passe initial via `VDC_ACCOUNT_PASSWORD`. Si des données réelles sont à reprendre, suivre la procédure de transfert et vérifier son résultat avant l’ouverture à l’équipe.
- Sur le domaine de production, vérifier la connexion, les droits du responsable et du référent, et l’accès aux trois formulaires en navigation privée. Vérifier la concordance des SHA et exercer la restauration sur une D1 de recette dédiée.
- En cas d’échec de livraison, utiliser le SHA et le point de restauration du résumé GitHub Actions pour diagnostiquer l’étape en défaut. Une relance du même SHA reprend les migrations déjà appliquées et peut demander un nouveau build Vercel. En cas de régression du code, livrer un correctif ou un commit de réversion compatible avec les migrations appliquées. Évaluer séparément la restauration des données, qui remplace les écritures faites après le point choisi.

Après la première livraison, activer `VDC_MONITOR_ENABLED=true` dans les variables du dépôt GitHub pour le contrôle toutes les quinze minutes.

Les liens publics sur le domaine de production seront `/inscriptions/fiances/`, `/inscriptions/regularisation/` et `/inscriptions/enfants/`. La page enfants propose les cérémonies ouvertes et à venir.
