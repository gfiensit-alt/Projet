/** Courses et trajets. Logique pure. Le barème Yango est un paramètre : aucun tarif n'est codé ici. */
const Courses = Object.freeze({
  mediane(valeurs) {
    if (!valeurs.length) return null;
    const t = valeurs.slice().sort((a, b) => a - b);
    const m = t.length >> 1;
    return t.length % 2 ? t[m] : Math.round((t[m - 1] + t[m]) / 2);
  },

  /** Quantité réduite (−10 %, −20 %…), arrondie au pas de l'article et jamais nulle. */
  quantiteReduite(quantite, baisse, pas = 1) {
    const cible = Math.floor((quantite * (1 - baisse)) / pas + 1e-9) * pas;
    return Number(Math.max(pas, cible).toFixed(3));
  },

  /** Médiane des trajets réels s'il y en a assez, sinon barème. Montant en FCFA, ou null si inconnu. */
  estimerTrajet({ montantsReels = [], bareme = null, km = null, minutes = null, minimumReels = 3 }) {
    if (montantsReels.length >= minimumReels) return Courses.mediane(montantsReels);
    if (bareme && km !== null && minutes !== null) {
      const brut = bareme.priseEnCharge + bareme.parKm * km + bareme.parMinute * minutes;
      return Math.max(bareme.minimum, Math.ceil(brut / 100) * 100);
    }
    return Courses.mediane(montantsReels);
  },

  /**
   * Compare les magasins trajet aller-retour compris.
   * prix : relevés { article, magasin, prix, date } ; le plus récent l'emporte.
   * trajets : { [magasin]: coût aller-retour }.
   * Un magasin à qui il manque un prix ou un trajet est « incomplet » et classé après les autres.
   */
  comparerMagasins(panier, prix, trajets) {
    const derniers = {};
    prix.forEach((p) => {
      const m = (derniers[p.magasin] = derniers[p.magasin] || {});
      const cle = Courses.cle(p.article);
      if (!m[cle] || p.date >= m[cle].date) m[cle] = p;
    });
    return Object.keys(derniers).map((magasin) => {
      const manquants = [];
      let articles = 0;
      panier.forEach((a) => {
        const p = derniers[magasin][Courses.cle(a.article)];
        if (p) articles += Math.round(p.prix * a.quantite);
        else manquants.push(a.article);
      });
      const trajet = Object.prototype.hasOwnProperty.call(trajets, magasin) ? trajets[magasin] : null;
      return {
        magasin, articles, trajet, total: articles + (trajet || 0), manquants,
        complet: manquants.length === 0 && trajet !== null,
      };
    }).sort((a, b) => Number(b.complet) - Number(a.complet)
      || a.manquants.length - b.manquants.length || a.total - b.total);
  },

  /** « Pâtes » et « pates » désignent le même article. */
  cle(texte) {
    return String(texte).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
  },
});
