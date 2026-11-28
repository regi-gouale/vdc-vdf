# VDC / VDF

Application de suivi des couples, des présentations d’enfants et de l’équipe Vie de Couple, Vie de Famille d’ICC Lyon. La version actuelle se trouve dans `web/`.

- **Interface, authentification et logique métier** dans Next.js App Router et TypeScript sur Vercel. Les routes `/api` utilisent Better Auth et Zod.
- **Données** dans Cloudflare D1 (SQLite). Les routes Next.js interrogent D1 via son API HTTP.

[Guide pour démarrer et livrer l’application](web/README.md) · [Recette de mise en production](web/RECETTE-PRODUCTION.md) · [Archive du prototype Flask](docs/flask-archive.md)
