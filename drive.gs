/* RR206 Dateiablage. Läuft im Google-Konto des Stamms und legt PDFs und Bilder in den Ordner „RR206 Dateien“,
   darin je Thema in einen eigenen Unterordner. Führt außerdem für jeden Leiter, der das möchte, einen Google Kalender.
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
    return { ok: true, v: 4, kal: typeof Calendar !== 'undefined', belegt: DriveApp.getStorageUsed(), gesamt: DriveApp.getStorageLimit(), ordner: o.getUrl() };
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
  if (/^kp/.test(q.a)) return kalender(q, ich);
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
  return { mail: mail, team: String((d.team && d.team.stringValue) || ''), person: String((d.person && d.person.stringValue) || ''), admin: !!(d.admin && d.admin.booleanValue === true) };
}

/* ---------- Kalender je Person ----------
   Jeder Leiter hat auf Wunsch einen eigenen Kalender mit seiner Auswahl. Die App eines Teams schickt alle Termine des Teams,
   das Skript stellt daraus für jede Person aus dem Team den passenden Kalender zusammen. Jeder kommt nur an seinen eigenen. */
function kalender(q, ich) {
  if (typeof Calendar === 'undefined') return { fehler: 'kalender' };
  if (!/^[\w-]{1,80}$/.test(ich.person)) return { fehler: 'recht' };
  const P = PropertiesService.getScriptProperties(), s = LockService.getScriptLock(), k = 'kp_' + ich.person, gruppe = ich.team || 'p:' + ich.person;
  const lies = x => { const w = P.getProperty(x); return w ? JSON.parse(w) : null; }, merk = (x, w) => P.setProperty(x, JSON.stringify(w));
  const weg = (x, id) => { try { Calendar.Calendars.remove(id); } catch (e) { if (!/not found|404|410|deleted/i.test(String(e))) throw e; } P.deleteProperty(x); P.deleteProperty(x.replace(/^kp_/, 'kh_')); };
  s.waitLock(28000);
  try {
    if (q.a === 'kpwer') { // Die Verwaltung meldet den Stand aller Leiter: gelöschte verlieren den Kalender, beim Teamwechsel wird er geleert und neu gefüllt
      if (!ich.admin) return { fehler: 'recht' };
      const w = q.w && typeof q.w === 'object' ? q.w : {}, alle = P.getProperties(); let n = 0;
      if (!Object.keys(w).length) return { ok: true, n: 0 };
      for (const x in alle) {
        if (/^kal_/.test(x)) { weg(x, alle[x]); P.deleteProperty(x.replace('kal_', 'kalh_')); n++; continue; } // frühere Teamkalender
        if (!/^kp_/.test(x)) continue;
        const p = x.slice(3), e = JSON.parse(alle[x]), l = w[p];
        if (!l || String(l.m).toLowerCase() !== e.mail) { weg(x, e.id); n++; continue; }
        const g = l.t || 'p:' + p;
        if (g !== e.g) { e.g = g; merk(x, e); eintragen(e.id, [], P, 'kh_' + p); n++; }
      }
      return { ok: true, n: n };
    }
    let e = lies(k);
    if (e && (e.g !== gruppe || e.mail !== ich.mail)) {
      if (e.mail !== ich.mail) { weg(k, e.id); e = null; } else { e.g = gruppe; merk(k, e); eintragen(e.id, [], P, 'kh_' + ich.person); }
    }
    const url = i => ({ url: 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(i), set: 'https://calendar.google.com/calendar/r/settings/calendar/' + Utilities.base64Encode(i).replace(/=+$/, '') });
    if (e) { try { Calendar.Calendars.get(e.id); } catch (x) { if (!/not found|404/i.test(String(x))) throw x; P.deleteProperty(k); P.deleteProperty('kh_' + ich.person); e = null; } }
    if (q.a === 'kpstand') return Object.assign({ ok: true, an: !!e, o: e ? e.o : null }, e ? url(e.id) : {});
    if (q.a === 'kpaus') { if (e) weg(k, e.id); return { ok: true }; }
    const L = Array.isArray(q.l) ? q.l.slice(0, 250) : [];
    if (q.a === 'kpan') {
      const o = q.o || {}, f = (x, r) => (Array.isArray(x) ? x : []).filter(y => r.includes(y)), neu = !e;
      if (neu) e = { id: Calendar.Calendars.insert({ summary: 'RR206', description: 'Kommt aus der App RR206. Was hier steht, stellst du dort ein.', timeZone: 'Europe/Berlin' }).id, mail: ich.mail };
      e.g = gruppe; e.o = { t: f(o.t, KARTEN), i: f(o.i, ['da', 'an', 'mat']), fort: o.fort === true }; merk(k, e);
      const n = eintragen(e.id, auswahl(L, e.o, ich.person), P, 'kh_' + ich.person);
      try { Calendar.Acl.get(e.id, 'user:' + ich.mail); } catch (x) { Calendar.Acl.insert({ role: 'reader', scope: { type: 'user', value: ich.mail } }, e.id, { sendNotifications: true }); }
      return Object.assign({ ok: true, n: n, an: true, neu: neu, o: e.o }, url(e.id));
    }
    if (q.a !== 'kp') return { fehler: 'fehler' };
    const alle = P.getProperties(); let da = 0, n = 0;
    for (const x in alle) {
      if (!/^kp_/.test(x)) continue;
      const w = JSON.parse(alle[x]), p = x.slice(3); if (w.g !== gruppe) continue;
      try { n += eintragen(w.id, auswahl(L, w.o, p), P, 'kh_' + p); da++; } catch (f) { if (/not found|404/i.test(String(f))) P.deleteProperty(x); else throw f; }
    }
    return { ok: true, n: n, keiner: !da };
  } finally { s.releaseLock(); }
}

const KARTEN = ['treff', 'frei', 'stufe', 'aktion', 'dienst', 'aufg'];
/* Aus allen Terminen des Teams das, was diese Person haben möchte */
function auswahl(l, o, p) {
  const t = v => String(v || '');
  return l.filter(x => x && o.t.includes(x.k) && (!x.w || x.w.includes(p)) && !(o.fort && x.f && x.f.includes(p))).map(x => ({
    id: x.id, a: x.a, b: x.b, o: x.o, t: (x.f && x.f.includes(p) ? 'Ohne dich: ' : '') + t(x.t),
    d: [x.zu, o.i.includes('da') && x.da, o.i.includes('an') && x.an, x.x, o.i.includes('mat') && x.mat, x.u].filter(Boolean).join('\n\n')
  }));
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
