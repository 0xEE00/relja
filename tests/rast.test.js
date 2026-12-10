'use strict';
// Testovi prihvatanja za tab Rast (issue #1).
// Broj na početku naziva testa je redni broj kriterijuma prihvatanja iz issue-a.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open, dayISO } = require('./helper');

// Primer: dete rođeno 4.9.2026; "danas" je 10.12.2026. (vidi helper.js)
const ALL = [
  { daysAgo: 97, kg: '3,45', cm: '51' },   //  4.9.
  { daysAgo: 92, kg: '3,29' },             //  9.9.
  { daysAgo: 83, kg: '3,62' },             // 18.9.
  { daysAgo: 67, kg: '4,31', cm: '55' },   //  4.10.
  { daysAgo: 52, kg: '4,96' },             // 19.10.
  { daysAgo: 35, kg: '5,68', cm: '59,5' }, //  5.11.
  { daysAgo: 21, kg: '6,18' },             // 19.11.
  { daysAgo: 0, kg: '6,84', cm: '63' },    // 10.12.
];

async function start(t, opts) {
  const app = await open(opts);
  t.after(() => app.close());
  return app;
}
async function startWithAll(t) {
  const app = await start(t);
  for (const m of ALL) await app.addMeasure(m);
  return app;
}
const has = (text, part) => assert.ok(text.includes(part), `Očekivano „${part}" u: ${text}`);

test('1. Tab Rast postoji i prikazuje prazno stanje dok nema merenja', async t => {
  const app = await start(t);
  has(app.text('nav.tabs button[data-view="growth"]'), 'Rast');
  app.tab('growth');
  assert.ok(app.el('#v-growth').classList.contains('active'));
  has(app.text('#mAdd'), 'Novo merenje');
  has(app.text('#gKpis'), 'nema merenja');
  has(app.text('#chW'), 'Još nema merenja');
  has(app.text('#chH'), 'Još nema merenja');
  assert.equal(app.rows().length, 0);
});

test('2. Novo merenje sa težinom i visinom prikazuje poslednje vrednosti', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84', cm: '63,5' });
  assert.equal(app.sheetOpen(), false);
  has(app.toast(), 'Merenje upisano');
  has(app.toast(), '6,84 kg');
  has(app.text('#gKpis'), '6,84 kg');
  has(app.text('#gKpis'), '63,5 cm');
  assert.equal(app.rows().length, 1);
});

test('3. Dovoljna je samo težina ili samo visina', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84' });
  has(app.text('#gKpis'), '6,84 kg');
  has(app.text('#gKpis'), 'nema merenja'); // kartica visine je još prazna
  await app.addMeasure({ cm: '63' });
  has(app.text('#gKpis'), '63,0 cm');
  assert.equal(app.rows().length, 2);
});

test('3. Bez težine i visine merenje se ne upisuje', async t => {
  const app = await start(t);
  await app.addMeasure({});
  has(app.toast(), 'Upišite težinu ili visinu');
  assert.equal(app.sheetOpen(), true);
  assert.equal(app.rows().length, 0);
});

test('4. Težina se prihvata sa tačkom i u gramima', async t => {
  const app = await start(t);
  await app.addMeasure({ daysAgo: 1, kg: '6.18' });
  has(app.text('#gKpis'), '6,18 kg');
  await app.addMeasure({ kg: '6840' });
  has(app.text('#gKpis'), '6,84 kg');
});

test('5. Neispravne vrednosti se odbijaju uz poruku', async t => {
  const app = await start(t);
  const cases = [
    { kg: 'abc', msg: /težinu/i },
    { kg: '75', msg: /težinu/i },
    { cm: '5', msg: /visinu/i },
    { cm: '63', daysAgo: -1, msg: /budućnosti/i },
  ];
  for (const c of cases) {
    await app.addMeasure(c);
    assert.match(app.toast(), c.msg);
    assert.equal(app.sheetOpen(), true);
    assert.equal(app.rows().length, 0);
    app.click('#scrim'); // zatvori formu pre sledećeg pokušaja
  }
});

test('6. Promena od prethodnog merenja: apsolutno, u procentima i kao brzina', async t => {
  const app = await start(t);
  await app.addMeasure({ daysAgo: 35, cm: '59,5' });
  await app.addMeasure({ daysAgo: 21, kg: '6,18' });
  await app.addMeasure({ kg: '6,84', cm: '63' });
  const kpis = app.text('#gKpis');
  has(kpis, '+660 g · +10,7 %');
  has(kpis, 'za 21 dan · 31 g/dan');
  has(kpis, '+3,5 cm · +5,9 %');
  has(kpis, 'za 35 dana · 3,0 cm/mesec');
});

test('6. Pad težine se prikazuje sa minusom', async t => {
  const app = await start(t);
  await app.addMeasure({ daysAgo: 5, kg: '3,45' });
  await app.addMeasure({ kg: '3,29' });
  has(app.text('#gKpis'), '−160 g · −4,6 %');
});

test('7. Od trećeg merenja vidi se ukupna promena od prvog merenja', async t => {
  const app = await startWithAll(t);
  const kpis = app.text('#gKpis');
  has(kpis, 'od 4.9.: +3,39 kg · +98,3 %');
  has(kpis, 'od 4.9.: +12,0 cm · +23,5 %');
});

test('8. Grafikoni imaju tačku za svako merenje, a dodir na tačku daje detalje', async t => {
  const app = await startWithAll(t);
  assert.equal(app.$$('#chW [data-i]').length, 8);
  assert.equal(app.$$('#chH [data-i]').length, 4);
  assert.ok(app.$('#chW polyline'), 'tačke težine su spojene linijom');
  app.click('#chW [data-i="6"]'); // merenje od 19.11.
  const cap = app.text('#capW');
  has(cap, '19.11.');
  has(cap, '6,18 kg');
  has(cap, '+500 g (+8,8 %)');
  has(cap, 'za 14 dana · 36 g/dan');
});

test('8. Jedno merenje se crta kao tačka bez linije', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84' });
  assert.equal(app.$$('#chW [data-i]').length, 1);
  assert.equal(app.$('#chW polyline'), null);
  has(app.text('#chH'), 'Još nema merenja');
});

test('9. Tabela merenja: najnovije prvo, sa promenama', async t => {
  const app = await startWithAll(t);
  const rows = app.rows().map(r => r.textContent.replace(/\s+/g, ' '));
  assert.equal(rows.length, 8);
  has(rows[0], '10.12.');
  has(rows[0], '6,84 kg');
  has(rows[0], '+660 g · +10,7 %');
  has(rows[0], '63,0 cm');
  has(rows[0], '+3,5 cm · +5,9 %');
  has(rows[7], '4.9.');
  has(rows[7], '3,45 kg');
  has(rows[7], '51,0 cm');
  assert.ok(!rows[7].includes('+'), 'prvo merenje nema promenu');
});

test('10. Dodir na merenje otvara ispravku', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84', cm: '63' });
  app.click(app.rows()[0]);
  assert.equal(app.sheetOpen(), true);
  assert.equal(app.el('#mW').value, '6,84');
  assert.equal(app.el('#mH').value, '63');
  app.type('#mW', '6,9');
  app.click('#mOk');
  await app.settle();
  has(app.text('#gKpis'), '6,90 kg');
  assert.equal(app.rows().length, 1);
});

test('10. Merenje može da se obriše i brisanje da se poništi', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84' });
  app.click(app.rows()[0]);
  app.click('#mDel');
  assert.equal(app.rows().length, 1, 'prvi dodir samo traži potvrdu');
  app.click('#mDel');
  await app.settle();
  assert.equal(app.rows().length, 0);
  has(app.toast(), 'Merenje obrisano');
  app.click('#toast button');
  await app.settle();
  assert.equal(app.rows().length, 1);
});

test('11. Visina manja nego prošli put traži potvrdu', async t => {
  const app = await start(t);
  await app.addMeasure({ daysAgo: 35, cm: '59,5' });
  await app.addMeasure({ cm: '55' });
  assert.equal(app.rows().length, 1, 'prvi dodir ne upisuje');
  assert.equal(app.sheetOpen(), true);
  has(app.text('#mHint'), 'manja');
  has(app.text('#mOk'), 'Ipak sačuvaj');
  app.click('#mOk');
  await app.settle();
  assert.equal(app.rows().length, 2);
  assert.equal(app.sheetOpen(), false);
});

test('11. Nagla promena težine traži potvrdu', async t => {
  const app = await start(t);
  await app.addMeasure({ daysAgo: 3, kg: '6,84' });
  await app.addMeasure({ kg: '9' });
  assert.equal(app.rows().length, 1);
  has(app.text('#mOk'), 'Ipak sačuvaj');
});

test('12. Merenje se vidi na Početnoj i u Dnevniku', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84', cm: '63' });
  app.tab('home');
  has(app.text('#homeList'), 'Merenje');
  has(app.text('#homeList'), '6,84 kg · 63,0 cm');
  app.tab('log');
  has(app.text('#dayList'), 'Merenje');
  has(app.text('#dayList'), '6,84 kg · 63,0 cm');
});

test('12. Iz Dnevnika se dodaje merenje za izabrani dan', async t => {
  const app = await start(t);
  app.tab('log');
  app.click('#dPrev'); // juče
  app.click('#dAdd');
  app.click('#sheetBody [data-k="measure"]');
  assert.equal(app.el('#mD').value, dayISO(1));
  app.type('#mW', '6,5');
  app.click('#mOk');
  await app.settle();
  has(app.text('#dayList'), 'Merenje');
  has(app.text('#dayList'), '6,50 kg');
});

test('13. Merenja ostaju sačuvana posle ponovnog otvaranja aplikacije', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84', cm: '63' });
  const again = await start(t, { storage: app.storage() });
  again.tab('growth');
  has(again.text('#gKpis'), '6,84 kg');
  has(again.text('#gKpis'), '63,0 cm');
});

test('13. Merenja preživljavaju staru verziju aplikacije koja ih ne poznaje', async t => {
  const app = await start(t);
  await app.addMeasure({ daysAgo: 1, kg: '6,18' });
  await app.addMeasure({ kg: '6,84' });
  app.click(app.rows()[1]); // jučerašnje merenje se briše
  app.click('#mDel');
  app.click('#mDel');
  await app.settle();
  // Stara verzija odbacuje nepoznat tip zapisa i prepisuje bazu i rezervnu kopiju bez merenja.
  const storage = { ...app.storage(), 'relja-backup': '[]' };
  const again = await start(t, { storage });
  again.tab('growth');
  has(again.text('#gKpis'), '6,84 kg');
  assert.equal(again.rows().length, 1, 'obrisano merenje se ne vraća');
});

test('11. Naknadni unos se poredi i sa sledećim merenjem', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84', cm: '63' });
  await app.addMeasure({ daysAgo: 35, cm: '95' }); // greška u kucanju: 95 umesto 59,5
  assert.equal(app.rows().length, 1);
  has(app.text('#mHint'), 'veća');
  has(app.text('#mOk'), 'Ipak sačuvaj');
});

test('14. Izvoz merenja u Excel sadrži vrednosti i promene', async t => {
  const app = await startWithAll(t);
  const files = app.captureFiles();
  app.click('#exGrowth');
  assert.equal(files.length, 1);
  assert.match(files[0].name, /^relja-merenja-.*\.csv$/);
  const lines = files[0].text.replace(/^﻿/, '').split('\r\n');
  assert.equal(lines[0], 'Datum;Tezina (kg);Promena tezine (g);Promena tezine (%);g/dan;Visina (cm);Promena visine (cm);Promena visine (%);cm/mesec');
  assert.equal(lines.length, 9);
  assert.equal(lines[1], '04.09.2026;3,45;;;;51,0;;;');
  assert.equal(lines[2], '09.09.2026;3,29;-160;-4,6;-32;;;;');
  assert.equal(lines[8], '10.12.2026;6,84;660;10,7;31;63,0;3,5;5,9;3,0');
});

test('14. Izvoz svih zapisa vodi merenje kao poseban tip', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84', cm: '63' });
  const files = app.captureFiles();
  app.tab('stats');
  app.click('#exCsv');
  const lines = files[0].text.replace(/^﻿/, '').split('\r\n');
  assert.ok(lines[0].endsWith(';Tezina (kg);Visina (cm)'));
  assert.equal(lines.length, 2);
  assert.ok(lines[1].startsWith('Merenje;10.12.2026 '), lines[1]);
  assert.ok(lines[1].endsWith(';6,84;63,0'), lines[1]);
  assert.ok(!files[0].text.includes('NaN'));
});

test('14. Rezervna kopija čuva i vraća merenja', async t => {
  const app = await start(t);
  await app.addMeasure({ kg: '6,84', cm: '63' });
  const files = app.captureFiles();
  app.tab('stats');
  app.click('#exJson');
  const backup = JSON.parse(files[0].text);
  const m = backup.events.find(e => e.type === 'measure');
  assert.equal(m.g, 6840);
  assert.equal(m.cm, 63);

  const fresh = await start(t);
  const input = fresh.el('#imFile');
  Object.defineProperty(input, 'files', { value: [{ text: async () => files[0].text }], configurable: true });
  input.dispatchEvent(new fresh.w.Event('change', { bubbles: true }));
  await fresh.settle(20);
  fresh.tab('growth');
  has(fresh.text('#gKpis'), '6,84 kg');
});

test('15. Dok skripta tabele ne podržava merenja, ona se ne šalju i sinhronizacija ih ne briše', async t => {
  const calls = [];
  const fetch = async (url, opts = {}) => {
    calls.push(String(opts.body || url));
    return { json: async () => ({ ok: true, events: [] }) }; // tabela ne zna za merenja
  };
  const app = await start(t, { storage: { 'relja-key': 'probnikod1' }, fetch });
  await app.addMeasure({ kg: '6,84' });
  app.tab('home');
  app.click('#tFeed');
  await app.settle(500);
  assert.ok(calls.some(c => c.includes('"feed"')), 'podoj je poslat u tabelu');
  assert.ok(!calls.some(c => c.includes('measure')), 'merenje nije poslato u tabelu');
  assert.ok(!(app.storage()['relja-queue'] || '').includes('measure'));
  app.tab('growth');
  has(app.text('#gKpis'), '6,84 kg');
  app.tab('stats');
  has(app.text('#dbInfo'), 'Merenja su samo na ovom uređaju');
});

test('15. Dnevna statistika u Excelu ne počinje od datuma prvog merenja', async t => {
  const app = await start(t);
  await app.addMeasure({ daysAgo: 97, kg: '3,45' }); // npr. težina na rođenju, pre prvog podoja u aplikaciji
  app.tab('home');
  app.click('#tFeed');
  await app.settle();
  const files = app.captureFiles();
  app.tab('stats');
  app.click('#exDays');
  const lines = files[0].text.replace(/^﻿/, '').split('\r\n');
  assert.equal(lines.length, 2, 'samo zaglavlje i današnji dan');
  assert.ok(lines[1].startsWith('10.12.2026.'), lines[1]);
});

test('15. Podoj, statistika i dnevnik rade kao i do sada', async t => {
  const app = await start(t);
  app.click('#tFeed');
  await app.settle();
  has(app.text('#homeList'), 'Podoj');
  await app.addMeasure({ kg: '6,84' });
  app.tab('stats');
  has(app.text('#dbInfo'), '1 podoja');
  has(app.text('#dbInfo'), '1 merenja');
  has(app.text('#kpis'), 'Podoja dnevno');
  app.tab('log');
  has(app.text('#dSum'), 'Podoji');
});
