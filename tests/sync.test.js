'use strict';
// Testovi prihvatanja za sinhronizaciju merenja sa Google tabelom (issue #3).
// Broj na početku naziva testa je redni broj kriterijuma prihvatanja iz issue-a.
// „Telefon" je instanca aplikacije u jsdom-u, a tabela je apps-script/Code.gs nad lažnom tabelom (gas.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open } = require('./helper');
const { createServer, seedOldSheet, KEY } = require('./gas');

const ROUND = 700; // dovoljno za slanje i jedan ponovljeni krug sinhronizacije
const has = (text, part) => assert.ok(text.includes(part), `Očekivano „${part}" u: ${text}`);

// Telefon povezan porodičnim kodom na datu tabelu.
async function phone(t, server, storage = {}) {
  const app = await open({ storage: { ...storage, 'relja-key': KEY }, fetch: server.fetch });
  t.after(() => app.close());
  await app.settle(ROUND);
  return app;
}

test('1. Merenje uneto na jednom telefonu vidi se na drugom', async t => {
  const server = createServer();
  const a = await phone(t, server);
  await a.addMeasure({ kg: '6,84', cm: '63,5' });
  await a.settle(ROUND);
  const b = await phone(t, server);
  b.tab('growth');
  has(b.text('#gKpis'), '6,84 kg');
  has(b.text('#gKpis'), '63,5 cm');
});

test('2. Ispravka i brisanje merenja prenose se na drugi telefon', async t => {
  const server = createServer();
  const a = await phone(t, server);
  await a.addMeasure({ kg: '6,84' });
  await a.settle(ROUND);
  const b = await phone(t, server);
  b.tab('growth');
  has(b.text('#gKpis'), '6,84 kg');

  a.click(a.rows()[0]);
  a.type('#mW', '6,9');
  a.click('#mOk');
  await a.settle(ROUND);
  await b.syncNow();
  has(b.text('#gKpis'), '6,90 kg');

  a.click(a.rows()[0]);
  a.click('#mDel');
  a.click('#mDel');
  await a.settle(ROUND);
  await b.syncNow();
  assert.equal(b.rows().length, 0, 'obrisano merenje nestaje i sa drugog telefona');
  assert.equal(server.dataRows('Merenje').length, 0, 'drugi telefon ga ne vraća u tabelu');
});

test('3. U tabeli je merenje red tipa Merenje, sa težinom u gramima i visinom u cm', async t => {
  const server = createServer();
  const a = await phone(t, server);
  await a.addMeasure({ kg: '6,84', cm: '63,5' });
  await a.settle(ROUND);
  assert.deepEqual(server.header().slice(8), ['Težina (g)', 'Visina (cm)']);
  const rows = server.dataRows('Merenje');
  assert.equal(rows.length, 1);
  assert.equal(rows[0][8], 6840);
  assert.equal(rows[0][9], 63.5);
  assert.equal(typeof rows[0][5], 'number', 'datum merenja je i u koloni start_ms');
});

test('3. Postojeća tabela sama dobija nove kolone, a stari zapisi ostaju', async t => {
  const server = createServer();
  seedOldSheet(server, new Date(2026, 11, 10, 8, 0).getTime());
  const a = await phone(t, server);
  has(a.text('#homeList'), 'Podoj');
  assert.deepEqual(server.header().slice(8), ['Težina (g)', 'Visina (cm)']);
  assert.equal(server.dataRows('Podoj').length, 1);
});

test('3. Skripta ne upisuje merenje bez težine i visine', () => {
  const server = createServer();
  const res = server.post(JSON.stringify({ k: KEY, ops: [{ op: 'put', ev: { id: 'x1', type: 'measure', t: 1 } }] }));
  assert.equal(res.ok, true);
  assert.equal(server.dataRows().length, 0);
});

test('4. Merenja uneta pre ažuriranja skripte stižu u tabelu pri prvoj sinhronizaciji', async t => {
  // Stara skripta ne zna za merenja i ne javlja verziju.
  const oldScript = async () => ({ json: async () => ({ ok: true, events: [] }) });
  const before = await open({ storage: { 'relja-key': KEY }, fetch: oldScript });
  t.after(() => before.close());
  await before.addMeasure({ daysAgo: 21, kg: '6,18' });
  await before.addMeasure({ kg: '6,84', cm: '63' });
  await before.settle(ROUND);

  // Skripta je ažurirana, isti telefon se ponovo otvara.
  const server = createServer();
  const a = await phone(t, server, before.storage());
  assert.equal(server.dataRows('Merenje').length, 2);
  a.tab('growth');
  assert.equal(a.rows().length, 2, 'merenja su i dalje na telefonu');

  const b = await phone(t, server);
  b.tab('growth');
  has(b.text('#gKpis'), '+660 g · +10,7 %');
});

test('4. Merenje koje tabela ne sačuva ostaje na telefonu i ne šalje se u krug', async t => {
  // Skripta javlja da podržava merenja, ali ih ne vraća (npr. neuspeo upis).
  const posts = [];
  const fetch = async (url, opts = {}) => {
    if (opts.method === 'POST') posts.push(String(opts.body));
    return { json: async () => ({ ok: true, v: 2, events: [] }) };
  };
  const a = await open({ storage: { 'relja-key': KEY }, fetch });
  t.after(() => a.close());
  await a.settle(ROUND);
  await a.addMeasure({ kg: '6,84' });
  await a.settle(2500);
  assert.equal(a.rows().length, 1, 'merenje nije izgubljeno');
  assert.ok(posts.length <= 2, `previše slanja: ${posts.length}`);
});

test('6. Podoj, san i kakanje se preko nove skripte sinhronizuju kao i do sada', async t => {
  const server = createServer();
  const a = await phone(t, server);
  a.click('#tFeed');
  a.click('#tSleep .clock');
  a.click('#sheetBody [data-ago="0"]');
  a.click('#tPoop .clock');
  a.click('#sheetBody [data-ago="0"]');
  await a.settle(ROUND);
  assert.equal(server.dataRows('Podoj').length, 1);
  assert.equal(server.dataRows('Spavanje').length, 1);
  assert.equal(server.dataRows('Kakio').length, 1);
  const b = await phone(t, server);
  const list = b.text('#homeList');
  has(list, 'Podoj');
  has(list, 'Spava sada');
  has(list, 'Kakio');
});

test('6. Starija aplikacija sa novom skriptom: zapisi zadržavaju isti oblik', () => {
  const server = createServer();
  const k = KEY;
  // Zahtevi kakve šalje aplikacija koja ne zna za merenja.
  server.post(JSON.stringify({ k, ops: [
    { op: 'put', ev: { id: 'f1', type: 'feed', t: 2000 } },
    { op: 'put', ev: { id: 's1', type: 'sleep', start: 1000, end: null } },
    { op: 'put', ev: { id: 'm1', type: 'measure', t: 1500, g: 6840 } },
  ] }));
  assert.deepEqual(server.get(k).events, [
    { id: 's1', type: 'sleep', start: 1000, end: null },
    { id: 'm1', type: 'measure', t: 1500, g: 6840 },
    { id: 'f1', type: 'feed', t: 2000 },
  ]);
  server.post(JSON.stringify({ k, ops: [{ op: 'put', ev: { id: 's1', type: 'sleep', start: 1000, end: 4000 } }, { op: 'del', id: 'f1' }] }));
  assert.deepEqual(server.get(k).events.filter(e => e.type !== 'measure'), [{ id: 's1', type: 'sleep', start: 1000, end: 4000 }]);
});

test('3. Ručno dodata kolona u tabeli se ne prepisuje zaglavljem merenja', async t => {
  const server = createServer();
  seedOldSheet(server, new Date(2026, 11, 10, 8, 0).getTime());
  server.sheet.rows[0][8] = 'Napomena';
  await phone(t, server);
  assert.equal(server.header()[8], 'Napomena');
});

test('2. Brisanje merenja stiže u tabelu i kada je uneto dok skripta nije javljala verziju', async t => {
  const server = createServer();
  const a = await phone(t, server);
  await a.addMeasure({ kg: '6,84' });
  await a.settle(ROUND);
  assert.equal(server.dataRows('Merenje').length, 1);
  // Isti telefon, ali se ponaša kao da skripta još nije javila da podržava merenja.
  const b = await phone(t, server, { ...a.storage(), 'relja-cloud-m': '0' });
  b.tab('growth');
  b.click(b.rows()[0]);
  b.click('#mDel');
  b.click('#mDel');
  await b.settle(ROUND);
  assert.equal(server.dataRows('Merenje').length, 0);
});

test('7. Pogrešno podešena skripta se jasno vidi u statusu aplikacije', async t => {
  const unset = createServer({ props: {} });
  const a = await phone(t, unset);
  has(a.text('#syncBtn'), 'Skripta tabele nije podešena');
  const wrong = await open({ storage: { 'relja-key': 'pogresankod' }, fetch: createServer().fetch });
  t.after(() => wrong.close());
  await wrong.settle(ROUND);
  has(wrong.text('#syncBtn'), 'Porodični kod nije ispravan');
});

test('7. Skripta odbija pogrešan porodični kod, a u repou nema tajni', () => {
  const server = createServer();
  assert.deepEqual(server.get('pogresankod'), { ok: false, err: 'key' });
  assert.deepEqual(server.post(JSON.stringify({ k: 'pogresankod', ops: [] })), { ok: false, err: 'key' });
  assert.equal(server.get(undefined).ok, false);
  assert.equal(server.get(KEY).ok, true);

  const unset = createServer({ props: {} }); // Script Properties nisu upisani
  assert.deepEqual(unset.get(undefined), { ok: false, err: 'setup' });

  const src = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');
  assert.match(src, /getScriptProperties\(\)/);
  assert.doesNotMatch(src, /const\s+(KEY|SHEET_ID)\s*=/);
});

test('8. Napomena da su merenja samo na telefonu nestaje kada ih tabela podržava', async t => {
  const server = createServer();
  const a = await phone(t, server);
  await a.addMeasure({ kg: '6,84' });
  await a.settle(ROUND);
  assert.ok(!a.text('#gNote').includes('samo na ovom telefonu'), a.text('#gNote'));
  a.tab('stats');
  has(a.text('#dbInfo'), '1 merenja');
  assert.ok(!a.text('#dbInfo').includes('Merenja su samo'), a.text('#dbInfo'));
});
