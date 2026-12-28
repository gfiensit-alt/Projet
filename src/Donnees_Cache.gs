/**
 * Cache par table et par version.
 * Le numéro de version fait partie de la clé : un lecteur parti avant une écriture ne peut
 * ranger ses données périmées que sous l'ancien numéro, que plus personne ne lit.
 * Commun : ScriptCache et propriétés du script. Privé : UserCache et propriétés de l'utilisateur.
 */
const Versions = Object.freeze({
  magasin_(portee) {
    return portee === 'commun' ? PropertiesService.getScriptProperties() : PropertiesService.getUserProperties();
  },

  /** { Onglets: 4, Operations: 12, … } */
  toutes(portee) {
    const props = Versions.magasin_(portee).getProperties();
    return tablesDe_(portee).reduce((acc, t) => {
      acc[t] = Number(props[`VERSION_${t}`] || 0);
      return acc;
    }, {});
  },

  /** Augmente à chaque écriture : c'est ce nombre que le navigateur compare. */
  globale(portee) {
    return Object.values(Versions.toutes(portee)).reduce((s, v) => s + v, 0);
  },

  /** À appeler sous verrou uniquement. */
  incrementer(portee, tables) {
    const actuelles = Versions.toutes(portee);
    const nouvelles = {};
    tables.forEach((t) => { nouvelles[`VERSION_${t}`] = String(actuelles[t] + 1); });
    Versions.magasin_(portee).setProperties(nouvelles);
    tables.forEach((t) => CacheTables.oublier(portee, t, actuelles[t]));
  },
});

const CacheTables = Object.freeze({
  /** 100 Ko maximum par clé : 30 000 caractères tiennent toujours, même accentués. */
  MORCEAU: 30000,

  cache_(portee) {
    return portee === 'commun' ? CacheService.getScriptCache() : CacheService.getUserCache();
  },

  cle_(portee, table, version) {
    return `v4:${portee}:${Classeurs.id(portee)}:${table}:${version}`;
  },

  lire(portee, table, version) {
    const cache = CacheTables.cache_(portee);
    const cle = CacheTables.cle_(portee, table, version);
    const nombre = Number(cache.get(cle));
    if (!nombre) return null;
    const cles = Array.from({ length: nombre }, (_, i) => `${cle}:${i}`);
    const morceaux = cache.getAll(cles);
    // Google peut évincer un morceau à tout moment : dans ce cas on relit la feuille.
    if (cles.some((c) => typeof morceaux[c] !== 'string')) return null;
    return JSON.parse(cles.map((c) => morceaux[c]).join(''));
  },

  ecrire(portee, table, version, lignes) {
    const cle = CacheTables.cle_(portee, table, version);
    const json = JSON.stringify(lignes);
    const valeurs = {};
    let n = 0;
    for (let i = 0; i < json.length; i += CacheTables.MORCEAU) {
      valeurs[`${cle}:${n++}`] = json.slice(i, i + CacheTables.MORCEAU);
    }
    valeurs[cle] = String(n);
    try {
      CacheTables.cache_(portee).putAll(valeurs, CONFIG.DUREE_CACHE_S);
    } catch (e) {
      // Le cache est un confort : s'il refuse, l'application continue sans lui.
      console.warn(`Cache indisponible (${portee})`);
    }
  },

  oublier(portee, table, version) {
    CacheTables.cache_(portee).remove(CacheTables.cle_(portee, table, version));
  },
});
