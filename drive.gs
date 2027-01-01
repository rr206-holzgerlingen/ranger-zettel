/* RR206 Dateiablage. Läuft im Google-Konto des Stamms und legt PDFs und Bilder in den Ordner „RR206 Dateien“,
   darin je Thema in einen eigenen Unterordner. Führt außerdem je Team einen Google Kalender, den sich die Leiter freigeben lassen.
   Dafür links bei „Dienste“ die „Google Calendar API“ hinzufügen und einmal die Funktion „einrichten“ ausführen.
   Bereitstellen als Web-App: „Ausführen als: Ich“, „Zugriff: Jeder“. „Jeder“ heißt nur, dass die App das Skript erreichen darf.
   Ohne gültige Anmeldung in der App und einen Zugang in der Datenbank gibt es nichts heraus und nimmt nichts an. */
const PROJEKT = 'rr206-c8cbc', ORDNER = 'RR206 Dateien', MAX = 10 * 1024 * 1024;
const ARTEN = { 'application/pdf': [37, 80, 68, 70], 'image/jpeg': [255, 216, 255], 'image/png': [137, 80, 78, 71] };

/* Einmal im Editor ausführen, dann fragt Google nach allen nötigen Rechten */
function einrichten() { ordner(); if (typeof Calendar !== 'undefined') Calendar.CalendarList.list({ maxResults: 1 }); }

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
    return { ok: true, v: 3, kal: typeof Calendar !== 'undefined', belegt: DriveApp.getStorageUsed(), gesamt: DriveApp.getStorageLimit(), ordner: o.getUrl() };
  }
  if (q.a === 'hoch') {
    const kopf = ARTEN[q.t];
    if (!kopf) return { fehler: 'art' };
    if (typeof q.d !== 'string' || q.d.length > MAX * 1.4) return { fehler: 'gross' };
    const b = Utilities.base64Decode(q.d);
    if (b.length > MAX) return { fehler: 'gross' };
    if (kopf.some((w, i) => (b[i] & 255) !== w)) return { fehler: 'art' };
    const name = String(q.n || 'Datei').replace(/[\\\/\u0000-\u001f]/g, ' ').slice(0, 120);
    const f = thema(q.k).createFile(Utilities.newBlob(b, q.t, name));
    f.setDescription('Hochgeladen in RR206 von ' + ich.mail);
    return { ok: true, id: f.getId() };
  }
  if (q.a === 'ordne') { // Dateien in den Ordner ihres Themas schieben
    let n = 0;
    for (const [id, k] of (Array.isArray(q.l) ? q.l : []).slice(0, 100)) {
      const f = datei(id); if (!f) continue;
      const o = thema(k), p = f.getParents();
      if (p.hasNext() && p.next().getId() === o.getId()) continue;
      f.moveTo(o); n++;
    }
    return { ok: true, n: n };
  }
  if (/^kal/.test(q.a)) return kalender(q, ich);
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
  return { mail: mail, team: String((d.team && d.team.stringValue) || ''), admin: !!(d.admin && d.admin.booleanValue === true) };
}

/* ---------- Kalender je Team ----------
   Jeder kommt nur an den Kalender des eigenen Teams und kann ihn nur für die eigene Adresse freigeben */
function kalender(q, ich) {
  if (typeof Calendar === 'undefined') return { fehler: 'kalender' };
  const P = PropertiesService.getScriptProperties(), s = LockService.getScriptLock();
  s.waitLock(25000);
  try {
    if (q.a === 'kalwer') { // Die Verwaltung meldet, wer in welchem Team ist. Alle anderen verlieren die Freigabe
      if (!ich.admin) return { fehler: 'recht' };
      const w = q.w && typeof q.w === 'object' ? q.w : {}, alle = P.getProperties(); let n = 0;
      if (!Object.keys(w).length) return { ok: true, n: 0 };
      for (const k in alle) {
        if (!/^kal_/.test(k)) continue;
        let l; try { l = Calendar.Acl.list(alle[k], { maxResults: 250 }).items || []; } catch (x) { continue; }
        for (const a of l) if (a.role === 'reader' && a.scope.type === 'user' && w[String(a.scope.value).toLowerCase()] !== k.slice(4)) { Calendar.Acl.remove(alle[k], a.id); n++; }
      }
      return { ok: true, n: n };
    }
    if (!/^[\w-]{1,80}$/.test(ich.team)) return { fehler: 'recht' };
    const k = 'kal_' + ich.team; let id = P.getProperty(k);
    if (id) { try { Calendar.Calendars.get(id); } catch (x) { if (!/not found|404/i.test(String(x))) throw x; id = null; P.deleteProperty(k); } }
    const regel = 'user:' + ich.mail, url = i => 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(i);
    const dabei = () => { try { return Calendar.Acl.get(id, regel).role !== 'none'; } catch (x) { return false; } };
    if (q.a === 'kalstand') return { ok: true, an: !!id && dabei(), url: id ? url(id) : '' };
    if (q.a === 'kalaus') { if (id && dabei() && Calendar.Acl.get(id, regel).role === 'reader') Calendar.Acl.remove(id, regel); return { ok: true }; }
    if (q.a !== 'kal' && q.a !== 'kalan') return { fehler: 'fehler' };
    if (!id) {
      if (q.a === 'kal') return { ok: true, keiner: true };
      id = Calendar.Calendars.insert({ summary: 'RR206 ' + String(q.n || 'Team').slice(0, 60), description: 'Kommt aus der App RR206. Änderungen bitte dort eintragen.', timeZone: 'Europe/Berlin' }).id;
      P.setProperty(k, id); P.deleteProperty('kalh_' + ich.team);
    }
    const n = eintragen(id, Array.isArray(q.l) ? q.l.slice(0, 90) : [], P, 'kalh_' + ich.team);
    if (q.a === 'kalan' && !dabei()) Calendar.Acl.insert({ role: 'reader', scope: { type: 'user', value: ich.mail } }, id, { sendNotifications: true });
    return { ok: true, n: n, an: q.a === 'kalan' || undefined, url: url(id) };
  } finally { s.releaseLock(); }
}

const hexe = t => Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, t, Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');

/* Gleicht die kommenden Termine ab: neue anlegen, geänderte ändern, weggefallene löschen. Vergangenes bleibt stehen */
function eintragen(id, l, P, merk) {
  const heute = Utilities.formatDate(new Date(), 'Europe/Berlin', 'yyyy-MM-dd'), stand = hexe(heute + JSON.stringify(l));
  if (P.getProperty(merk) === stand) return 0;
  const da = {}; let seite, n = 0;
  do {
    const r = Calendar.Events.list(id, { timeMin: heute + 'T00:00:00+01:00', singleEvents: true, maxResults: 250, pageToken: seite });
    (r.items || []).forEach(e => { da[e.id] = (e.extendedProperties && e.extendedProperties.private && e.extendedProperties.private.h) || '-'; });
    seite = r.nextPageToken;
  } while (seite);
  const T = /^\d{4}-\d\d-\d\d(T\d\d:\d\d:00)?$/;
  for (const x of l) {
    if (!x || !T.test(x.a) || !T.test(x.b) || x.a.length !== x.b.length) continue;
    const z = w => w.length > 10 ? { dateTime: w, timeZone: 'Europe/Berlin' } : { date: w }, h = hexe(JSON.stringify(x)), eid = 'rr' + hexe(String(x.id));
    const e = { summary: String(x.t || '').slice(0, 200), location: String(x.o || '').slice(0, 200), description: String(x.d || '').slice(0, 3000), start: z(x.a), end: z(x.b), status: 'confirmed', transparency: x.a.length > 10 ? 'opaque' : 'transparent', extendedProperties: { private: { h: h } } };
    if (da[eid] === h) { delete da[eid]; continue; }
    if (da[eid]) Calendar.Events.update(e, id, eid);
    else try { Calendar.Events.insert(Object.assign({ id: eid }, e), id); } catch (w) { if (!/already exists|duplicate|409/i.test(String(w))) throw w; Calendar.Events.update(e, id, eid); }
    delete da[eid]; n++;
  }
  for (const eid in da) if (/^rr[0-9a-f]{32}$/.test(eid)) { Calendar.Events.remove(id, eid); n++; }
  P.setProperty(merk, stand);
  return n;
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

/* Unterordner für ein Thema. Umbenennen im Drive geht, dann entsteht beim nächsten Mal ein neuer */
function thema(k) {
  const name = String(k || '').replace(/[\\\/\u0000-\u001f]/g, ' ').trim().slice(0, 60) || 'Ohne Thema', o = ordner(), s = LockService.getScriptLock();
  s.waitLock(20000);
  try {
    const l = o.getFoldersByName(name);
    while (l.hasNext()) { const u = l.next(); if (!u.isTrashed()) return u; }
    return o.createFolder(name);
  } finally { s.releaseLock(); }
}

/* Nur Dateien aus dem eigenen Ordner und seinen Unterordnern, nie etwas anderes aus dem Drive */
function datei(id) {
  const soll = PropertiesService.getScriptProperties().getProperty('ordner');
  if (!soll || typeof id !== 'string' || !/^[\w-]{10,}$/.test(id)) return null;
  try {
    const f = DriveApp.getFileById(id);
    if (f.isTrashed()) return null;
    let p = f.getParents();
    for (let i = 0; i < 4 && p.hasNext(); i++) { const o = p.next(); if (o.getId() === soll) return f; p = o.getParents(); }
  } catch (x) { }
  return null;
}
