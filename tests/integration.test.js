const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { creerMonde, DOSSIER } = require('./faux-google');

const AWA = 'awa@example.com';
const KOFFI = 'koffi@example.com';
const INTRUS = 'intrus@example.com';

function prepare() {
  const m = creerMonde();
  m.maintenant = '2027-03-10T09:00:00Z';
  m.appeler(AWA, 'installerV4');
  const ok = (email, f, d) => {
    const r = m.appeler(email, f, d);
    assert.equal(r.ok, true, `${f} : ${r.message}`);
    return r.donnees;
  };
  ok(AWA, 'apiEnregistrerOnglet', { id: 'onglet-marche', portee: 'commun', nom: 'Marché', type: 'depense', budgetMensuel: 300000 });
  return { m, ok };
}
const saisie = (o) => ({ id: 'operation-1', portee: 'commun', date: '2027-03-10', ongletId: 'onglet-marche', libelle: 'Yango', montant: 8000, ...o });
const lignes = (m, f, id = m.commun) => m.feuille(id, f).valeurs.length - 1;

test('les deux conjoints voient aussitôt la saisie de l’autre', () => {
  const { m, ok } = prepare();
  ok(KOFFI, 'apiCharger');
  ok(AWA, 'apiAjouterOperation', saisie());
  const vue = ok(KOFFI, 'apiCharger').commun;
  assert.equal(vue.operations[0].libelle, 'Yango');
  assert.equal(vue.operations[0].auteur, AWA);
  assert.equal(vue.jour.depenseMois, 8000);
  assert.ok(m.ecritures.every((e) => e.verrou), 'toute écriture se fait sous verrou');
});

test('renvoyer la même saisie ne crée pas de doublon', () => {
  const { m, ok } = prepare();
  assert.equal(ok(AWA, 'apiAjouterOperation', saisie()).dejaRecue, false);
  assert.equal(ok(AWA, 'apiAjouterOperation', saisie()).dejaRecue, true);
  assert.equal(lignes(m, 'V4_Operations'), 1);
});

test('verrou occupé : rien n’est écrit et le message invite à réessayer', () => {
  const { m } = prepare();
  m.verrouPris = true;
  const r = m.appeler(KOFFI, 'apiAjouterOperation', saisie());
  assert.equal(r.code, 'OCCUPE');
  assert.equal(lignes(m, 'V4_Operations'), 0);
});

test('panne pendant l’écriture : le verrou est rendu et la saisie peut repartir', () => {
  const { m, ok } = prepare();
  m.panneEcriture = true;
  assert.equal(m.appeler(AWA, 'apiAjouterOperation', saisie()).code, 'INTERNE');
  assert.equal(m.verrou, false);
  m.panneEcriture = false;
  assert.equal(ok(AWA, 'apiAjouterOperation', saisie()).dejaRecue, false);
});

test('cache : la deuxième lecture ne touche aucune feuille', () => {
  const { m, ok } = prepare();
  ok(AWA, 'apiCharger');
  m.compteurs.lectures = 0;
  ok(AWA, 'apiCharger');
  ok(KOFFI, 'apiCharger');
  ok(KOFFI, 'apiVersions');
  assert.equal(m.compteurs.lectures, 0);
});

test('cache : une écriture n’invalide que les tables modifiées', () => {
  const { m, ok } = prepare();
  ok(AWA, 'apiCharger');
  const avant = m.evaluer(AWA, 'JSON.stringify(Versions.toutes("commun"))');
  ok(AWA, 'apiAjouterCourse', { id: 'course-01', portee: 'commun', article: 'Riz', quantite: 2 });
  const apres = JSON.parse(m.evaluer(AWA, 'JSON.stringify(Versions.toutes("commun"))'));
  assert.deepEqual(apres, { ...JSON.parse(avant), Courses: JSON.parse(avant).Courses + 1 });
  m.compteurs.lectures = 0;
  ok(AWA, 'apiCharger');
  assert.equal(m.compteurs.lectures, 1);
});

test('cache : un lecteur en retard ne peut pas ressusciter des données périmées', () => {
  const { m, ok } = prepare();
  const lecteur = m.contexte(KOFFI);
  const vm = require('node:vm');
  // Koffi a lu la feuille avant l'écriture d'Awa, et range son résultat dans le cache après.
  vm.runInContext('var v = Versions.toutes("commun").Operations; var l = Dao.lireFeuille_("commun", "Operations").lignes.map((x) => x.objet);', lecteur);
  ok(AWA, 'apiAjouterOperation', saisie());
  vm.runInContext('CacheTables.ecrire("commun", "Operations", v, l)', lecteur);
  assert.equal(ok(KOFFI, 'apiCharger').commun.operations.length, 1);
});

test('cache : une grosse table est découpée, et un morceau évincé force la relecture', () => {
  const { m, ok } = prepare();
  m.evaluer(AWA, `safeWrite_('commun', () => Dao.ajouter('commun', 'Operations', Array.from({ length: 1500 }, (_, i) =>
    ({ id: 'lot-' + i, date: '2027-03-01', ongletId: 'onglet-marche', libelle: 'Dépense é'.repeat(8), montant: 1 }))))`);
  assert.equal(ok(AWA, 'apiCharger').commun.jour.depenseMois, 1500);
  const morceaux = [...m.scriptCache.keys()].filter((k) => /Operations:\d+:\d+$/.test(k));
  assert.ok(morceaux.length > 3);
  m.scriptCache.delete(morceaux[1]);
  assert.equal(ok(AWA, 'apiCharger').commun.jour.depenseMois, 1500);
});

test('écriture par lot : un seul appel pour 1500 lignes, même au-delà de la grille', () => {
  const { m } = prepare();
  m.ecritures.length = 0;
  m.evaluer(AWA, `safeWrite_('commun', () => Dao.ajouter('commun', 'Prix', Array.from({ length: 1500 }, (_, i) => ({ id: 'p' + i, prix: i }))))`);
  assert.equal(m.ecritures.length, 1);
  m.ecritures.length = 0;
  m.evaluer(AWA, `safeWrite_('commun', () => Dao.modifier('commun', 'Prix', [{ id: 'p3', prix: 9 }, { id: 'p4', prix: 9 }, { id: 'p9', prix: 9 }]))`);
  assert.deepEqual(m.ecritures.map((e) => [e.ligne, e.lignes]), [[5, 2], [11, 1]]);
});

test('la couche données refuse d’écrire sans verrou', () => {
  const { m } = prepare();
  assert.throws(() => m.evaluer(AWA, `Dao.ajouter('commun', 'Prix', [{ id: 'p1' }])`), /safeWrite_/);
  assert.throws(() => m.evaluer(AWA, `safeWrite_('prive', () => Dao.ajouter('commun', 'Prix', [{ id: 'p1' }]))`), /safeWrite_/);
});

test('un libellé en forme de formule reste du texte', () => {
  const { m, ok } = prepare();
  ok(AWA, 'apiAjouterOperation', saisie({ libelle: '=IMPORTXML("http://x")' }));
  assert.ok(!m.feuille(m.commun, 'V4_Operations').valeurs[1].some((v) => String(v).startsWith('=')));
  assert.equal(ok(AWA, 'apiCharger').commun.operations[0].libelle, '=IMPORTXML("http://x")');
});

test('colonnes déplacées ou ajoutées à la main : lues et préservées', () => {
  const { m, ok } = prepare();
  ok(AWA, 'apiAjouterCourse', { id: 'course-01', portee: 'commun', article: 'Riz', quantite: 2 });
  const f = m.feuille(m.commun, 'V4_Courses');
  f.valeurs = f.valeurs.map((l, i) => [i ? 'ma note' : 'Notes', ...l.slice().reverse()]);
  m.scriptCache.clear();
  ok(KOFFI, 'apiCocherCourse', { portee: 'commun', id: 'course-01', coche: true });
  const [c] = ok(AWA, 'apiCharger').commun.courses;
  assert.deepEqual([c.article, c.quantite, c.coche], ['Riz', 2, true]);
  assert.equal(f.valeurs[1][0], 'ma note');
});

test('« Marquer payé » par les deux en même temps ne paie qu’une fois, et s’annule', () => {
  const { m, ok } = prepare();
  ok(AWA, 'apiEnregistrerFacture', { id: 'facture-loyer', libelle: 'Loyer', montant: 150000, jourEcheance: 5, ongletId: 'onglet-marche' });
  const d = { factureId: 'facture-loyer', mois: '2027-03', payee: true };
  ok(AWA, 'apiBasculerPaiement', d);
  ok(KOFFI, 'apiBasculerPaiement', d);
  assert.equal(ok(AWA, 'apiCharger').commun.jour.depenseMois, 150000);
  ok(KOFFI, 'apiBasculerPaiement', { ...d, payee: false });
  assert.equal(ok(AWA, 'apiCharger').commun.jour.depenseMois, 0);
  ok(KOFFI, 'apiBasculerPaiement', d);
  assert.equal(ok(AWA, 'apiCharger').commun.factures[0].payee, true);
  assert.equal(lignes(m, 'V4_Operations'), 1);
});

test('avant 2027, l’application s’ouvre sur janvier', () => {
  const { m, ok } = prepare();
  m.maintenant = '2026-12-28T20:00:00Z';
  const e = ok(AWA, 'apiCharger');
  assert.deepEqual([e.mois, e.commun.jour.joursRestants], ['2027-01', 31]);
});

// ---------- Confidentialité ----------

function avecPrive() {
  const p = prepare();
  p.ok(AWA, 'apiCreerEspacePrive');
  p.ok(AWA, 'apiEnregistrerOnglet', { id: 'onglet-secret', portee: 'prive', nom: 'Cadeau surprise', type: 'depense', budgetMensuel: 50000 });
  p.ok(AWA, 'apiAjouterOperation', saisie({ id: 'operation-secrete', portee: 'prive', ongletId: 'onglet-secret', libelle: 'Bijouterie' }));
  p.ok(AWA, 'apiCharger');
  p.idPrive = p.m.userProps[AWA].ID_FICHIER_PRIVE;
  return p;
}

test('privé : rien dans le fichier commun, le cache commun, les propriétés communes ni les journaux', () => {
  const { m, ok, idPrive } = avecPrive();
  const commun = JSON.stringify([
    m.fichiers.get(m.commun).feuilles.map((f) => f.valeurs), [...m.scriptCache], m.scriptProps, m.journal,
  ]);
  ['Cadeau', 'Bijouterie', 'onglet-secret', 'operation-secrete', idPrive].forEach((s) => assert.ok(!commun.includes(s), s));
  assert.ok(!JSON.stringify(ok(KOFFI, 'apiCharger')).includes('Bijouterie'));
  assert.equal(ok(KOFFI, 'apiCharger').prive, null);
  assert.equal(ok(AWA, 'apiCharger').prive.operations[0].libelle, 'Bijouterie');
});

test('privé : une écriture privée ne change pas la version commune', () => {
  const { ok } = avecPrive();
  const avant = ok(KOFFI, 'apiVersions').commun;
  ok(AWA, 'apiAjouterOperation', saisie({ id: 'operation-secrete-2', portee: 'prive', ongletId: 'onglet-secret' }));
  assert.equal(ok(KOFFI, 'apiVersions').commun, avant);
});

test('privé : le conjoint est refusé même s’il connaît l’identifiant du fichier', () => {
  const { m, idPrive } = avecPrive();
  m.userProps[KOFFI] = { ID_FICHIER_PRIVE: idPrive };
  // Même si Drive le laissait ouvrir, le contrôle du propriétaire bloque.
  m.fichiers.get(idPrive).editeurs.push(KOFFI);
  const r = m.appeler(KOFFI, 'apiCharger');
  assert.equal(r.donnees.prive, null);
  assert.match(r.donnees.erreurPrive, /ne vous appartient pas/);
  assert.equal(m.appeler(KOFFI, 'apiInspecterPriveV3', { fichier: idPrive }).code, 'ACCES_REFUSE');
});

test('privé : un fichier partagé par erreur est bloqué, le budget commun reste ouvert', () => {
  const { m, ok, idPrive } = avecPrive();
  m.fichiers.get(idPrive).acces = 'ANYONE_WITH_LINK';
  m.userCaches[AWA].clear();
  const e = ok(AWA, 'apiCharger');
  assert.equal(e.prive, null);
  assert.match(e.erreurPrive, /partagé/);
  assert.equal(e.commun.onglets.length, 1);
  const r = m.appeler(AWA, 'apiAjouterOperation', saisie({ id: 'operation-3', portee: 'prive', ongletId: 'onglet-secret' }));
  assert.equal(r.code, 'PRIVE_PARTAGE');
});

test('accès : toute fonction appelable du navigateur refuse un intrus, un anonyme et un mauvais déploiement', () => {
  const { m } = prepare();
  const globales = fs.readdirSync(DOSSIER).filter((f) => f.endsWith('.gs'))
    .flatMap((f) => [...fs.readFileSync(path.join(DOSSIER, f), 'utf8').matchAll(/^function\s+(\w+)/gm)].map((x) => x[1]))
    .filter((n) => !n.endsWith('_'));
  assert.deepEqual(globales.filter((n) => !n.startsWith('api')).sort(),
    ['doGet', 'inspecterCommunV3', 'installerV4', 'migrerCommun', 'simulerMigrationCommune']);
  const avant = JSON.stringify(m.fichiers.get(m.commun).feuilles.map((f) => f.valeurs));
  const essais = [[INTRUS, {}, 'ACCES_REFUSE'], ['', { effectif: AWA }, 'ACCES_REFUSE'], [KOFFI, { effectif: AWA }, 'DEPLOIEMENT']];
  globales.forEach((nom) => essais.forEach(([email, options, code]) => {
    if (nom.startsWith('api')) assert.equal(m.appeler(email, nom, {}, options).code, code, nom);
    else if (nom === 'doGet') assert.match(m.appeler(email, nom, {}, options).html, /adresse|accès|Déploiement/);
    else assert.throws(() => m.appeler(email, nom, {}, options), (e) => e.code === code, nom);
  }));
  assert.equal(JSON.stringify(m.fichiers.get(m.commun).feuilles.map((f) => f.valeurs)), avant);
});

// ---------- OCR ----------

const temporaires = (m) => [...m.fichiers.values()].filter((f) => f.nom === 'budget-familial-ocr-temporaire');

test('OCR : le fichier temporaire est jeté, en cas de succès comme de panne', () => {
  const { m, ok } = prepare();
  m.texteOcr = 'TOTAL 12 500';
  assert.equal(ok(AWA, 'apiLireTicket', { base64: 'AAAA', type: 'image/jpeg' }).montant, 12500);
  m.panneOcr = true;
  assert.equal(m.appeler(AWA, 'apiLireTicket', { base64: 'AAAA', type: 'image/jpeg' }).code, 'INTERNE');
  assert.deepEqual(temporaires(m).map((f) => f.corbeille), [true, true]);
  assert.ok(!m.journal.join().includes('12 500'));
});

test('OCR : un reste ancien est jeté, un traitement en cours est laissé', () => {
  const { m, ok } = prepare();
  const nom = 'budget-familial-ocr-temporaire';
  const vieux = m.creerFichier({ proprietaire: AWA, nom, classeur: false });
  const recent = m.creerFichier({ proprietaire: AWA, nom, classeur: false });
  m.fichiers.get(vieux).creeLe = new Date('2027-03-10T08:00:00Z');
  m.fichiers.get(recent).creeLe = new Date('2027-03-10T08:59:00Z');
  ok(AWA, 'apiLireTicket', { base64: 'AAAA', type: 'image/png' });
  assert.equal(m.fichiers.get(vieux).corbeille, true);
  assert.equal(m.fichiers.get(recent).corbeille, false);
});

// ---------- Migration (structure v3 inventée pour le test uniquement) ----------

const REGLES = `[
  { feuille: 'Dep', vers: 'Operations', colonnes: { date: 'Jour', montant: 'Somme', libelle: 'Quoi', ongletId: 'Cat' } },
  { feuille: 'Cat', vers: 'Onglets', colonnes: { nom: 'Nom', budgetMensuel: 'Budget' }, constantes: { type: 'depense' } },
]`;

function avecV3(depenses) {
  const p = prepare();
  p.v3 = p.m.creerFichier({
    proprietaire: AWA, nom: 'v3',
    feuilles: { Dep: [['Jour', 'Somme', 'Quoi', 'Cat'], ...depenses], Cat: [['Nom', 'Budget'], ['Transport', '60 000']] },
  });
  p.importer = (simulation) => JSON.parse(p.m.evaluer(AWA,
    `JSON.stringify(MigrationV3.importer('commun', SpreadsheetApp.openById('${p.v3}'), ${REGLES}, ${simulation}))`));
  p.source = () => JSON.stringify(p.m.fichiers.get(p.v3).feuilles.map((f) => f.valeurs));
  return p;
}

test('migration : refuse de démarrer sans correspondance', () => {
  const { m } = avecV3([]);
  assert.throws(() => m.evaluer(AWA, `MigrationV3.importer('commun', null, [], true)`), (e) => e.code === 'CORRESPONDANCE');
});

test('migration : essai à blanc, import, puis relance sans doublon ni modification de la v3', () => {
  const p = avecV3([[new Date('2027-01-05T00:00:00Z'), 8000, 'Yango', 'transport'], ['06/01/2027', '2 500 F', 'Gbaka', 'Transport']]);
  const avant = p.source();
  assert.equal(p.importer(true).ecrit, false);
  assert.equal(lignes(p.m, 'V4_Operations'), 0);
  const [, ops] = p.importer(false).bilans;
  assert.deepEqual([ops.lues, ops.importees, ops.totalFcfa], [2, 2, 10500]);
  const [, encore] = p.importer(false).bilans;
  assert.deepEqual([encore.importees, encore.dejaPresentes], [0, 2]);
  assert.equal(lignes(p.m, 'V4_Operations'), 2);
  assert.equal(p.source(), avant);
});

test('migration : les dates d’une feuille v3 réglée sur Paris ne reculent pas d’un jour', () => {
  const p = avecV3([[new Date('2027-01-04T23:00:00Z'), 8000, 'Yango', 'Transport']]); // le 5 janvier à minuit, à Paris
  p.m.fichiers.get(p.v3).fuseau = 'Europe/Paris';
  p.importer(false);
  assert.equal(p.ok(AWA, 'apiCharger', { mois: '2027-01' }).commun.operations[0].date, '2027-01-05');
});

test('migration : une seule ligne illisible bloque tout et est désignée', () => {
  const p = avecV3([['05/01/2027', 8000, 'Yango', 'Transport'], ['05/01/2027', '??', 'Gbaka', 'Transport'], ['05/01/2027', 1, 'X', 'Inconnu']]);
  const r = p.importer(false);
  assert.equal(r.ecrit, false);
  assert.deepEqual(r.bilans[1].rejets, [{ ligne: 3, motif: 'montant illisible' }, { ligne: 4, motif: 'onglet budgétaire inconnu' }]);
  assert.equal(lignes(p.m, 'V4_Operations'), 0);
  assert.equal(lignes(p.m, 'V4_Onglets'), 1);
});

test('migration : l’inspection du fichier privé masque les titres et les chiffres', () => {
  const { m, ok } = prepare();
  const id = m.creerFichier({ proprietaire: AWA, feuilles: { 'Cadeau secret': [['Date', 'Montant', 45000], ['x', 1, 2]] } });
  const [f] = ok(AWA, 'apiInspecterPriveV3', { fichier: `https://docs.google.com/spreadsheets/d/${id}/edit` });
  assert.deepEqual([f.titre, f.entetes], ['Onglet privé 1', ['Date', 'Montant', '(number)']]);
});
