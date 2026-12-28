/** Calculs budgétaires. Logique pure : aucune lecture de feuille, aucun service Google. */
const Budget = Object.freeze({
  /** État des factures fixes pour un mois. Un paiement est une opération qui porte factureId et moisFacture. */
  factures(factures, operations, mois, aujourdhui) {
    const paiements = new Map();
    operations.forEach((o) => {
      if (o.factureId && o.moisFacture === mois) paiements.set(o.factureId, o);
    });
    return factures
      .filter((f) => f.actif || paiements.has(f.id))
      .map((f) => {
        const paiement = paiements.get(f.id);
        const echeance = Dates.echeanceDuMois(mois, f.jourEcheance);
        return {
          id: f.id,
          libelle: f.libelle,
          montant: paiement ? paiement.montant : f.montant,
          ongletId: f.ongletId,
          echeance,
          payee: Boolean(paiement),
          enRetard: !paiement && echeance < aujourdhui,
        };
      })
      .sort((a, b) => Number(a.payee) - Number(b.payee) || a.echeance.localeCompare(b.echeance));
  },

  /** Consommation de chaque onglet de dépense, avec l'alerte à 80 %. */
  onglets(onglets, operations, mois, seuil) {
    const totaux = Budget.totauxParOnglet_(operations.filter((o) => Dates.mois(o.date) === mois));
    return onglets
      .filter((o) => o.type !== 'objectif' && (o.actif || totaux[o.id]))
      .map((o) => {
        const total = totaux[o.id] || 0;
        const ratio = o.budgetMensuel > 0 ? total / o.budgetMensuel : null;
        let etat = 'normal';
        if (o.type === 'depense' && ratio !== null) {
          if (ratio > 1) etat = 'depasse';
          else if (ratio >= seuil) etat = 'alerte';
        }
        return {
          id: o.id, nom: o.nom, type: o.type, budgetMensuel: o.budgetMensuel, total, ratio, etat,
          reste: o.budgetMensuel - total,
        };
      });
  },

  /**
   * « À dépenser aujourd'hui ».
   * (budget du mois − déjà dépensé avant aujourd'hui − factures à payer) / jours restants,
   * moins les dépenses du jour. Régler une facture ne réduit pas le montant du jour :
   * elle était déjà mise de côté.
   */
  aDepenserAujourdhui({ onglets, operations, factures, mois, aujourdhui }) {
    const depenses = onglets.filter((o) => o.type === 'depense');
    const ids = new Set(depenses.map((o) => o.id));
    const budget = depenses.filter((o) => o.actif).reduce((s, o) => s + o.budgetMensuel, 0);
    const joursRestants = Dates.joursRestants(mois, aujourdhui);

    let depenseMois = 0;
    let depenseJour = 0;
    operations.forEach((o) => {
      if (Dates.mois(o.date) !== mois || !ids.has(o.ongletId)) return;
      depenseMois += o.montant;
      if (o.date === aujourdhui && !o.factureId) depenseJour += o.montant;
    });
    const facturesAPayer = Budget.factures(factures, operations, mois, aujourdhui)
      .filter((f) => !f.payee && ids.has(f.ongletId))
      .reduce((s, f) => s + f.montant, 0);

    const resteMois = budget - depenseMois - facturesAPayer;
    const montant = budget > 0 && joursRestants > 0
      ? Math.floor((resteMois + depenseJour) / joursRestants) - depenseJour
      : null;
    return { montant, budget, depenseMois, depenseJour, facturesAPayer, resteMois, joursRestants };
  },

  /** Avancement d'un objectif et effort mensuel nécessaire pour tenir l'échéance. */
  objectifs(onglets, operations, aujourdhui) {
    const totaux = Budget.totauxParOnglet_(operations);
    return onglets.filter((o) => o.type === 'objectif' && o.actif).map((o) => {
      const verse = totaux[o.id] || 0;
      const reste = Math.max(0, o.cible - verse);
      const mois = o.echeance ? Dates.moisRestants(aujourdhui, o.echeance) : 0;
      return {
        id: o.id, nom: o.nom, cible: o.cible, echeance: o.echeance, verse, reste,
        moisRestants: mois,
        effortMensuel: reste === 0 ? 0 : (mois > 0 ? Math.ceil(reste / mois) : null),
      };
    });
  },

  totauxParOnglet_(operations) {
    return operations.reduce((acc, o) => {
      acc[o.ongletId] = (acc[o.ongletId] || 0) + o.montant;
      return acc;
    }, {});
  },
});
