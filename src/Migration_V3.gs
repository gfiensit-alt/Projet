/**
 * Passage de la version 3 à la version 4.
 * Les fichiers de la version 3 sont uniquement lus. Tout est copié dans les feuilles V4_*.
 *
 * CORRESPONDANCE_V3 est vide à dessein : elle doit être remplie d'après la vraie structure
 * de la version 3. Tant qu'elle l'est, l'import refuse de démarrer. Exemple de règle :
 *
 *   { feuille: 'NomDeLOngletV3', ligneEntete: 1, vers: 'Operations',
 *     colonnes: { date: 'Date', montant: 'Montant', libelle: 'Libellé', ongletId: 'Catégorie' },
 *     constantes: {} }
 *
 * - colonnes : champ V4 -> en-tête V3. Pour ongletId, l'en-tête contient le NOM de l'onglet budgétaire.
 * - constantes : champ V4 -> valeur fixe (pour ongletId, là encore un nom).
 * - Les règles vers « Onglets » passent en premier.
 * - Pour le privé, écrire indice: 1 au lieu de feuille : le code est lisible par les deux conjoints,
 *   il ne doit donc contenir aucun nom d'onglet privé.
 */
const CORRESPONDANCE_V3 = Object.freeze({ commun: [], prive: [] });

/** Étape 1, dans l'éditeur : crée les feuilles V4_* dans la feuille commune. */
function installerV4() {
  const creees = safeWrite_('commun', () => Classeurs.installer('commun'));
  console.log(creees.length ? `Feuilles créées : ${creees.join(', ')}` : 'Tout était déjà en place.');
}

/** Étape 2, dans l'éditeur : affiche la structure de la feuille commune v3, sans aucune donnée. */
function inspecterCommunV3() {
  Acces.exigerMembre();
  const classeur = SpreadsheetApp.openById(proprieteScript_(PROPRIETES.FEUILLE_COMMUNE_V3));
  console.log(JSON.stringify(MigrationV3.inspecter(classeur, false), null, 2));
}

/** Étape 3, dans l'éditeur : essai à blanc. Compte les lignes et n'écrit rien. */
function simulerMigrationCommune() {
  console.log(JSON.stringify(MigrationV3.importerCommun(true), null, 2));
}

/** Étape 4, dans l'éditeur : import réel. Relancer ne crée pas de doublon. */
function migrerCommun() {
  console.log(JSON.stringify(MigrationV3.importerCommun(false), null, 2));
}

/** Depuis l'application : structure du fichier privé v3, montrée à son seul propriétaire. */
function apiInspecterPriveV3(d) {
  return repondre_('apiInspecterPriveV3', () => {
    const id = MigrationV3.idDepuisLien(d.fichier);
    Acces.exigerFichierPrive(id);
    return MigrationV3.inspecter(SpreadsheetApp.openById(id), true);
  });
}

/** Depuis l'application : chaque conjoint importe son propre fichier privé. */
function apiMigrerPriveV3(d) {
  return repondre_('apiMigrerPriveV3', () => {
    const id = MigrationV3.idDepuisLien(d.fichier);
    Acces.exigerFichierPrive(id);
    return MigrationV3.importer('prive', SpreadsheetApp.openById(id), CORRESPONDANCE_V3.prive, d.simulation !== false);
  });
}

const MigrationV3 = Object.freeze({
  idDepuisLien(texte) {
    const m = /[-\w]{25,}/.exec(String(texte || ''));
    if (!m) throw new ErreurApp('INVALIDE', 'Collez le lien complet du fichier Google Sheets.');
    return m[0];
  },

  /** Titres, dimensions et première ligne. Toute cellule qui contient un chiffre est masquée. */
  inspecter(classeur, masquerTitres) {
    return classeur.getSheets().map((f, i) => ({
      indice: i + 1,
      titre: masquerTitres ? `Onglet privé ${i + 1}` : f.getName(),
      lignes: f.getLastRow(),
      colonnes: f.getLastColumn(),
      entetes: f.getLastRow() === 0 ? [] : f.getRange(1, 1, 1, f.getLastColumn()).getValues()[0]
        .map((v) => (typeof v === 'string' && !/\d/.test(v) ? v : `(${typeof v})`)),
    }));
  },

  importerCommun(simulation) {
    Acces.exigerMembre();
    const source = SpreadsheetApp.openById(proprieteScript_(PROPRIETES.FEUILLE_COMMUNE_V3));
    return MigrationV3.importer('commun', source, CORRESPONDANCE_V3.commun, simulation);
  },

  /**
   * Renvoie un bilan par règle : lignes lues, importées, déjà présentes, rejetées (numéro et motif),
   * et le total en FCFA. Si une seule ligne est rejetée, rien n'est écrit.
   */
  importer(portee, source, regles, simulation) {
    if (!regles.length) {
      throw new ErreurApp('CORRESPONDANCE', 'La correspondance avec la version 3 n’est pas encore remplie. Rien n’a été importé.');
    }
    return safeWrite_(portee, () => {
      const onglets = new Map(Dao.lire(portee, 'Onglets').map((o) => [Courses.cle(o.nom), o.id]));
      const lots = regles.slice()
        .sort((a, b) => Number(b.vers === 'Onglets') - Number(a.vers === 'Onglets'))
        .map((regle) => MigrationV3.lireRegle_(portee, source, regle, onglets));
      const rejets = lots.reduce((s, l) => s + l.bilan.rejets.length, 0);
      const ecrire = !simulation && rejets === 0;
      lots.forEach((l) => {
        if (!ecrire) return;
        l.bilan.importees = Dao.ajouter(portee, l.vers, l.objets);
        l.bilan.dejaPresentes = l.objets.length - l.bilan.importees;
      });
      return { simulation, ecrit: ecrire, bilans: lots.map((l) => l.bilan) };
    });
  },

  lireRegle_(portee, source, regle, onglets) {
    if (portee === 'prive' && regle.feuille) throw new Error('Règle privée : utiliser indice, pas feuille.');
    const feuille = regle.indice ? source.getSheets()[regle.indice - 1] : source.getSheetByName(regle.feuille);
    if (!feuille) throw new ErreurApp('CORRESPONDANCE', 'Une feuille citée dans la correspondance est introuvable.');
    const valeurs = feuille.getDataRange().getValues();
    // Minuit à Paris est la veille à Abidjan : les dates se lisent dans le fuseau de leur propre feuille.
    const fuseau = source.getSpreadsheetTimeZone();
    const debut = regle.ligneEntete || 1;
    const entetes = (valeurs[debut - 1] || []).map((v) => String(v).trim());
    const { colonnes } = SCHEMA[regle.vers];
    const positions = Object.entries(regle.colonnes).map(([champ, entete]) => {
      const position = entetes.indexOf(entete);
      if (!colonnes[champ] || position < 0) {
        throw new ErreurApp('CORRESPONDANCE', `Colonne « ${entete} » introuvable pour ${regle.vers}.${champ}.`);
      }
      return [champ, position];
    });

    const objets = [];
    const rejets = [];
    let lues = 0;
    valeurs.slice(debut).forEach((ligne, i) => {
      if (ligne.every((v) => v === '')) return;
      lues++;
      const numero = debut + i + 1;
      try {
        const objet = { id: `v3:${feuille.getSheetId()}:${numero}`, supprimeLe: '' };
        if (colonnes.actif) objet.actif = true;
        Object.entries(regle.constantes || {}).forEach(([c, v]) => { objet[c] = v; });
        positions.forEach(([champ, p]) => { objet[champ] = MigrationV3.convertir(ligne[p], colonnes[champ], champ, fuseau); });
        MigrationV3.completer_(regle.vers, objet, onglets);
        objets.push(objet);
      } catch (e) {
        if (!(e instanceof ErreurApp)) throw e;
        rejets.push({ ligne: numero, motif: e.message });
      }
    });
    const bilan = {
      source: portee === 'prive' ? `Onglet privé ${regle.indice}` : feuille.getName(),
      vers: regle.vers, lues, valides: objets.length, importees: 0, dejaPresentes: 0, rejets,
    };
    if (colonnes.montant) bilan.totalFcfa = objets.reduce((s, o) => s + o.montant, 0);
    return { vers: regle.vers, objets, bilan };
  },

  completer_(table, objet, onglets) {
    if (table === 'Onglets') {
      if (!objet.nom) throw new ErreurApp('REJET', 'nom vide');
      if (!['depense', 'recette', 'objectif'].includes(objet.type)) throw new ErreurApp('REJET', 'type inconnu');
      const cle = Courses.cle(objet.nom);
      // Déjà importé, ou créé à la main dans la v4 : dans les deux cas le nom reste rattaché à l'existant.
      if (!onglets.has(cle)) onglets.set(cle, objet.id);
      else if (onglets.get(cle) !== objet.id) throw new ErreurApp('REJET', 'un onglet porte déjà ce nom');
    }
    if (SCHEMA[table].colonnes.ongletId) {
      const id = onglets.get(Courses.cle(objet.ongletId || ''));
      if (!id) throw new ErreurApp('REJET', 'onglet budgétaire inconnu');
      objet.ongletId = id;
    }
    if (table === 'Operations' && !objet.date) throw new ErreurApp('REJET', 'date vide');
  },

  /** Une valeur illisible est rejetée, jamais devinée ni remplacée par zéro. */
  convertir(valeur, type, champ, fuseau = CONFIG.FUSEAU) {
    if (type === 'booleen') return valeur === true || /^(true|vrai|oui|x|1)$/i.test(String(valeur).trim());
    if (type === 'entier') {
      if (typeof valeur === 'number' && Number.isInteger(valeur)) return valeur;
      const t = String(valeur).replace(/\s/g, '').replace(/(fcfa|cfa|xof|f)$/i, '');
      if (/^-?\d+$/.test(t)) return Number(t);
      if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ''));
      throw new ErreurApp('REJET', `${champ} illisible`);
    }
    if (type === 'nombre') {
      const n = typeof valeur === 'number' ? valeur : Number(String(valeur).trim().replace(',', '.') || NaN);
      if (!Number.isFinite(n)) throw new ErreurApp('REJET', `${champ} illisible`);
      return n;
    }
    if (champ === 'date' || champ === 'echeance') {
      if (Object.prototype.toString.call(valeur) === '[object Date]') return Horloge.dateIso(valeur, fuseau);
      const t = String(valeur).trim();
      if (!t && champ === 'echeance') return '';
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
      const iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t;
      if (!Dates.estValide(iso)) throw new ErreurApp('REJET', `${champ} illisible`);
      return iso;
    }
    return String(valeur).trim();
  },
});
