'use strict';
// Pokreće index.html u jsdom-u sa zaustavljenim satom, da testovi prihvatanja rade kroz stvarni interfejs
// (dodiri i unos u polja), a ne preko unutrašnjih funkcija.
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');

// "Danas" u testovima: 10.12.2026. u 10:00 po lokalnom vremenu.
const TODAY = [2026, 11, 10, 10, 0, 0];

// Datum pre N dana u obliku koji očekuje <input type="date">.
function dayISO(daysAgo) {
  const d = new Date(TODAY[0], TODAY[1], TODAY[2] - daysAgo);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

class App {
  constructor(dom, errors) { this.w = dom.window; this.d = dom.window.document; this.errors = errors; }
  $(s) { return this.d.querySelector(s); }
  $$(s) { return [...this.d.querySelectorAll(s)]; }
  el(s) { const el = typeof s === 'string' ? this.$(s) : s; assert.ok(el, `Na ekranu nema elementa ${s}`); return el; }
  text(s) { return this.el(s).textContent.replace(/\s+/g, ' ').trim(); }
  click(s) { this.el(s).dispatchEvent(new this.w.MouseEvent('click', { bubbles: true, cancelable: true })); }
  type(s, v) { const el = this.el(s); el.value = v; el.dispatchEvent(new this.w.Event('input', { bubbles: true })); }
  tab(view) { this.click(`nav.tabs button[data-view="${view}"]`); }
  settle(ms = 0) { return new Promise(r => setTimeout(r, ms)); }
  toast() { return this.text('#toast .msg'); }
  sheetOpen() { return this.el('#sheet').classList.contains('show'); }
  rows() { return this.$$('#gTbl tr[data-id]'); }

  // Sadržaj localStorage, za simulaciju ponovnog otvaranja aplikacije.
  storage() {
    const ls = this.w.localStorage, out = {};
    for (let i = 0; i < ls.length; i++) out[ls.key(i)] = ls.getItem(ls.key(i));
    return out;
  }

  // Umesto preuzimanja fajla hvata ono što bi aplikacija izvezla.
  captureFiles() {
    const files = [];
    this.w.shareFile = (name, text, mime) => files.push({ name, text, mime });
    return files;
  }

  // Unos merenja kroz formu na tabu Rast.
  async addMeasure({ daysAgo = 0, kg, cm } = {}) {
    this.tab('growth');
    this.click('#mAdd');
    if (daysAgo) this.type('#mD', dayISO(daysAgo));
    if (kg != null) this.type('#mW', kg);
    if (cm != null) this.type('#mH', cm);
    this.click('#mOk');
    await this.settle();
  }

  // „Sinhronizuj sada" iz panela Google tabele.
  async syncNow() {
    this.click('#syncBtn');
    this.click('#kSync');
    await this.settle(700);
  }

  close() {
    this.w.close();
    assert.deepEqual(this.errors.map(e => String((e.cause && e.cause.stack) || e.message || e)), [], 'Greška u skripti aplikacije');
  }
}

async function open({ storage = {}, fetch } = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => { if (e.type === 'unhandled-exception') errors.push(e); });
  const dom = await JSDOM.fromFile(path.join(__dirname, '..', 'index.html'), {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(w) {
      const RealDate = w.Date, fixed = new RealDate(...TODAY).getTime();
      w.Date = class extends RealDate {
        constructor(...a) { if (a.length) super(...a); else super(fixed); }
        static now() { return fixed; }
      };
      w.scrollTo = () => {};
      for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
      if (fetch) w.fetch = fetch;
    },
  });
  const app = new App(dom, errors);
  await app.settle();
  return app;
}

module.exports = { open, dayISO };
