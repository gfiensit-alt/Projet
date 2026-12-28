const test = require('node:test');
const assert = require('node:assert/strict');
const { modulesPurs, simple } = require('./faux-google');

const { Budget, Courses, Dates, Ticket, Valider, MigrationV3 } = modulesPurs();
const depense = (o) => ({ id: 'a', nom: 'Marché', type: 'depense', budgetMensuel: 300000, actif: true, ...o });
const op = (o) => ({ id: 'x', date: '2027-03-01', ongletId: 'a', montant: 1000, factureId: '', moisFacture: '', ...o });

test('dates : calendrier 2027 et bornes', () => {
  assert.equal(Dates.estValide('2027-02-29'), false);
  assert.equal(Dates.estValide('2027-02-28'), true);
  assert.equal(Dates.estValide('01/02/2027'), false);
  assert.equal(Dates.joursDansMois('2027-02'), 28);
  assert.equal(Dates.joursRestants('2027-03', '2027-03-31'), 1);
  assert.equal(Dates.joursRestants('2027-04', '2027-03-31'), 30);
  assert.equal(Dates.joursRestants('2027-02', '2027-03-01'), 0);
  assert.equal(Dates.moisRestants('2027-03-15', '2027-12-31'), 10);
  assert.equal(Dates.bornerAnnee('2026-12-28', 2027), '2027-01-01');
  assert.equal(Dates.echeanceDuMois('2027-02', 31), '2027-02-28');
});

test('à dépenser aujourd’hui : budget moins dépenses moins factures à venir', () => {
  const r = Budget.aDepenserAujourdhui({
    onglets: [depense(), { id: 's', type: 'recette', budgetMensuel: 900000, actif: true }],
    operations: [op({ montant: 40000 }), op({ montant: 900000, ongletId: 's' }), op({ date: '2027-02-28', montant: 5000 })],
    factures: [{ id: 'f', libelle: 'CIE', montant: 50000, jourEcheance: 10, ongletId: 'a', actif: true }],
    mois: '2027-03', aujourdhui: '2027-03-11',
  });
  assert.equal(r.resteMois, 210000);
  assert.equal(r.joursRestants, 21);
  assert.equal(r.montant, 10000);
});

test('à dépenser aujourd’hui : une dépense du jour se retire franc pour franc', () => {
  const base = { onglets: [depense()], factures: [], mois: '2027-03', aujourdhui: '2027-03-02' };
  const avant = Budget.aDepenserAujourdhui({ ...base, operations: [] });
  const apres = Budget.aDepenserAujourdhui({ ...base, operations: [op({ date: '2027-03-02', montant: 4000 })] });
  assert.equal(avant.montant, 10000);
  assert.equal(apres.montant, 6000);
});

test('à dépenser aujourd’hui : payer une facture ne change pas le montant du jour', () => {
  const base = {
    onglets: [depense()], mois: '2027-03', aujourdhui: '2027-03-02',
    factures: [{ id: 'f', libelle: 'Loyer', montant: 150000, jourEcheance: 5, ongletId: 'a', actif: true }],
  };
  const avant = Budget.aDepenserAujourdhui({ ...base, operations: [] });
  const paiement = op({ date: '2027-03-02', montant: 150000, factureId: 'f', moisFacture: '2027-03' });
  const apres = Budget.aDepenserAujourdhui({ ...base, operations: [paiement] });
  assert.equal(avant.montant, 5000);
  assert.equal(apres.montant, 5000);
});

test('à dépenser aujourd’hui : pas de montant sans budget ou mois terminé', () => {
  const base = { operations: [], factures: [], mois: '2027-03' };
  assert.equal(Budget.aDepenserAujourdhui({ ...base, onglets: [], aujourdhui: '2027-03-02' }).montant, null);
  assert.equal(Budget.aDepenserAujourdhui({ ...base, onglets: [depense()], aujourdhui: '2027-04-01' }).montant, null);
});

test('alerte à 80 %, dépassement au-delà de 100 %', () => {
  const etat = (montant) => Budget.onglets([depense({ budgetMensuel: 100 })], [op({ montant })], '2027-03', 0.8)[0].etat;
  assert.deepEqual([79, 80, 100, 101].map(etat), ['normal', 'alerte', 'alerte', 'depasse']);
  const recette = Budget.onglets([depense({ type: 'recette', budgetMensuel: 100 })], [op({ montant: 200 })], '2027-03', 0.8)[0];
  assert.equal(recette.etat, 'normal');
});

test('factures : retard, paiement et montant réellement payé', () => {
  const f = [{ id: 'f', libelle: 'Loyer', montant: 100, jourEcheance: 5, ongletId: 'a', actif: true }];
  assert.equal(Budget.factures(f, [], '2027-03', '2027-03-06')[0].enRetard, true);
  assert.equal(Budget.factures(f, [], '2027-03', '2027-03-05')[0].enRetard, false);
  const payee = Budget.factures(f, [op({ factureId: 'f', moisFacture: '2027-03', montant: 90 })], '2027-03', '2027-03-06')[0];
  assert.deepEqual([payee.payee, payee.enRetard, payee.montant], [true, false, 90]);
  assert.equal(Budget.factures(f, [op({ factureId: 'f', moisFacture: '2027-02' })], '2027-03', '2027-03-01')[0].payee, false);
});

test('objectif : effort mensuel restant', () => {
  const o = [{ id: 'g', nom: 'Grain d’Or', type: 'objectif', cible: 1000000, echeance: '2027-12-31', actif: true }];
  const calcul = (operations, jour) => Budget.objectifs(o, operations, jour)[0];
  assert.equal(calcul([op({ ongletId: 'g', montant: 100000 })], '2027-04-01').effortMensuel, 100000);
  assert.equal(calcul([op({ ongletId: 'g', montant: 1200000 })], '2027-04-01').effortMensuel, 0);
  assert.equal(Budget.objectifs([{ ...o[0], echeance: '' }], [], '2027-04-01')[0].effortMensuel, null);
});

test('courses : quantités, trajet et comparaison trajet compris', () => {
  assert.equal(Courses.quantiteReduite(10, 0.1), 9);
  assert.equal(Courses.quantiteReduite(1, 0.2), 1);
  assert.equal(Courses.quantiteReduite(2.5, 0.2, 0.5), 2);
  assert.equal(Courses.estimerTrajet({ montantsReels: [2000, 9000, 2400] }), 2400);
  const bareme = { priseEnCharge: 500, parKm: 200, parMinute: 20, minimum: 1000 };
  assert.equal(Courses.estimerTrajet({ montantsReels: [5000], bareme, km: 5, minutes: 12 }), 1800);
  assert.equal(Courses.estimerTrajet({}), null);

  const prix = [
    { article: 'Riz', magasin: 'A', prix: 9000, date: '2027-01-01' },
    { article: 'riz', magasin: 'A', prix: 8000, date: '2027-02-01' },
    { article: 'Riz', magasin: 'B', prix: 7000, date: '2027-02-01' },
    { article: 'Huile', magasin: 'C', prix: 1, date: '2027-02-01' },
  ];
  const r = Courses.comparerMagasins([{ article: 'RIZ', quantite: 2 }], prix, { A: 1000, B: 4000, C: 0 });
  assert.deepEqual(simple(r.map((m) => [m.magasin, m.total, m.complet])), [['A', 17000, true], ['B', 18000, true], ['C', 0, false]]);
});

test('ticket : retrouve le montant à payer', () => {
  assert.equal(Ticket.montant('RIZ 5 000\nSOUS-TOTAL 11 000\nTOTAL 12 500 FCFA\nESPECES 15 000'), 12500);
  assert.equal(Ticket.montant('TOTAL 12.500\nNET A PAYER\n11.900 F'), 11900);
  assert.equal(Ticket.montant('TOTAL TTC 8,250.00'), 8250);
  assert.equal(Ticket.montant('TOTAL TVA 900\nMerci'), null);
  assert.equal(Ticket.montant(''), null);
});

test('validation : refuse les entrées douteuses', () => {
  const refuse = (f) => assert.throws(f, (e) => e.code === 'INVALIDE');
  refuse(() => Valider.montant(0));
  refuse(() => Valider.montant(12.5));
  refuse(() => Valider.montant('5000'));
  refuse(() => Valider.montant(NaN));
  refuse(() => Valider.date('2026-12-28'));
  refuse(() => Valider.idClient('fac:abc:2027-01'));
  refuse(() => Valider.texte('   ', 'Le libellé'));
  assert.equal(Valider.texte('  Yango   Cocody ', 'x'), 'Yango Cocody');
});

test('migration : convertit sans jamais deviner', () => {
  const entier = (v) => MigrationV3.convertir(v, 'entier', 'montant');
  assert.deepEqual([5000, '5 000', '5.000 F', '5000 FCFA', '1 250 000'].map(entier), [5000, 5000, 5000, 5000, 1250000]);
  ['', 'abc', 12.5, '12,5', '5k'].forEach((v) => assert.throws(() => entier(v), (e) => e.code === 'REJET'));
  assert.equal(MigrationV3.convertir('3/2/2027', 'texte', 'date'), '2027-02-03');
  assert.throws(() => MigrationV3.convertir('31/02/2027', 'texte', 'date'), (e) => e.code === 'REJET');
});
