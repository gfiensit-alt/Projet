/**
 * Structure des feuilles de la version 4. Les colonnes sont retrouvées par leur en-tête :
 * les déplacer dans la feuille ne casse rien. Les noms commencent par « V4_ » pour ne
 * jamais entrer en collision avec un onglet de la version 3.
 * Types : texte, entier, nombre, booleen.
 */
const SCHEMA = Object.freeze({
  Onglets: {
    feuille: 'V4_Onglets', portees: ['commun', 'prive'],
    colonnes: {
      id: 'texte', nom: 'texte', type: 'texte', budgetMensuel: 'entier', cible: 'entier',
      echeance: 'texte', actif: 'booleen', supprimeLe: 'texte',
    },
  },
  Operations: {
    feuille: 'V4_Operations', portees: ['commun', 'prive'],
    colonnes: {
      id: 'texte', date: 'texte', ongletId: 'texte', libelle: 'texte', montant: 'entier', magasin: 'texte',
      auteur: 'texte', creeLe: 'texte', factureId: 'texte', moisFacture: 'texte', supprimeLe: 'texte',
    },
  },
  Factures: {
    feuille: 'V4_Factures', portees: ['commun'],
    colonnes: {
      id: 'texte', libelle: 'texte', montant: 'entier', jourEcheance: 'entier', ongletId: 'texte',
      actif: 'booleen', supprimeLe: 'texte',
    },
  },
  Courses: {
    feuille: 'V4_Courses', portees: ['commun', 'prive'],
    colonnes: {
      id: 'texte', liste: 'texte', article: 'texte', quantite: 'nombre', unite: 'texte', coche: 'booleen',
      auteur: 'texte', supprimeLe: 'texte',
    },
  },
  Prix: {
    feuille: 'V4_Prix', portees: ['commun'],
    colonnes: { id: 'texte', article: 'texte', magasin: 'texte', prix: 'entier', date: 'texte', supprimeLe: 'texte' },
  },
  Trajets: {
    feuille: 'V4_Trajets', portees: ['commun'],
    colonnes: {
      id: 'texte', magasin: 'texte', date: 'texte', heure: 'texte', montant: 'entier', supprimeLe: 'texte',
    },
  },
  /** Journal commun : jamais de libellé ni de montant, et rien de ce qui est privé. */
  Journal: {
    feuille: 'V4_Journal', portees: ['commun'],
    colonnes: { id: 'texte', horodatage: 'texte', auteur: 'texte', action: 'texte', cible: 'texte' },
  },
});

function tablesDe_(portee) {
  return Object.keys(SCHEMA).filter((t) => SCHEMA[t].portees.includes(portee));
}
