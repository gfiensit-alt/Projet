/** Lecture d'un ticket par l'OCR gratuit de Google Drive. */
const Ocr = Object.freeze({
  NOM_TEMPORAIRE: 'budget-familial-ocr-temporaire',
  TYPES: ['image/jpeg', 'image/png', 'application/pdf'],

  lireTicket(base64, type) {
    if (!Ocr.TYPES.includes(type)) throw new ErreurApp('INVALIDE', 'Envoyez une photo JPEG ou PNG, ou un PDF.');
    if (typeof base64 !== 'string' || !base64 || base64.length * 0.75 > CONFIG.TAILLE_MAX_TICKET_OCTETS) {
      throw new ErreurApp('INVALIDE', 'La photo est vide ou dépasse 8 Mo.');
    }
    Ocr.nettoyerRestes_();
    const image = Utilities.newBlob(Utilities.base64Decode(base64), type, Ocr.NOM_TEMPORAIRE);
    let tempFile = null;
    let texte = '';
    try {
      const cree = Drive.Files.create(
        { name: Ocr.NOM_TEMPORAIRE, mimeType: 'application/vnd.google-apps.document' },
        image,
        { ocrLanguage: 'fr', fields: 'id' },
      );
      tempFile = DriveApp.getFileById(cree.id);
      texte = DocumentApp.openById(cree.id).getBody().getText();
    } finally {
      if (tempFile) tempFile.setTrashed(true);
    }
    return { montant: Ticket.montant(texte) };
  },

  /**
   * Si Google coupe l'exécution net (6 min) ou crée le document sans répondre, le « finally » ne suffit pas.
   * On jette donc aussi, à chaque lecture, nos restes de plus de dix minutes.
   */
  nettoyerRestes_() {
    const limite = Date.now() - 10 * 60 * 1000;
    const moi = Session.getActiveUser().getEmail().toLowerCase();
    const fichiers = DriveApp.getFilesByName(Ocr.NOM_TEMPORAIRE);
    while (fichiers.hasNext()) {
      const f = fichiers.next();
      const proprietaire = f.getOwner();
      if (proprietaire && proprietaire.getEmail().toLowerCase() === moi && f.getDateCreated().getTime() < limite) {
        f.setTrashed(true);
      }
    }
  },
});
