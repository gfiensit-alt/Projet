# Budget familial 2027

Application web de budget pour un couple, en FCFA, du 1er janvier au 31 décembre 2027. Elle tourne sur Google Apps Script (V8), sans hébergement payant.

## Arborescence

Les fichiers de `src/` se copient tels quels dans l'éditeur Apps Script (même nom, sans l'extension).

| Couche | Fichiers | Rôle |
|---|---|---|
| Réglages | `appsscript.json`, `Config.gs` | Autorisations, déploiement, constantes, erreurs |
| Logique métier | `Metier_Dates.gs`, `Metier_Budget.gs`, `Metier_Courses.gs`, `Metier_Ticket.gs`, `Metier_Validation.gs` | Calculs purs, sans service Google |
| Données | `Donnees_Schema.gs`, `Donnees_Acces.gs`, `Donnees_Cache.gs`, `Donnees_Verrou.gs`, `Donnees_Dao.gs` | Feuilles V4, identité et propriété, cache versionné, `safeWrite_()`, lecture et écriture par lot |
| Services | `Service_Budget.gs`, `Service_Ocr.gs` | Cas d'usage, lecture de tickets |
| Entrées | `Api.gs`, `Migration_V3.gs` | Fonctions appelées par l'interface, import de la version 3 |
| Interface | `Index.html`, `Styles.html`, `Js_Outils.html`, `Js_Vues.html`, `Js_App.html` | Écrans, thème clair ou sombre automatique |

## Règles à respecter

- Toute fonction globale sans `_` final est appelable depuis le navigateur. N'en ajouter que dans `Api.gs`, à travers `repondre_()`. Un test le vérifie.
- Toute écriture passe par `safeWrite_(portee, bloc)`. Le DAO refuse d'écrire autrement.
- `portee` vaut `'commun'` ou `'prive'`. Rien de privé ne va dans `ScriptCache`, les propriétés du script, `V4_Journal` ou `console`.
- Une saisie porte un identifiant créé par le navigateur : la renvoyer ne crée pas de doublon.
- `apiVersions()` renvoie un nombre par portée, sans lire de feuille. C'est la base du polling.

## Tests

`npm test` (Node 20 ou plus, aucune dépendance). Les services Google sont simulés dans `tests/faux-google.js` : ces tests ne remplacent pas la [checklist sur de vrais comptes](docs/checklist-test.md).

## Installer

Voir le [guide de migration](docs/migration-v3.md).
