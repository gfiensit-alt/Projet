/** Contrôle de tout ce qui vient du navigateur. Logique pure. */
const Valider = Object.freeze({
  refuser_(message) {
    throw new ErreurApp('INVALIDE', message);
  },

  texte(valeur, nom, max = 120, obligatoire = true) {
    const t = String(valeur === undefined || valeur === null ? '' : valeur).trim().replace(/\s+/g, ' ');
    if (obligatoire && !t) Valider.refuser_(`${nom} est obligatoire.`);
    if (t.length > max) Valider.refuser_(`${nom} dépasse ${max} caractères.`);
    return t;
  },

  /** Le FCFA n'a pas de centimes : entier uniquement. */
  montant(valeur, nom = 'Le montant', min = 1) {
    if (typeof valeur !== 'number' || !Number.isInteger(valeur) || valeur < min || valeur > 1e9) {
      Valider.refuser_(`${nom} doit être un nombre entier de FCFA${min > 0 ? ' supérieur à 0' : ''}.`);
    }
    return valeur;
  },

  quantite(valeur) {
    if (typeof valeur !== 'number' || !(valeur > 0) || valeur > 10000) Valider.refuser_('La quantité est invalide.');
    return valeur;
  },

  date(valeur) {
    if (!Dates.estValide(valeur)) Valider.refuser_('La date est invalide.');
    if (Number(valeur.slice(0, 4)) !== CONFIG.ANNEE) Valider.refuser_(`La date doit être en ${CONFIG.ANNEE}.`);
    return valeur;
  },

  mois(valeur) {
    if (!Dates.moisValide(valeur) || Number(valeur.slice(0, 4)) !== CONFIG.ANNEE) {
      Valider.refuser_(`Le mois doit être en ${CONFIG.ANNEE}.`);
    }
    return valeur;
  },

  /** Identifiant créé par le navigateur. Le « : » est réservé aux identifiants du serveur. */
  idClient(valeur) {
    if (typeof valeur !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(valeur)) Valider.refuser_('Identifiant invalide.');
    return valeur;
  },

  choix(valeur, choix, nom) {
    if (!choix.includes(valeur)) Valider.refuser_(`${nom} est invalide.`);
    return valeur;
  },

  portee(valeur) {
    return Valider.choix(valeur, ['commun', 'prive'], 'La portée');
  },
});
