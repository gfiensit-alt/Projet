/**
 * Seules fonctions appelées par l'interface, via google.script.run.
 * Chacune vérifie l'identité, contrôle les données reçues, puis répond
 * { ok: true, donnees } ou { ok: false, code, message }.
 */
function doGet() {
  try {
    Acces.exigerMembre();
  } catch (e) {
    const message = e instanceof ErreurApp ? e.message : 'Application indisponible.';
    return HtmlService.createHtmlOutput(`<p style="font:16px system-ui;padding:24px">${message}</p>`);
  }
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Budget familial 2027')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/** Insère un fichier HTML dans un autre : <?!= inclure_('Styles') ?> */
function inclure_(nom) {
  return HtmlService.createHtmlOutputFromFile(nom).getContent();
}

function repondre_(nom, bloc) {
  try {
    return { ok: true, donnees: bloc(Acces.exigerMembre()) };
  } catch (e) {
    if (e instanceof ErreurApp) return { ok: false, code: e.code, message: e.message };
    // Le journal d'exécution est lisible par le propriétaire du script : ni contenu, ni message d'erreur brut.
    console.error(`${nom} : ${e && e.name}`);
    return { ok: false, code: 'INTERNE', message: 'Une erreur est survenue. Rien n’a été confirmé, réessayez.' };
  }
}

function apiCharger(demande) {
  return repondre_('apiCharger', () => {
    const { mois } = demande || {};
    return Service.charger(mois ? Valider.mois(mois) : null);
  });
}

/** Interrogée régulièrement par le navigateur : ne lit aucune feuille. */
function apiVersions() {
  return repondre_('apiVersions', () => Service.versions());
}

function apiAjouterOperation(d) {
  return repondre_('apiAjouterOperation', (auteur) => Service.ajouterOperation(Valider.portee(d.portee), {
    id: Valider.idClient(d.id),
    date: Valider.date(d.date),
    ongletId: Valider.texte(d.ongletId, 'L’onglet'),
    libelle: Valider.texte(d.libelle, 'Le libellé'),
    montant: Valider.montant(d.montant),
    magasin: Valider.texte(d.magasin, 'Le magasin', 60, false),
  }, auteur));
}

function apiSupprimer(d) {
  return repondre_('apiSupprimer', (auteur) => Service.supprimer(
    Valider.portee(d.portee),
    Valider.choix(d.table, ['Operations', 'Courses'], 'Le type'),
    Valider.texte(d.id, 'L’identifiant'),
    auteur,
  ));
}

function apiEnregistrerOnglet(d) {
  return repondre_('apiEnregistrerOnglet', (auteur) => {
    const type = Valider.choix(d.type, ['depense', 'recette', 'objectif'], 'Le type');
    const objectif = type === 'objectif';
    return Service.enregistrerOnglet(Valider.portee(d.portee), {
      id: Valider.idClient(d.id),
      nom: Valider.texte(d.nom, 'Le nom', 40),
      type,
      budgetMensuel: objectif ? 0 : Valider.montant(d.budgetMensuel, 'Le budget', 0),
      cible: objectif ? Valider.montant(d.cible, 'La cible') : 0,
      echeance: objectif && d.echeance ? Valider.date(d.echeance) : '',
      actif: d.actif !== false,
    }, auteur);
  });
}

function apiEnregistrerFacture(d) {
  return repondre_('apiEnregistrerFacture', (auteur) => {
    const jour = Valider.montant(d.jourEcheance, 'Le jour d’échéance');
    if (jour > 31) throw new ErreurApp('INVALIDE', 'Le jour d’échéance va de 1 à 31.');
    return Service.enregistrerFacture({
      id: Valider.idClient(d.id),
      libelle: Valider.texte(d.libelle, 'Le libellé', 60),
      montant: Valider.montant(d.montant),
      jourEcheance: jour,
      ongletId: Valider.texte(d.ongletId, 'L’onglet'),
      actif: d.actif !== false,
    }, auteur);
  });
}

function apiBasculerPaiement(d) {
  return repondre_('apiBasculerPaiement', (auteur) => Service.basculerPaiement({
    factureId: Valider.texte(d.factureId, 'La facture'),
    mois: Valider.mois(d.mois),
    payee: d.payee === true,
  }, auteur));
}

function apiAjouterCourse(d) {
  return repondre_('apiAjouterCourse', (auteur) => Service.ajouterCourse(Valider.portee(d.portee), {
    id: Valider.idClient(d.id),
    liste: Valider.texte(d.liste, 'La liste', 40, false),
    article: Valider.texte(d.article, 'L’article', 80),
    quantite: Valider.quantite(d.quantite),
    unite: Valider.texte(d.unite, 'L’unité', 15, false),
  }, auteur));
}

function apiCocherCourse(d) {
  return repondre_('apiCocherCourse', () => Service.cocherCourse(
    Valider.portee(d.portee), Valider.texte(d.id, 'L’identifiant'), d.coche === true,
  ));
}

function apiLireTicket(d) {
  return repondre_('apiLireTicket', () => Ocr.lireTicket(d.base64, d.type));
}

/** Crée le fichier privé dans le Drive de la personne connectée. Sans effet s'il existe déjà. */
function apiCreerEspacePrive() {
  return repondre_('apiCreerEspacePrive', () => safeWrite_('prive', () => {
    if (!Classeurs.id('prive')) {
      const classeur = SpreadsheetApp.create('Budget 2027 (privé, ne pas partager)');
      PropertiesService.getUserProperties().setProperty('ID_FICHIER_PRIVE', classeur.getId());
    }
    Classeurs.installer('prive');
    return { pret: true };
  }));
}
