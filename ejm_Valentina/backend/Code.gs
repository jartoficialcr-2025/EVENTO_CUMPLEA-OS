/**
 * Valentina · 30 — Backend de RSVP en Google Sheets (Google Apps Script)
 *
 * Qué hace:
 *  - doPost: recibe cada respuesta de la invitación y la guarda (o actualiza) en la hoja "Respuestas".
 *  - doGet : devuelve la lista de respuestas al panel del organizador, solo si el PIN es correcto.
 *
 * El PIN NO va en el código ni en la página: se guarda en
 * Configuración del proyecto → Propiedades de la secuencia de comandos → ORGANIZER_PIN
 */

const SHEET_NAME = 'Respuestas';
const HEADERS = ['id', 'creado', 'actualizado', 'nombre', 'asiste', 'personas', 'acompanantes', 'restricciones', 'mensaje'];
const MAX_PIN_FAILS = 20;          // intentos fallidos permitidos…
const PIN_WINDOW_SECONDS = 600;    // …cada 10 minutos (contador global)

/* ---------- Recibir una respuesta ---------- */
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const rec = sanitize_(JSON.parse(raw));
    if (!rec) return json_({ ok: false, error: 'invalid' });
    upsert_(rec);
    return json_({ ok: true, id: rec.id });
  } catch (err) {
    return json_({ ok: false, error: 'server' });
  } finally {
    try { lock.releaseLock(); } catch (_) { /* sin bloqueo activo */ }
  }
}

/* ---------- Leer respuestas (panel del organizador) ---------- */
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action !== 'list') return json_({ ok: true, service: 'valentina30-rsvp' });

  const props = PropertiesService.getScriptProperties();
  const cache = CacheService.getScriptCache();
  const expected = props.getProperty('ORGANIZER_PIN');
  if (!expected) return json_({ ok: false, error: 'no_pin_configured' });

  const fails = Number(cache.get('pin_fails') || 0);
  if (fails >= MAX_PIN_FAILS) return json_({ ok: false, error: 'too_many_attempts' });

  if (String(p.pin || '') !== String(expected)) {
    cache.put('pin_fails', String(fails + 1), PIN_WINDOW_SECONDS);
    return json_({ ok: false, error: 'bad_pin' });
  }
  return json_({ ok: true, rows: readAll_() });
}

/* ---------- Utilidades ---------- */
function sanitize_(b) {
  if (!b || typeof b !== 'object') return null;
  const id = String(b.id || '');
  const name = String(b.name || '').trim().slice(0, 80);
  if (!/^r_[a-z0-9]{6,30}$/.test(id) || name.length < 2) return null;
  const attending = b.attending === true;
  const companions = attending ? Math.min(10, Math.max(0, parseInt(b.companions, 10) || 0)) : 0;
  return {
    id: id,
    name: name,
    attending: attending,
    companions: companions,
    diet: attending ? String(b.diet || '').trim().slice(0, 120) : '',
    message: String(b.message || '').trim().slice(0, 400),
    createdAt: String(b.createdAt || new Date().toISOString()).slice(0, 40)
  };
}

// Evita que un texto como "=IMPORTXML(...)" se ejecute como fórmula en la hoja
function safe_(text) {
  const s = String(text || '');
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function upsert_(r) {
  const sh = getSheet_();
  const now = new Date().toISOString();
  const last = sh.getLastRow();
  let rowIndex = -1;
  let created = r.createdAt;

  if (last > 1) {
    const rows = sh.getRange(2, 1, last - 1, 2).getValues(); // id, creado
    for (let i = 0; i < rows.length; i++) {
      if (rows[i][0] === r.id) { rowIndex = i + 2; created = rows[i][1] || created; break; }
    }
  }
  const values = [[
    r.id, created, now, safe_(r.name), r.attending ? 'Sí' : 'No',
    r.attending ? 1 + r.companions : 0, r.companions, safe_(r.diet), safe_(r.message)
  ]];
  if (rowIndex > 0) sh.getRange(rowIndex, 1, 1, HEADERS.length).setValues(values);
  else sh.getRange(last + 1, 1, 1, HEADERS.length).setValues(values);
}

function readAll_() {
  const sh = getSheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, HEADERS.length).getValues().map(function (r) {
    return {
      id: r[0], createdAt: r[1], updatedAt: r[2], name: r[3],
      attending: r[4] === 'Sí', companions: Number(r[6]) || 0, diet: r[7], message: r[8]
    };
  });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
