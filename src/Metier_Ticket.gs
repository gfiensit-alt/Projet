/** Lecture du texte d'un ticket de caisse. Logique pure ; le résultat est toujours à confirmer par l'utilisateur. */
const Ticket = Object.freeze({
  /** Montant à payer probable, ou null. « Net à payer » passe avant « total », et les sous-totaux sont ignorés. */
  montant(texte) {
    const lignes = String(texte || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const motifs = [/net\s*(a|à)\s*payer/i, /montant\s*(ttc|total)|total\s*ttc/i, /\btotal\b/i];
    const exclus = /sous[\s-]*total|total\s*(ht|tva|articles?|remise)/i;
    for (const motif of motifs) {
      for (let i = lignes.length - 1; i >= 0; i--) {
        if (!motif.test(lignes[i]) || exclus.test(lignes[i])) continue;
        const apres = lignes[i].slice(lignes[i].search(motif));
        const trouve = Ticket.dernierMontant_(apres)
          // L'OCR place souvent le montant seul sur la ligne suivante.
          || (/^[\d\s.,]+(f|fcfa|cfa|xof)?$/i.test(lignes[i + 1] || '') ? Ticket.dernierMontant_(lignes[i + 1]) : null);
        if (trouve) return trouve;
      }
    }
    return null;
  },

  dernierMontant_(ligne) {
    const nombres = ligne.replace(/([.,]00)(?!\d)/g, '').match(/\d{1,3}(?:[\s.,]\d{3})+(?!\d)|\d+/g);
    if (!nombres) return null;
    const n = Number(nombres[nombres.length - 1].replace(/\D/g, ''));
    return n >= 25 && n <= 100000000 ? n : null;
  },
});
