/**
 * Faux services Google, en mémoire, pour exécuter les vrais fichiers .gs dans Node.
 * Un « monde » contient Drive, les caches et les propriétés. Chaque appel de monde.executer()
 * repart d'un contexte neuf, comme une exécution Apps Script.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const DOSSIER = path.join(__dirname, '..', 'src');
const SCRIPTS = fs.readdirSync(DOSSIER).filter((f) => f.endsWith('.gs')).sort()
  .map((f) => new vm.Script(fs.readFileSync(path.join(DOSSIER, f), 'utf8'), { filename: f }));

class Feuille {
  constructor(monde, nom, valeurs = [], id = 0) {
    Object.assign(this, { monde, nom, valeurs, id, max: Math.max(1000, valeurs.length) });
  }
  getName() { return this.nom; }
  getSheetId() { return this.id; }
  getLastRow() { return this.valeurs.length; }
  getLastColumn() { return Math.max(0, ...this.valeurs.map((l) => l.length)); }
  getMaxRows() { return this.max; }
  insertRowsAfter(_, n) { this.max += n; }
  setFrozenRows() {}
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getRange(l, c, nl = 1, nc = 1) {
    if (l + nl - 1 > this.max) throw new Error('Plage hors de la feuille');
    const f = this;
    return {
      setNumberFormat() {},
      getValues() {
        f.monde.compteurs.lectures++;
        return Array.from({ length: nl }, (_, i) => Array.from({ length: nc }, (__, j) => {
          const v = (f.valeurs[l - 1 + i] || [])[c - 1 + j];
          return v === undefined ? '' : v;
        }));
      },
      setValues(v) {
        if (f.monde.panneEcriture) throw new Error('panne Sheets');
        if (v.length !== nl || v.some((x) => x.length !== nc)) throw new Error('Dimensions incorrectes');
        f.monde.ecritures.push({ feuille: f.nom, ligne: l, lignes: nl, verrou: f.monde.verrou });
        v.forEach((ligne, i) => {
          const cible = (f.valeurs[l - 1 + i] = f.valeurs[l - 1 + i] || []);
          ligne.forEach((x, j) => { cible[c - 1 + j] = x; });
        });
      },
    };
  }
}

function creerMonde({ membres = ['awa@example.com', 'koffi@example.com'] } = {}) {
  const monde = {
    fichiers: new Map(), scriptProps: {}, userProps: {}, scriptCache: new Map(), userCaches: {},
    verrou: false, verrouPris: false, ecritures: [], compteurs: { lectures: 0 }, journal: [], maintenant: null,
    texteOcr: '', panneOcr: false, panneEcriture: false, prochain: 1,
  };

  monde.creerFichier = ({ proprietaire, nom = 'x', feuilles = {}, editeurs = [], classeur = true }) => {
    const id = `fichier${String(monde.prochain++).padStart(25, '0')}`;
    monde.fichiers.set(id, {
      id, nom, proprietaire, editeurs, lecteurs: [], corbeille: false, acces: 'PRIVATE', creeLe: new Date(),
      feuilles: classeur ? Object.entries(feuilles).map(([n, v], i) => new Feuille(monde, n, v, i + 100)) : null,
    });
    return id;
  };

  const peutOuvrir = (f, email) => f && (f.proprietaire === email || f.editeurs.includes(email));

  const magasin = (obj) => ({
    getProperty: (k) => (k in obj ? obj[k] : null),
    getProperties: () => ({ ...obj }),
    setProperty: (k, v) => { obj[k] = String(v); },
    setProperties: (o) => { Object.entries(o).forEach(([k, v]) => { obj[k] = String(v); }); },
  });

  const cache = (map) => ({
    get: (k) => (map.has(k) ? map.get(k) : null),
    getAll: (ks) => Object.fromEntries(ks.filter((k) => map.has(k)).map((k) => [k, map.get(k)])),
    putAll: (o) => Object.entries(o).forEach(([k, v]) => {
      if (k.length > 250) throw new Error('Clé trop longue');
      if (Buffer.byteLength(v) > 100 * 1024) throw new Error('Argument too large: value');
      map.set(k, v);
    }),
    remove: (k) => { map.delete(k); },
  });

  /** Exécute fn(contexte) en tant que `email`. `effectif` simule un mauvais déploiement. */
  monde.contexte = (email, { effectif = email } = {}) => {
    const classeur = (f) => ({
      getId: () => f.id,
      getSpreadsheetTimeZone: () => f.fuseau || 'Africa/Abidjan',
      setSpreadsheetTimeZone: (z) => { f.fuseau = z; },
      getSheets: () => f.feuilles,
      getSheetByName: (n) => f.feuilles.find((x) => x.nom === n) || null,
      insertSheet: (n) => { const x = new Feuille(monde, n, [], f.feuilles.length + 100); f.feuilles.push(x); return x; },
    });
    const fichier = (f) => ({
      getOwner: () => ({ getEmail: () => f.proprietaire }),
      getEditors: () => f.editeurs, getViewers: () => f.lecteurs,
      getSharingAccess: () => f.acces, isTrashed: () => f.corbeille,
      setTrashed: (v) => { f.corbeille = v; }, getDateCreated: () => f.creeLe,
    });
    const ouvrir = (id) => {
      const f = monde.fichiers.get(id);
      if (!peutOuvrir(f, effectif)) throw new Error('Accès refusé');
      return f;
    };
    const DateSimulee = class extends Date {
      constructor(...a) { if (a.length || !monde.maintenant) super(...a); else super(monde.maintenant); }
      static now() { return monde.maintenant ? new Date(monde.maintenant).getTime() : Date.now(); }
    };
    const consigner = (...a) => monde.journal.push(a.join(' '));
    const ctx = vm.createContext({
      Date: DateSimulee,
      console: { log: consigner, warn: consigner, error: consigner },
      Session: {
        getActiveUser: () => ({ getEmail: () => email }),
        getEffectiveUser: () => ({ getEmail: () => effectif }),
      },
      PropertiesService: {
        getScriptProperties: () => magasin(monde.scriptProps),
        getUserProperties: () => magasin((monde.userProps[effectif] = monde.userProps[effectif] || {})),
      },
      CacheService: {
        getScriptCache: () => cache(monde.scriptCache),
        getUserCache: () => cache((monde.userCaches[effectif] = monde.userCaches[effectif] || new Map())),
      },
      LockService: {
        getScriptLock: () => ({
          tryLock: () => { if (monde.verrouPris) return false; monde.verrou = true; return true; },
          releaseLock: () => { monde.verrou = false; },
        }),
      },
      SpreadsheetApp: {
        openById: (id) => classeur(ouvrir(id)),
        create: (nom) => classeur(monde.fichiers.get(monde.creerFichier({ proprietaire: effectif, nom }))),
        flush() {},
      },
      DriveApp: {
        Access: { PRIVATE: 'PRIVATE' },
        getFileById: (id) => fichier(ouvrir(id)),
        getFilesByName: (nom) => {
          const l = [...monde.fichiers.values()].filter((f) => f.nom === nom && !f.corbeille && peutOuvrir(f, effectif));
          return { hasNext: () => l.length > 0, next: () => fichier(l.shift()) };
        },
      },
      Drive: { Files: { create: (meta) => ({ id: monde.creerFichier({ proprietaire: effectif, nom: meta.name, classeur: false }) }) } },
      DocumentApp: {
        openById: () => {
          if (monde.panneOcr) throw new Error('panne OCR');
          return { getBody: () => ({ getText: () => monde.texteOcr }) };
        },
      },
      Utilities: {
        formatDate: (d, fuseau) => new Intl.DateTimeFormat('en-CA', { timeZone: fuseau }).format(d),
        getUuid: () => `uuid-${monde.prochain++}`,
        newBlob: () => ({}), base64Decode: () => [],
      },
      HtmlService: { createHtmlOutput: (html) => ({ html }) },
    });
    SCRIPTS.forEach((s) => s.runInContext(ctx));
    return ctx;
  };

  /** Appelle une fonction globale comme google.script.run : arguments et réponse passent par JSON. */
  monde.appeler = (email, nom, donnees, options) => {
    const ctx = monde.contexte(email, options);
    ctx.__d = donnees === undefined ? 'undefined' : JSON.stringify(donnees);
    const r = vm.runInContext(`JSON.stringify(${nom}(__d === 'undefined' ? undefined : JSON.parse(__d)))`, ctx);
    return r === undefined ? undefined : JSON.parse(r);
  };

  /** Évalue une expression dans un contexte neuf (accès aux const Budget, Dao…). */
  monde.evaluer = (email, code) => vm.runInContext(code, monde.contexte(email));

  monde.commun = monde.creerFichier({ proprietaire: membres[0], editeurs: membres.slice(1), nom: 'commun' });
  monde.scriptProps.ID_FEUILLE_COMMUNE = monde.commun;
  monde.scriptProps.EMAILS_AUTORISES = membres.join(', ');
  monde.feuille = (id, nom) => monde.fichiers.get(id).feuilles.find((f) => f.nom === nom);
  return monde;
}

/** Modules purs (Budget, Courses, Dates, Ticket, Valider) pour les tests unitaires. */
function modulesPurs() {
  const ctx = creerMonde().contexte('awa@example.com');
  const brut = vm.runInContext('({ Budget, Courses, Dates, Ticket, Valider, MigrationV3 })', ctx);
  return brut;
}

/** Compare sans tenir compte du contexte d'origine des objets. */
const simple = (x) => JSON.parse(JSON.stringify(x));

module.exports = { creerMonde, modulesPurs, simple, DOSSIER };
