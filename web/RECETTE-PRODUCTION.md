# Recette de mise en production VDC / VDF

Recette de l’application Next.js avec Node 26, d’après les contrôles de Bancabilité Ivoire.

| Contrôle | Résultat |
| --- | --- |
| Installation et dépendances | Installation à partir du lockfile, audit npm, vérification TypeScript et tests automatisés. |
| Construction et livraison | Build Next.js avec les routes dynamiques pour Better Auth, le métier et le contrôle de santé. Vérification des workflows GitHub. |
| Droits et concurrence | Better Auth et D1 vérifiés. Un membre voit ses dossiers, le référent et la responsable accèdent aux notes d’entretien. Les validations pastorales et la confirmation de date restent soumises au rôle pastoral. Deux écritures sur la même révision donnent une réussite et un HTTP 409. |
| Navigateur et accessibilité | Seize vues sous Chromium, jusqu’à 320 px. Test de la navigation, des formulaires, des cérémonies, des notes, du pointage, de l’impression et des libellés d’action. Aucun écart détecté par axe sur ces vues. |
| Charge locale | 720 lectures sur des sessions fictives, réparties entre 10, 20 puis 30 clients simultanés. Vérification des périmètres et des notes dans chaque réponse. |
| Restauration locale | Restauration de contrôle des données dans une deuxième D1 locale, avec comparaison des enregistrements. |

## Verdict

Le workflow de livraison reste à déclencher depuis GitHub Actions. Il contrôle le SHA servi par Vercel et sa connexion à D1. Après publication, la [procédure de livraison](README.md) prévoit la vérification des accès et des liens publics sur `vdc-vdf.vercel.app`, du SHA commun et de la surveillance. Les mesures de charge externe et le test de restauration sur une D1 distante dédiée restent à faire.

VDC/VDF stocke les pièces sous forme de statuts. La restauration testée porte sur les comptes et les données métier.
