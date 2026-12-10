// Relja – baza u Google tabeli. Web app: Execute as "Me", Who has access "Anyone".
// Pristup je zaštićen porodičnim kodom koji se nalazi samo u privatnom linku aplikacije.
// Porodični kod i ID tabele nisu u ovom fajlu, nego u Project Settings → Script Properties:
//   KEY       porodični kod
//   SHEET_ID  ID Google tabele
//
// Posle svake izmene ovog fajla: Deploy → Manage deployments → Edit → Version: New version → Deploy
// (ne "New deployment", da adresa web app-a ostane ista).

// Verzija koju skripta javlja aplikaciji. 2: tip zapisa „Merenje" (težina u gramima, visina u cm).
// Aplikacija šalje merenja samo skripti koja javi verziju 2 ili veću.
const VERSION = 2;
const HEAD = ['ID', 'Tip', 'Početak', 'Kraj', 'Trajanje (min)', 'start_ms', 'end_ms', 'izmenjeno', 'Težina (g)', 'Visina (cm)'];
const NCOL = HEAD.length;

function prop_(name) {
  return PropertiesService.getScriptProperties().getProperty(name);
}

function sheet_() {
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  let s = ss.getSheetByName('Zapisi');
  if (!s) {
    s = ss.getSheets()[0];
    s.setName('Zapisi');
    ss.setSpreadsheetTimeZone('Europe/Belgrade');
    s.getRange(1, 1, 1, NCOL).setValues([HEAD]).setFontWeight('bold');
    s.setFrozenRows(1);
    s.getRange('C:D').setNumberFormat('dd.MM.yyyy HH:mm');
  } else {
    // Tabela iz starije verzije: dopuni zaglavlje kolona I i J, ali samo ako su prazne.
    const extra = s.getRange(1, 9, 1, NCOL - 8);
    if (extra.getValues()[0].every(v => v === '')) extra.setValues([HEAD.slice(8)]).setFontWeight('bold');
  }
  return s;
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Vraća razlog odbijanja ili '' ako je porodični kod ispravan.
function denied_(k) {
  const key = prop_('KEY');
  if (!key || !prop_('SHEET_ID')) return 'setup';
  return k === key ? '' : 'key';
}

function doGet(e) {
  const err = denied_(e && e.parameter && e.parameter.k);
  if (err) return out_({ ok: false, err: err });
  return out_({ ok: true, v: VERSION, events: list_() });
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, err: 'json' }); }
  const err = denied_(b && b.k);
  if (err) return out_({ ok: false, err: err });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { apply_(Array.isArray(b.ops) ? b.ops : []); } finally { lock.releaseLock(); }
  return out_({ ok: true, v: VERSION, events: list_() });
}

function pos_(v) {
  return v != null && v !== '' && isFinite(v) && Number(v) > 0;
}

function list_() {
  const s = sheet_();
  const n = s.getLastRow();
  if (n < 2) return [];
  return s.getRange(2, 1, n - 1, NCOL).getValues().filter(r => r[0] !== '').map(r => {
    const id = String(r[0]);
    if (r[1] === 'Podoj') return { id: id, type: 'feed', t: Number(r[5]) };
    if (r[1] === 'Kakio') return { id: id, type: 'poop', t: Number(r[5]) };
    if (r[1] === 'Merenje') {
      const m = { id: id, type: 'measure', t: Number(r[5]) };
      if (pos_(r[8])) m.g = Number(r[8]);
      if (pos_(r[9])) m.cm = Number(r[9]);
      return m;
    }
    return { id: id, type: 'sleep', start: Number(r[5]), end: (r[6] === '' || r[6] === null) ? null : Number(r[6]) };
  });
}

function valid_(ev) {
  if (!ev || typeof ev.id !== 'string' || !ev.id) return false;
  if (ev.type === 'feed' || ev.type === 'poop') return isFinite(ev.t);
  if (ev.type === 'sleep') return isFinite(ev.start) && (ev.end == null || isFinite(ev.end));
  if (ev.type === 'measure') return isFinite(ev.t) && (pos_(ev.g) || pos_(ev.cm));
  return false;
}

function row_(ev) {
  if (ev.type === 'measure') {
    const t = Number(ev.t);
    return [ev.id, 'Merenje', new Date(t), '', '', t, '', new Date(), pos_(ev.g) ? Number(ev.g) : '', pos_(ev.cm) ? Number(ev.cm) : ''];
  }
  const f = ev.type !== 'sleep';
  const st = Number(f ? ev.t : ev.start);
  const en = f || ev.end == null ? '' : Number(ev.end);
  return [ev.id, ev.type === 'feed' ? 'Podoj' : ev.type === 'poop' ? 'Kakio' : 'Spavanje', new Date(st), en === '' ? '' : new Date(en),
    en === '' ? '' : Math.round((en - st) / 60000), st, en, new Date(), '', ''];
}

function apply_(ops) {
  if (!ops.length) return;
  const s = sheet_();
  const n = s.getLastRow();
  const ids = n < 2 ? [] : s.getRange(2, 1, n - 1, 1).getValues().map(r => String(r[0]));
  for (const op of ops) {
    if (op && op.op === 'put' && valid_(op.ev)) {
      const i = ids.indexOf(op.ev.id);
      if (i >= 0) s.getRange(i + 2, 1, 1, NCOL).setValues([row_(op.ev)]);
      else { s.appendRow(row_(op.ev)); ids.push(op.ev.id); }
    } else if (op && op.op === 'del' && typeof op.id === 'string') {
      const i = ids.indexOf(op.id);
      if (i >= 0) { s.deleteRow(i + 2); ids.splice(i, 1); }
    }
  }
  const m = s.getLastRow();
  if (m > 2) s.getRange(2, 1, m - 1, NCOL).sort({ column: 6, ascending: true });
}

// Pokreni jednom iz editora (Run → setup) da se tabela pripremi i odobri pristup.
function setup() { sheet_(); }
