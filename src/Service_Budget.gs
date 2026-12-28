/** Cas d'usage : relie les données et les calculs. Les méthodes reçoivent des valeurs déjà contrôlées par Api.gs. */
const Service = Object.freeze({
  charger(mois) {
    const aujourdhui = Dates.bornerAnnee(Horloge.aujourdhui(), CONFIG.ANNEE);
    const moisVu = mois || Dates.mois(aujourdhui);
    // La version est lue avant les données : au pire, le navigateur recharge une fois de trop.
    const versions = Service.versions();
    const commun = Service.vue_('commun', moisVu, aujourdhui);
    let prive = null;
    let erreurPrive = null;
    if (Classeurs.id('prive')) {
      try {
        prive = Service.vue_('prive', moisVu, aujourdhui);
      } catch (e) {
        // Un fichier privé partagé ou à la corbeille ne doit pas bloquer le budget commun.
        if (!(e instanceof ErreurApp)) throw e;
        erreurPrive = e.message;
      }
    }
    return { mois: moisVu, aujourdhui, versions, commun, prive, erreurPrive };
  },

  versions() {
    return { commun: Versions.globale('commun'), prive: Versions.globale('prive') };
  },

  vue_(portee, mois, aujourdhui) {
    const tables = ['Onglets', 'Operations', 'Courses'].concat(portee === 'commun' ? ['Factures'] : []);
    const t = Dao.lireTables(portee, tables);
    const factures = t.Factures || [];
    return {
      jour: Budget.aDepenserAujourdhui({
        onglets: t.Onglets, operations: t.Operations, factures, mois, aujourdhui,
      }),
      onglets: Budget.onglets(t.Onglets, t.Operations, mois, CONFIG.SEUIL_ALERTE),
      objectifs: Budget.objectifs(t.Onglets, t.Operations, aujourdhui),
      factures: Budget.factures(factures, t.Operations, mois, aujourdhui),
      operations: t.Operations.filter((o) => Dates.mois(o.date) === mois)
        .sort((a, b) => b.date.localeCompare(a.date) || b.creeLe.localeCompare(a.creeLe)),
      courses: t.Courses,
    };
  },

  ajouterOperation(portee, saisie, auteur) {
    return safeWrite_(portee, () => {
      Service.exigerOnglet_(portee, saisie.ongletId);
      const ajoutees = Dao.ajouter(portee, 'Operations', [
        { ...saisie, auteur, creeLe: Horloge.maintenant(), factureId: '', moisFacture: '', supprimeLe: '' },
      ]);
      if (ajoutees) Service.journal_(portee, auteur, 'ajout', 'operation');
      return { id: saisie.id, dejaRecue: ajoutees === 0 };
    });
  },

  supprimer(portee, table, id, auteur) {
    return safeWrite_(portee, () => {
      Dao.supprimer(portee, table, id);
      Service.journal_(portee, auteur, 'suppression', table.toLowerCase());
      return { id };
    });
  },

  enregistrerOnglet(portee, onglet, auteur) {
    return safeWrite_(portee, () => {
      const cle = Courses.cle(onglet.nom);
      if (Dao.lire(portee, 'Onglets').some((o) => o.id !== onglet.id && Courses.cle(o.nom) === cle)) {
        throw new ErreurApp('DOUBLON', 'Un onglet porte déjà ce nom.');
      }
      return Service.enregistrer_(portee, 'Onglets', onglet, auteur);
    });
  },

  enregistrerFacture(facture, auteur) {
    return safeWrite_('commun', () => {
      Service.exigerOnglet_('commun', facture.ongletId);
      return Service.enregistrer_('commun', 'Factures', facture, auteur);
    });
  },

  /** Marque une facture payée, ou annule. Au plus un paiement par facture et par mois, quoi qu'il arrive. */
  basculerPaiement({ factureId, mois, payee }, auteur) {
    return safeWrite_('commun', () => {
      const facture = Dao.trouver('commun', 'Factures', factureId);
      if (!facture || facture.supprimeLe) throw new ErreurApp('INTROUVABLE', 'Cette facture n’existe plus.');
      const id = `fac:${factureId}:${mois}`;
      const existant = Dao.trouver('commun', 'Operations', id);
      const estPayee = Boolean(existant && !existant.supprimeLe);
      if (estPayee === payee) return { id, payee };
      const echeance = Dates.echeanceDuMois(mois, facture.jourEcheance);
      const aujourdhui = Horloge.aujourdhui();
      const paiement = {
        // Le paiement compte toujours dans le mois de la facture, même réglé en avance ou en retard.
        date: Dates.mois(aujourdhui) === mois ? aujourdhui : echeance,
        ongletId: facture.ongletId, libelle: facture.libelle, montant: facture.montant, supprimeLe: '',
      };
      if (!payee) Dao.supprimer('commun', 'Operations', id);
      else if (existant) Dao.modifier('commun', 'Operations', [{ id, ...paiement }]);
      else {
        Dao.ajouter('commun', 'Operations', [
          { id, ...paiement, magasin: '', auteur, creeLe: Horloge.maintenant(), factureId, moisFacture: mois },
        ]);
      }
      Service.journal_('commun', auteur, payee ? 'paiement' : 'annulation', 'facture');
      return { id, payee };
    });
  },

  ajouterCourse(portee, course, auteur) {
    return safeWrite_(portee, () => {
      const ajoutees = Dao.ajouter(portee, 'Courses', [{ ...course, coche: false, auteur, supprimeLe: '' }]);
      return { id: course.id, dejaRecue: ajoutees === 0 };
    });
  },

  /** Reçoit l'état voulu, pas un basculement : rejouer la demande ne change rien. */
  cocherCourse(portee, id, coche) {
    return safeWrite_(portee, () => {
      Dao.modifier(portee, 'Courses', [{ id, coche }]);
      return { id, coche };
    });
  },

  enregistrer_(portee, table, objet, auteur) {
    const existe = Dao.trouver(portee, table, objet.id);
    if (existe) Dao.modifier(portee, table, [objet]);
    else Dao.ajouter(portee, table, [{ ...objet, supprimeLe: '' }]);
    Service.journal_(portee, auteur, existe ? 'modification' : 'ajout', table.toLowerCase());
    return { id: objet.id };
  },

  exigerOnglet_(portee, ongletId) {
    if (!Dao.lire(portee, 'Onglets').some((o) => o.id === ongletId)) {
      throw new ErreurApp('INTROUVABLE', 'Cet onglet n’existe plus.');
    }
  },

  /** Une action privée ne laisse aucune trace, pas même « quelque chose a été modifié ». */
  journal_(portee, auteur, action, cible) {
    if (portee !== 'commun') return;
    Dao.ajouter('commun', 'Journal', [
      { id: Utilities.getUuid(), horodatage: Horloge.maintenant(), auteur, action, cible },
    ]);
  },
});
