/** Dates sous forme de texte AAAA-MM-JJ : aucun décalage de fuseau possible. Logique pure. */
const Dates = Object.freeze({
  estValide(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.toISOString().slice(0, 10) === iso;
  },

  moisValide(mois) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(mois || '');
  },

  mois(iso) {
    return iso.slice(0, 7);
  },

  joursDansMois(mois) {
    const [a, m] = mois.split('-').map(Number);
    return new Date(Date.UTC(a, m, 0)).getUTCDate();
  },

  /** Jours restants dans le mois, aujourd'hui compris. 0 si le mois est passé. */
  joursRestants(mois, aujourdhui) {
    const courant = Dates.mois(aujourdhui);
    if (courant < mois) return Dates.joursDansMois(mois);
    if (courant > mois) return 0;
    return Dates.joursDansMois(mois) - Number(aujourdhui.slice(8)) + 1;
  },

  /** Mois entre deux dates, mois de départ et d'arrivée compris. 0 si l'échéance est passée. */
  moisRestants(aujourdhui, echeance) {
    if (echeance < aujourdhui) return 0;
    const [a1, m1] = aujourdhui.split('-').map(Number);
    const [a2, m2] = echeance.split('-').map(Number);
    return (a2 - a1) * 12 + (m2 - m1) + 1;
  },

  /** Ramène une date dans l'année du budget (utile avant le 1er janvier 2027). */
  bornerAnnee(iso, annee) {
    if (iso < `${annee}-01-01`) return `${annee}-01-01`;
    if (iso > `${annee}-12-31`) return `${annee}-12-31`;
    return iso;
  },

  /** Jour d'échéance réel : une facture « le 31 » tombe le 28 février. */
  echeanceDuMois(mois, jour) {
    return `${mois}-${String(Math.min(jour, Dates.joursDansMois(mois))).padStart(2, '0')}`;
  },
});
