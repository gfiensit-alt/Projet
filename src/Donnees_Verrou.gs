/** Écriture en cours : portée et tables touchées. null en dehors de safeWrite_(). */
let ecritureEnCours_ = null;

/**
 * Exécute une écriture sous verrou global, puis invalide le cache des seules tables modifiées.
 * Dans le bloc, Dao relit toujours la feuille : la décision est prise sur des données fraîches.
 * C'est le safeWrite() du cahier des charges ; le « _ » final empêche de l'appeler depuis le navigateur.
 */
function safeWrite_(portee, bloc) {
  Acces.exigerMembre();
  if (ecritureEnCours_) throw new Error('safeWrite_ ne peut pas être imbriqué.');
  const verrou = LockService.getScriptLock();
  if (!verrou.tryLock(CONFIG.ATTENTE_VERROU_MS)) {
    throw new ErreurApp('OCCUPE', 'Une autre saisie est en cours. Réessayez dans un instant.');
  }
  ecritureEnCours_ = { portee, tables: new Set() };
  try {
    return bloc();
  } finally {
    const { tables } = ecritureEnCours_;
    ecritureEnCours_ = null;
    try {
      if (tables.size) {
        // Les cellules doivent être écrites pour de bon avant de publier la nouvelle version.
        try {
          SpreadsheetApp.flush();
        } finally {
          Versions.incrementer(portee, Array.from(tables));
        }
      }
    } finally {
      verrou.releaseLock();
    }
  }
}
