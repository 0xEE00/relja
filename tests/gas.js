'use strict';
// Izvršava apps-script/Code.gs van Google-a: nad lažnom tabelom u memoriji i sa lažnim Apps Script servisima.
// Vraća i fetch() kojim aplikacija u testu priča sa tom skriptom, kao da je objavljena kao web app.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SCRIPT = path.join(__dirname, '..', 'apps-script', 'Code.gs');
const KEY = 'probnikod1';

// Prazna ćelija je '' kao u Google tabeli.
class FakeSheet {
  constructor() { this.name = 'Sheet1'; this.rows = []; }
  setName(n) { this.name = n; }
  setFrozenRows() {}
  getLastRow() {
    let n = this.rows.length;
    while (n > 0 && (this.rows[n - 1] || []).every(v => v === '' || v == null)) n--;
    return n;
  }
  getLastColumn() {
    return Math.max(0, ...this.rows.map(r => { let n = r.length; while (n > 0 && (r[n - 1] === '' || r[n - 1] == null)) n--; return n; }));
  }
  appendRow(values) { this.rows[this.getLastRow()] = values.slice(); }
  deleteRow(i) { this.rows.splice(i - 1, 1); }
  getRange(row, col, nrows = 1, ncols = 1) {
    const sheet = this;
    const fmt = { setFontWeight() { return fmt; }, setNumberFormat() { return fmt; } };
    if (typeof row === 'string') return fmt; // npr. 'C:D' samo za format
    const r0 = row - 1, c0 = col - 1;
    return Object.assign(fmt, {
      getValues() {
        return Array.from({ length: nrows }, (_, i) => Array.from({ length: ncols }, (_, j) => {
          const v = (sheet.rows[r0 + i] || [])[c0 + j];
          return v == null ? '' : v;
        }));
      },
      setValues(values) {
        values.forEach((vals, i) => {
          const r = sheet.rows[r0 + i] || (sheet.rows[r0 + i] = []);
          vals.forEach((v, j) => { r[c0 + j] = v; });
        });
        return fmt;
      },
      sort({ column, ascending }) {
        const part = sheet.rows.slice(r0, r0 + nrows);
        part.sort((a, b) => (Number(a[column - 1]) - Number(b[column - 1])) * (ascending ? 1 : -1));
        sheet.rows.splice(r0, nrows, ...part);
        return fmt;
      },
    });
  }
}

// props: Script Properties; izostavljeno = ispravno podešena skripta.
function createServer({ props = { KEY, SHEET_ID: 'probna-tabela' }, file = SCRIPT } = {}) {
  const sheet = new FakeSheet();
  const book = { getSheetByName: n => (sheet.name === n ? sheet : null), getSheets: () => [sheet], setSpreadsheetTimeZone() {} };
  const text = content => { const o = { getContent: () => content, setMimeType: () => o }; return o; };
  const sandbox = {
    SpreadsheetApp: { openById: () => book },
    ContentService: { createTextOutput: text, MimeType: { JSON: 'json' } },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null) }) },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: 'Code.gs' });

  const requests = [];
  const get = k => JSON.parse(sandbox.doGet({ parameter: { k } }).getContent());
  const post = body => JSON.parse(sandbox.doPost({ postData: { contents: body } }).getContent());
  const fetch = async (url, opts = {}) => {
    const body = opts.method === 'POST' ? String(opts.body) : '';
    requests.push(body || String(url));
    const res = body ? post(body) : get(new URL(String(url)).searchParams.get('k'));
    return { json: async () => res };
  };
  return {
    sheet, fetch, get, post, requests,
    header: () => sheet.rows[0] || [],
    // Redovi sa podacima (bez zaglavlja), npr. dataRows('Merenje')
    dataRows: type => sheet.rows.slice(1).filter(r => r && r[0] !== '' && (!type || r[1] === type)),
  };
}

// Tabela kakvu je napravila prethodna verzija skripte: 8 kolona i jedan podoj.
function seedOldSheet(server, t) {
  server.sheet.name = 'Zapisi';
  server.sheet.rows = [
    ['ID', 'Tip', 'Početak', 'Kraj', 'Trajanje (min)', 'start_ms', 'end_ms', 'izmenjeno'],
    ['stari1', 'Podoj', new Date(t), '', '', t, '', new Date(t)],
  ];
}

module.exports = { createServer, seedOldSheet, KEY };
