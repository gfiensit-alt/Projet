/**
 * Configuration et erreurs communes.
 *
 * Règle de nommage importante : dans une Web App, toute fonction globale dont le
 * nom ne finit pas par « _ » est appelable depuis le navigateur. Seuls Api.gs et
 * Migration_V3.gs en déclarent ; tout le reste vit dans des objets ou finit par « _ ».
 */
const CONFIG = Object.freeze({
  ANNEE: 2027,
  FUSEAU: 'Africa/Abidjan',
  SEUIL_ALERTE: 0.8,
  ATTENTE_VERROU_MS: 10000,
  /** Courte à dessein : une retouche faite à la main dans la feuille apparaît en 10 min au plus. */
  DUREE_CACHE_S: 600,
  TAILLE_MAX_TICKET_OCTETS: 8 * 1024 * 1024,
});

/** Propriétés du script, à saisir dans « Paramètres du projet ». */
const PROPRIETES = Object.freeze({
  FEUILLE_COMMUNE: 'ID_FEUILLE_COMMUNE',
  EMAILS: 'EMAILS_AUTORISES',
  FEUILLE_COMMUNE_V3: 'ID_FEUILLE_COMMUNE_V3',
});

/** Erreur dont le message peut être montré tel quel à l'utilisateur. */
class ErreurApp extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ErreurApp';
    this.code = code;
  }
}

function proprieteScript_(cle) {
  const valeur = PropertiesService.getScriptProperties().getProperty(cle);
  if (!valeur) {
    throw new ErreurApp('CONFIGURATION', `Propriété du script manquante : ${cle}.`);
  }
  return valeur.trim();
}
