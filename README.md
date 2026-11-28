# VDC / VDF

La version Next.js est dans [web/README.md](web/README.md). Le guide ci-dessous décrit la V1 Flask et sa base source pour la migration.

Application web de suivi pour le département Vie de Couple, Vie de Famille d’ICC Lyon. Elle utilise Python, Flask et une base SQLite persistante.

## Démonstration locale

Avec Python 3.11 ou ultérieur, depuis ce dossier.

```sh
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export VDC_INSTANCE="$PWD/instance/demo"
export VDC_DEMO_PASSWORD='VDC-demo-local-2026'
python3 demo.py
flask --app app run --host 127.0.0.1 --port 4173
```

Ouvrir [l’espace équipe](http://127.0.0.1:4173/connexion). Utiliser le mot de passe de démonstration défini ci-dessus.

| Compte fictif | Parcours à vérifier |
|---|---|
| ruth@vdc.test | Dossiers des couples, décisions pastorales et droits de suivi |
| leslie@vdc.test | Organigramme, délégation et affectation des nouvelles inscriptions |
| camille@vdc.test | Consultation de dossiers attribués, liste partagée, anniversaire |
| evenements@vdc.test | Inscriptions enfants, certificats et pointage |

## Formulaires publics

Les trois formulaires sont accessibles sans connexion. Les envois créent des dossiers directement dans l’application.

- [Formation des fiancés · EP1MR](http://127.0.0.1:4173/inscriptions/fiances), d’après le [Google Form EP1MR](https://forms.gle/cCnt45N8aV38QLaC7).
- [Régularisation · EP1MT](http://127.0.0.1:4173/inscriptions/regularisation), d’après le [Google Form EP1MT](https://forms.gle/8sBQaN7924pbwrUN7). Ici, un nom et un téléphone sont requis pour identifier et recontacter le demandeur.
- [Présentation des enfants](http://127.0.0.1:4173/inscriptions/enfants), d’après la procédure et la maquette validées.

Le sommaire des formulaires se trouve à `/inscriptions`. Le formulaire enfants propose les cérémonies ouvertes à venir. Les URL ci-dessus pointent vers le serveur local de démonstration. Une mise en ligne sur un hébergement choisi est nécessaire pour les partager avec des personnes à l’extérieur.

## Préparer une instance d’équipe

Créer un dossier d’instance distinct pour l’équipe, par exemple `VDC_INSTANCE="$PWD/instance/equipe"`. Initialiser la base avec `flask --app app init-db`. Créer les utilisateurs avec `flask --app app creer-membre` (saisie interactive du mot de passe). Ajouter l’option `--responsable` pour Leslie et `--decisions-pastorales` pour Ruth. Utiliser des identifiants individuels distincts.

Dans **Équipe**, Leslie configure les référents de réception et peut déléguer la mise à jour de l’organigramme à son adjoint. Dans **Présentation des enfants**, la gestion des cérémonies permet d’ouvrir une édition aux inscriptions. Le référent peut ajouter les membres qui suivent chaque dossier. Pour utiliser l’application sur Internet, prévoir un serveur WSGI derrière HTTPS, un dossier de données persistant sauvegardé, et `VDC_HTTPS=1`. Le lanceur Flask sert à la démonstration locale.

Les formulaires reprennent les questions des modèles Google et stockent les nouvelles réponses dans SQLite. Les photos, attestations et certificats sont suivis par statut. Les fichiers eux-mêmes sont conservés dans les canaux déjà utilisés par l’équipe.

## Vérifier les parcours

```sh
python3 -m unittest discover -s tests -v
```
