# Recette de mise en production VDC / VDF

Vérifications réalisées le 28 novembre 2026 sur une copie propre des sources, avec Node 24, d’après la recette de Bancabilité Ivoire.

| Contrôle | Résultat |
| --- | --- |
| Installation et dépendances | `npm ci` à partir du lockfile, 0 vulnérabilité signalée par `npm audit`, vérification TypeScript et 9 tests réussis. |
| Construction et livraison | Builds Next.js et Vercel réussis. Simulations Wrangler avec les configurations locale et de production réussies. `actionlint` valide les workflows GitHub. |
| Droits et concurrence | Better Auth et D1 vérifiés. Un membre voit ses dossiers, le référent et la responsable accèdent aux notes d’entretien. Les validations pastorales et la confirmation de date restent soumises au rôle pastoral. Deux écritures sur la même révision donnent une réussite et un HTTP 409. |
| Navigateur et accessibilité | Seize vues sous Chromium, jusqu’à 320 px. Test de la navigation, des formulaires, des cérémonies, des notes, du pointage, de l’impression et des libellés d’action. Aucun écart détecté par axe sur ces vues. |
| Charge locale | 720 lectures sur des sessions fictives, réparties entre 10, 20 puis 30 clients simultanés. P95 de 66, 131 et 185 ms sur cette machine. |
| Restauration locale | Restauration de contrôle des données dans une deuxième D1 locale, avec comparaison des enregistrements. |

## Verdict

La recette locale est validée. La livraison reste à déclencher depuis GitHub Actions. Après publication, la [procédure de livraison](README.md) prévoit la vérification des accès et des liens publics sur `vdc-vdf.vercel.app`, du SHA commun et de la surveillance. Les mesures de charge externe et le test de restauration sur une D1 distante dédiée restent à faire.

VDC/VDF stocke les pièces sous forme de statuts. La restauration testée porte sur les comptes et les données métier.
