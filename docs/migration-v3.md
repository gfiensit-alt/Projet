# Passer de la version 3 à la version 4

La version 3 n'est jamais modifiée : la version 4 vit dans un autre projet Apps Script et une autre feuille Google. Pour revenir en arrière, il suffit de rouvrir la version 3.

> **À compléter avant l'étape 5.** La table `CORRESPONDANCE_V3` de `Migration_V3.gs` est vide, car le code de la version 3 n'était pas disponible. L'import refuse de démarrer tant qu'elle n'est pas remplie. Les étapes 1 à 4 peuvent déjà être faites.

## 1. Sauvegarder

1. Dans Drive, faites une copie de la feuille commune v3.
2. Chacun fait une copie de **son** fichier privé, depuis son propre compte, sans la partager.

## 2. Créer la version 4

1. Créez une feuille Google vide, « Budget commun 2027 ». Partagez-la en **éditeur** avec votre conjoint.
2. Sur [script.google.com](https://script.google.com), créez un nouveau projet.
3. Dans **Paramètres du projet**, cochez « Afficher le fichier manifeste appsscript.json ».
4. Copiez chaque fichier de `src/`, sous le même nom. Remplacez aussi le contenu de `appsscript.json` : il active déjà le service Drive v3, nécessaire à l'OCR.

Avec [clasp](https://github.com/google/clasp), `clasp push` remplace la copie manuelle, avec `rootDir` réglé sur `src`.

## 3. Régler les propriétés

Dans **Paramètres du projet > Propriétés du script** :

| Propriété | Valeur |
|---|---|
| `ID_FEUILLE_COMMUNE` | Identifiant de la nouvelle feuille (dans son adresse, entre `/d/` et `/edit`) |
| `EMAILS_AUTORISES` | Vos deux adresses Google, séparées par une virgule |
| `ID_FEUILLE_COMMUNE_V3` | Identifiant de la feuille commune v3 |

## 4. Installer et inspecter

1. Dans l'éditeur, exécutez `installerV4`. Google demande les autorisations. Comme l'application n'est pas validée par Google, passez par « Paramètres avancés » puis « Accéder au projet ».
2. Exécutez `inspecterCommunV3`. Le journal affiche les titres et les en-têtes, sans vos montants. C'est ce qui sert, avec le code v3, à remplir `CORRESPONDANCE_V3`.

## 5. Importer les données communes

1. Cessez toute saisie dans la version 3, et ne triez plus ses feuilles : chaque ligne importée est reconnue par son numéro.
2. Exécutez `simulerMigrationCommune`. Rien n'est écrit. Pour chaque feuille, comparez `lues` et `totalFcfa` avec la version 3.
3. Corrigez les lignes listées dans `rejets`. Une seule ligne illisible bloque tout l'import : rien n'est perdu en silence.
4. Exécutez `migrerCommun`. Le relancer ne crée pas de doublon.

## 6. Déployer

**Déployer > Nouveau déploiement > Application Web** :

- Exécuter en tant que : **utilisateur qui accède à l'application Web**. C'est indispensable : l'autre choix ferait tourner l'application avec vos droits pour tout le monde. L'application le détecte et refuse de s'ouvrir.
- Personnes autorisées : **tous les utilisateurs disposant d'un compte Google**. Seules les adresses de `EMAILS_AUTORISES` entrent réellement.

Envoyez l'adresse qui finit par `/exec` à votre conjoint.

## 7. Importer les données privées

Chacun, sur son téléphone et avec son compte :

1. **Réglages > Créer mon espace privé**.
2. **Importer mon fichier privé de la version 3**, coller le lien, vérifier les chiffres, puis importer.

## 8. Valider

Suivez la [checklist](checklist-test.md). Gardez la version 3 et les copies au moins un mois.

## Ce que la confidentialité couvre, et ce qu'elle ne couvre pas

- Le conjoint ne peut pas lire l'espace privé par l'application, le cache, le journal commun ou la feuille commune.
- La personne qui peut **modifier le script** pourrait en changer le code, qui s'exécute ensuite avec les droits de chacun. Aucune application Apps Script partagée ne peut l'empêcher. Ne donnez l'accès en modification au projet que si vous êtes d'accord tous les deux.
