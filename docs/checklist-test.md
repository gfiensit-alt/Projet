# Checklist de test, sur de vrais comptes

Prévoir deux téléphones, un par compte Google. Avant le 1er janvier 2027, l'application s'ouvre sur janvier 2027 et n'accepte que des dates de 2027.

## Mise en route
- [ ] `installerV4` crée sept feuilles `V4_…` dans la feuille commune.
- [ ] L'application s'ouvre sur les deux comptes.
- [ ] Un troisième compte Google voit « Ce compte n'a pas accès à ce budget ».

## À deux
- [ ] A saisit une dépense. B recharge la page et la voit.
- [ ] A et B enregistrent chacun une dépense au même instant : les deux lignes sont dans `V4_Operations`.
- [ ] A et B cochent la même facture : un seul paiement apparaît.

## Drive et OCR
- [ ] **+ > Lire un ticket** avec une photo nette remplit le montant.
- [ ] Une photo sans montant affiche un message et laisse saisir à la main.
- [ ] Dans Drive, `budget-familial-ocr-temporaire` n'est que dans la corbeille. Google l'efface après 30 jours.

## Confidentialité
- [ ] A crée son espace privé et y saisit une dépense « TEST SECRET ».
- [ ] B ne voit pas le bouton « Privé » de A, ni « TEST SECRET » dans l'application.
- [ ] La recherche de « TEST SECRET » dans le Drive de B et dans la feuille commune ne donne rien.
- [ ] Le journal d'exécution du script ne contient pas « TEST SECRET ».
- [ ] A partage son fichier privé avec B : au plus tard 10 minutes après, l'espace privé de A se bloque avec un message. Retirer le partage le rouvre.

## Migration
- [ ] Le total de `simulerMigrationCommune` est égal à celui de la version 3.
- [ ] Relancer `migrerCommun` affiche `importees: 0`.
- [ ] La feuille v3 n'a pas changé (Fichier > Historique des versions).
