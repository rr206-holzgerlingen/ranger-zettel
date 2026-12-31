/* RR206 Dateiablage. Läuft im Google-Konto des Stamms und legt PDFs und Bilder in den Ordner „RR206 Dateien“.
   Bereitstellen als Web-App: „Ausführen als: Ich“, „Zugriff: Jeder“. „Jeder“ heißt nur, dass die App das Skript erreichen darf.
   Ohne gültige Anmeldung in der App und einen Zugang in der Datenbank gibt es nichts heraus und nimmt nichts an. */
const PROJEKT = 'rr206-c8cbc', ORDNER = 'RR206 Dateien', MAX = 10 * 1024 * 1024;
const ARTEN = { 'application/pdf': [37, 80, 68, 70], 'image/jpeg': [255, 216, 255], 'image/png': [137, 80, 78, 71] };

function doGet() { return ContentService.createTextOutput('Die Dateiablage von RR206 läuft.'); }

function doPost(e) {
  let a;
  try { a = machen(JSON.parse(e.postData.contents)); }
  catch (x) { console.error(x); a = { fehler: /quota|storage|speicher/i.test(String(x)) ? 'voll' : 'fehler' }; }
  return ContentService.createTextOutput(JSON.stringify(a)).setMimeType(ContentService.MimeType.JSON);
}

function machen(q) {
  const ich = wer(q.token);
  if (!ich) return { fehler: 'zugang' };
  if (q.a === 'stand') {
    if (!ich.admin) return { fehler: 'recht' };
    const o = ordner();
    return { ok: true, belegt: DriveApp.getStorageUsed(), gesamt: DriveApp.getStorageLimit(), ordner: o.getUrl() };
  }
  if (q.a === 'hoch') {
    const kopf = ARTEN[q.t];
    if (!kopf) return { fehler: 'art' };
    if (typeof q.d !== 'string' || q.d.length > MAX * 1.4) return { fehler: 'gross' };
    const b = Utilities.base64Decode(q.d);
    if (b.length > MAX) return { fehler: 'gross' };
    if (kopf.some((w, i) => (b[i] & 255) !== w)) return { fehler: 'art' };
    const name = String(q.n || 'Datei').replace(/[\\\/\u0000-\u001f]/g, ' ').slice(0, 120);
    const f = ordner().createFile(Utilities.newBlob(b, q.t, name));
    f.setDescription('Hochgeladen in RR206 von ' + ich.mail);
    return { ok: true, id: f.getId() };
  }
  const f = datei(q.id);
  if (!f) return { fehler: 'weg' };
  if (q.a === 'lies') {
    if (f.getSize() > MAX) return { fehler: 'gross' };
    const b = f.getBlob();
    return { ok: true, t: b.getContentType(), d: Utilities.base64Encode(b.getBytes()) };
  }
  if (q.a === 'weg') {
    if (!ich.admin && f.getDescription() !== 'Hochgeladen in RR206 von ' + ich.mail) return { fehler: 'recht' };
    f.setTrashed(true); // bleibt 30 Tage im Papierkorb von Drive
    return { ok: true };
  }
  return { fehler: 'fehler' };
}

/* Die Anmeldung prüft Firebase selbst: Mit ihr wird der eigene Zugang gelesen. Ist sie falsch oder abgelaufen oder fehlt der Zugang, kommt nichts zurück */
function wer(token) {
  if (typeof token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return null;
  let mail;
  try {
    let t = token.split('.')[1]; while (t.length % 4) t += '=';
    mail = String(JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(t)).getDataAsString('UTF-8')).email || '').toLowerCase();
  } catch (x) { return null; }
  if (!mail) return null;
  const r = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + PROJEKT + '/databases/(default)/documents/zugang/' + encodeURIComponent(mail), { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  const d = JSON.parse(r.getContentText()).fields || {};
  return { mail: mail, admin: !!(d.admin && d.admin.booleanValue === true) };
}

function ordner() {
  const p = PropertiesService.getScriptProperties(), s = LockService.getScriptLock();
  s.waitLock(20000);
  try {
    const id = p.getProperty('ordner');
    if (id) { try { const o = DriveApp.getFolderById(id); if (!o.isTrashed()) return o; } catch (x) { } }
    const o = DriveApp.createFolder(ORDNER);
    p.setProperty('ordner', o.getId());
    return o;
  } finally { s.releaseLock(); }
}

/* Nur Dateien aus dem eigenen Ordner, nie etwas anderes aus dem Drive */
function datei(id) {
  const soll = PropertiesService.getScriptProperties().getProperty('ordner');
  if (!soll || typeof id !== 'string' || !/^[\w-]{10,}$/.test(id)) return null;
  try {
    const f = DriveApp.getFileById(id), p = f.getParents();
    if (f.isTrashed()) return null;
    while (p.hasNext()) if (p.next().getId() === soll) return f;
  } catch (x) { }
  return null;
}
