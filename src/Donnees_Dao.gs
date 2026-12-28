/** Seul module qui lit et écrit les feuilles V4, toujours par lot. */
const Dao = Object.freeze({
  /** Lignes non supprimées d'une table, depuis le cache si possible. */
  lire(portee, table) {
    return Dao.lireTables(portee, [table])[table];
  },

  /** Plusieurs tables avec une seule lecture des numéros de version. */
  lireTables(portee, tables) {
    tables.forEach((t) => Dao.verifier_(portee, t));
    const sousVerrou = ecritureEnCours_ !== null;
    const versions = sousVerrou ? null : Versions.toutes(portee);
    return tables.reduce((acc, table) => {
      let lignes = sousVerrou ? null : CacheTables.lire(portee, table, versions[table]);
      if (!lignes) {
        lignes = Dao.lireFeuille_(portee, table).lignes.map((l) => l.objet).filter((o) => !o.supprimeLe);
        if (!sousVerrou) CacheTables.ecrire(portee, table, versions[table], lignes);
      }
      acc[table] = lignes;
      return acc;
    }, {});
  },

  /**
   * Ajoute des lignes en un seul setValues(). Une ligne dont l'identifiant existe déjà est ignorée :
   * renvoyer deux fois la même saisie ne crée pas de doublon.
   * Renvoie le nombre de lignes réellement ajoutées.
   */
  ajouter(portee, table, objets) {
    Dao.exigerVerrou_(portee, table);
    const { feuille, entetes, lignes } = Dao.lireFeuille_(portee, table);
    const connus = new Set(lignes.map((l) => l.objet.id));
    const nouveaux = objets.filter((o) => {
      if (!o.id) throw new Error(`Ligne sans identifiant (${table}).`);
      if (connus.has(o.id)) return false;
      connus.add(o.id);
      return true;
    });
    if (!nouveaux.length) return 0;
    const debut = feuille.getLastRow() + 1;
    const manquantes = debut + nouveaux.length - 1 - feuille.getMaxRows();
    if (manquantes > 0) feuille.insertRowsAfter(feuille.getMaxRows(), manquantes);
    ecritureEnCours_.tables.add(table);
    feuille.getRange(debut, 1, nouveaux.length, entetes.length)
      .setValues(nouveaux.map((o) => Dao.versLigne_(table, entetes, o, [])));
    return nouveaux.length;
  },

  /**
   * Modifie des lignes par identifiant : [{ id, …champs }]. Les lignes voisines sont regroupées,
   * et les autres lignes de la feuille ne sont pas réécrites.
   */
  modifier(portee, table, changements) {
    Dao.exigerVerrou_(portee, table);
    const { feuille, entetes, lignes } = Dao.lireFeuille_(portee, table);
    const parId = new Map(lignes.map((l) => [l.objet.id, l]));
    const touchees = new Map();
    changements.forEach((c) => {
      const ligne = parId.get(c.id);
      if (!ligne) throw new ErreurApp('INTROUVABLE', 'Cet élément n’existe plus.');
      Object.assign(ligne.objet, c);
      touchees.set(ligne.numero, Dao.versLigne_(table, entetes, ligne.objet, ligne.brut));
    });
    const numeros = Array.from(touchees.keys()).sort((a, b) => a - b);
    if (!numeros.length) return 0;
    ecritureEnCours_.tables.add(table);
    for (let i = 0; i < numeros.length;) {
      let j = i;
      while (numeros[j + 1] === numeros[j] + 1) j++;
      const bloc = numeros.slice(i, j + 1).map((n) => touchees.get(n));
      feuille.getRange(numeros[i], 1, bloc.length, entetes.length).setValues(bloc);
      i = j + 1;
    }
    return numeros.length;
  },

  /** Suppression douce : la ligne reste dans la feuille, avec sa date de suppression. */
  supprimer(portee, table, id) {
    return Dao.modifier(portee, table, [{ id, supprimeLe: Horloge.maintenant() }]);
  },

  /** Retrouve une ligne même supprimée. Sous verrou uniquement. */
  trouver(portee, table, id) {
    Dao.exigerVerrou_(portee, table);
    const l = Dao.lireFeuille_(portee, table).lignes.find((x) => x.objet.id === id);
    return l ? l.objet : null;
  },

  verifier_(portee, table) {
    if (!SCHEMA[table] || !SCHEMA[table].portees.includes(portee)) {
      throw new Error(`Table ${table} absente de la portée ${portee}.`);
    }
  },

  exigerVerrou_(portee, table) {
    Dao.verifier_(portee, table);
    if (!ecritureEnCours_ || ecritureEnCours_.portee !== portee) {
      throw new Error('Écriture refusée hors de safeWrite_().');
    }
  },

  lireFeuille_(portee, table) {
    const { feuille: nom, colonnes } = SCHEMA[table];
    const feuille = Classeurs.ouvrir(portee).getSheetByName(nom);
    if (!feuille) throw new ErreurApp('INSTALLATION', `La feuille ${nom} manque. Lancez l’installation de la version 4.`);
    const valeurs = feuille.getDataRange().getValues();
    const entetes = valeurs[0].map(String);
    const absentes = Object.keys(colonnes).filter((c) => !entetes.includes(c));
    if (absentes.length) {
      throw new ErreurApp('INSTALLATION', `Colonnes manquantes dans ${nom} : ${absentes.join(', ')}.`);
    }
    const lignes = [];
    for (let i = 1; i < valeurs.length; i++) {
      const objet = {};
      entetes.forEach((e, c) => {
        if (colonnes[e]) objet[e] = Dao.lireCellule_(valeurs[i][c], colonnes[e]);
      });
      if (objet.id) lignes.push({ numero: i + 1, objet, brut: valeurs[i] });
    }
    return { feuille, entetes, lignes };
  },

  lireCellule_(valeur, type) {
    if (type === 'booleen') return valeur === true || String(valeur).toLowerCase() === 'true';
    if (type === 'entier') return Math.round(Number(valeur)) || 0;
    if (type === 'nombre') return Number(valeur) || 0;
    // Une date retapée à la main dans la feuille redevient AAAA-MM-JJ.
    if (Object.prototype.toString.call(valeur) === '[object Date]') return Horloge.dateIso(valeur);
    return String(valeur).trim();
  },

  /** Les colonnes ajoutées à la main par l'utilisateur sont conservées telles quelles. */
  versLigne_(table, entetes, objet, brut) {
    const { colonnes } = SCHEMA[table];
    return entetes.map((e, c) => {
      if (!colonnes[e]) return brut[c] === undefined ? '' : brut[c];
      const v = objet[e];
      if (colonnes[e] === 'booleen') return v === true;
      if (colonnes[e] !== 'texte') return Number(v) || 0;
      const t = v === undefined || v === null ? '' : String(v);
      // Un libellé « =IMPORTXML(…) » doit rester du texte, pas devenir une formule.
      return /^[=+\-@']/.test(t) ? ` ${t}` : t;
    });
  },
});

const Horloge = Object.freeze({
  dateIso(date, fuseau = CONFIG.FUSEAU) {
    return Utilities.formatDate(date, fuseau, 'yyyy-MM-dd');
  },
  aujourdhui() {
    return Horloge.dateIso(new Date());
  },
  maintenant() {
    return new Date().toISOString();
  },
});
