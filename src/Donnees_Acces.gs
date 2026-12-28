/**
 * Qui parle, et a-t-il le droit d'ouvrir ce fichier ?
 * La Web App doit être déployée avec « Exécuter en tant que : utilisateur qui accède à l'application ».
 */
const Acces = Object.freeze({
  /** Adresse de la personne connectée. Refuse toute personne hors du couple. */
  exigerMembre() {
    const email = Session.getActiveUser().getEmail().trim().toLowerCase();
    if (!email) {
      throw new ErreurApp('ACCES_REFUSE', 'Google ne transmet pas votre adresse. Reconnectez-vous puis rouvrez l’application.');
    }
    // Un déploiement « Exécuter en tant que : moi » ouvrirait les fichiers privés du développeur à tout le monde.
    if (Session.getEffectiveUser().getEmail().trim().toLowerCase() !== email) {
      throw new ErreurApp('DEPLOIEMENT', 'Déploiement incorrect : choisissez « Exécuter en tant que : utilisateur qui accède à l’application ».');
    }
    const autorises = proprieteScript_(PROPRIETES.EMAILS).split(/[,;\s]+/).filter(Boolean).map((e) => e.toLowerCase());
    if (!autorises.includes(email)) throw new ErreurApp('ACCES_REFUSE', 'Ce compte n’a pas accès à ce budget.');
    return email;
  },

  /** Le fichier privé appartient à la personne connectée et n'est partagé avec personne. */
  exigerFichierPrive(idFichier) {
    const email = Acces.exigerMembre();
    let fichier;
    try {
      fichier = DriveApp.getFileById(idFichier);
    } catch (e) {
      throw new ErreurApp('PRIVE_INTROUVABLE', 'Votre fichier privé est introuvable ou ne vous appartient pas.');
    }
    const proprietaire = fichier.getOwner();
    if (!proprietaire || proprietaire.getEmail().toLowerCase() !== email) {
      throw new ErreurApp('ACCES_REFUSE', 'Votre fichier privé est introuvable ou ne vous appartient pas.');
    }
    if (fichier.isTrashed()) {
      throw new ErreurApp('PRIVE_CORBEILLE', 'Votre fichier privé est dans la corbeille de Drive. Restaurez-le pour continuer.');
    }
    if (fichier.getSharingAccess() !== DriveApp.Access.PRIVATE
        || fichier.getEditors().length > 0 || fichier.getViewers().length > 0) {
      throw new ErreurApp('PRIVE_PARTAGE', 'Votre fichier privé est partagé avec quelqu’un. Retirez ce partage dans Drive pour continuer.');
    }
    return fichier;
  },
});

/** Ouvre au plus une fois par exécution la feuille commune et le fichier privé. */
const Classeurs = {
  ouverts_: {},

  id(portee) {
    return portee === 'commun'
      ? proprieteScript_(PROPRIETES.FEUILLE_COMMUNE)
      : PropertiesService.getUserProperties().getProperty('ID_FICHIER_PRIVE');
  },

  ouvrir(portee) {
    if (this.ouverts_[portee]) return this.ouverts_[portee];
    const id = this.id(portee);
    if (portee === 'prive') {
      if (!id) throw new ErreurApp('PRIVE_ABSENT', 'Votre espace privé n’est pas encore créé.');
      Acces.exigerFichierPrive(id);
    }
    this.ouverts_[portee] = SpreadsheetApp.openById(id);
    return this.ouverts_[portee];
  },

  /** Crée les feuilles V4 manquantes. Ne modifie ni ne supprime jamais une feuille existante. */
  installer(portee) {
    const classeur = this.ouvrir(portee);
    // Pour qu'une date retapée à la main soit relue au bon jour.
    classeur.setSpreadsheetTimeZone(CONFIG.FUSEAU);
    const creees = [];
    tablesDe_(portee).forEach((table) => {
      const { feuille, colonnes } = SCHEMA[table];
      if (classeur.getSheetByName(feuille)) return;
      const entetes = Object.keys(colonnes);
      const f = classeur.insertSheet(feuille);
      // Format texte : Sheets ne transforme pas « 2027-03-01 » en date.
      entetes.forEach((nom, i) => {
        if (colonnes[nom] === 'texte') f.getRange(1, i + 1, f.getMaxRows(), 1).setNumberFormat('@');
      });
      f.getRange(1, 1, 1, entetes.length).setValues([entetes]);
      f.setFrozenRows(1);
      creees.push(feuille);
    });
    return creees;
  },
};
