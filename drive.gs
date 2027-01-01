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
    return { ok: true, v: 5, kal: typeof Calendar !== 'undefined', belegt: DriveApp.getStorageUsed(), gesamt: DriveApp.getStorageLimit(), ordner: o.getUrl() };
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
   Jeder Leiter hat auf Wunsch einen kleinen eigenen Kalender „RR206“: seine Dienste und Programme und die Erinnerungen dazu.
   Die App eines Teams schickt die Termine des Teams, das Skript stellt daraus für jede Person ihren Kalender zusammen. Jeder kommt nur an seinen eigenen.
   kp_ = Kalender, Team und Auswahl einer Person, kr_ = ihre einzelnen Erinnerungen, kh_ = Stand beim letzten Eintragen */
const ARTEN_K = ['dienst', 'zust', 'treff', 'aufg'];

function kalender(q, ich) {
  if (typeof Calendar === 'undefined') return { fehler: 'kalender' };
  if (!/^[\w-]{1,80}$/.test(ich.person)) return { fehler: 'recht' };
  const P = PropertiesService.getScriptProperties(), s = LockService.getScriptLock(), ip = ich.person, k = 'kp_' + ip, gruppe = ich.team || 'p:' + ip;
  const lies = x => { const w = P.getProperty(x); return w ? JSON.parse(w) : null; }, merk = (x, w) => P.setProperty(x, JSON.stringify(w));
  const fehlt = f => /not found|404|410|deleted/i.test(String(f));
  const tot = id => { try { Calendar.Calendars.remove(id); } catch (f) { if (!fehlt(f)) throw f; } };
  const vergiss = p => ['kp_', 'kr_', 'kh_'].forEach(v => P.deleteProperty(v + p));
  const fuellen = (p, e, l) => eintragen(e.id, zusammen(l, auswahlVon(e.o), lies('kr_' + p) || [], p), P, 'kh_' + p);
  s.waitLock(28000);
  try {
    if (q.a === 'kpwer') { // Die Verwaltung meldet den Stand aller Leiter: gelöschte verlieren den Kalender, beim Teamwechsel wird er geleert und neu gefüllt
      if (!ich.admin) return { fehler: 'recht' };
      const w = q.w && typeof q.w === 'object' ? q.w : {}, alle = P.getProperties(); let n = 0;
      if (!Object.keys(w).length) return { ok: true, n: 0 };
      for (const x in alle) {
        if (/^kal_/.test(x)) { tot(alle[x]); P.deleteProperty(x); P.deleteProperty(x.replace('kal_', 'kalh_')); n++; continue; } // frühere Teamkalender
        if (!/^kp_/.test(x)) continue;
        const p = x.slice(3), e = JSON.parse(alle[x]), l = w[p];
        if (!l || String(l.m).toLowerCase() !== e.mail) { tot(e.id); vergiss(p); n++; continue; }
        const g = l.t || 'p:' + p;
        if (g !== e.g) { e.g = g; merk(x, e); eintragen(e.id, [], P, 'kh_' + p); n++; }
      }
      return { ok: true, n: n };
    }
    const L = Array.isArray(q.l) ? q.l.slice(0, 250) : [];
    if (q.a === 'kp') {
      const alle = P.getProperties(); let da = 0, n = 0;
      for (const x in alle) {
        if (!/^kp_/.test(x)) continue;
        const e = JSON.parse(alle[x]), p = x.slice(3); if (e.g !== gruppe && p !== ip) continue;
        if (p === ip && e.g !== gruppe) { e.g = gruppe; merk(x, e); }
        da++; try { n += fuellen(p, e, L); } catch (f) { if (fehlt(f)) vergiss(p); else throw f; }
      }
      return { ok: true, n: n, keiner: !da };
    }
    let e = lies(k);
    if (e && e.mail !== ich.mail) { tot(e.id); vergiss(ip); e = null; }
    if (e) try { Calendar.Calendars.get(e.id); } catch (f) { if (!fehlt(f)) throw f; vergiss(ip); e = null; }
    const antwort = x => Object.assign({ ok: true, an: !!e, o: e ? auswahlVon(e.o) : null, l: lies('kr_' + ip) || [] }, e ? { url: 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(e.id), set: 'https://calendar.google.com/calendar/r/settings/calendar/' + Utilities.base64Encode(e.id).replace(/=+$/, '') } : {}, x);
    if (q.a === 'kpstand') return antwort();
    if (q.a === 'kpaus') { if (e) { tot(e.id); vergiss(ip); e = null; } return antwort(); }
    let neu = false;
    const anlegen = o => {
      if (!e) { neu = true; e = { id: Calendar.Calendars.insert({ summary: 'RR206', description: 'Dienste, Programme und Erinnerungen aus der App RR206.', timeZone: 'Europe/Berlin' }).id, mail: ich.mail, o: o }; }
      e.g = gruppe; merk(k, e);
    };
    const fertig = () => {
      fuellen(ip, e, L);
      try { Calendar.Acl.get(e.id, 'user:' + ich.mail); } catch (x) { Calendar.Acl.insert({ role: 'reader', scope: { type: 'user', value: ich.mail } }, e.id, { sendNotifications: true }); }
      return antwort({ neu: neu });
    };
    if (q.a === 'kpan') { const o = auswahlVon(Object.assign({}, q.o, { v: 2 })); anlegen(o); e.o = o; merk(k, e); return fertig(); }
    if (q.a === 'kpr') { // eine einzelne Erinnerung anlegen oder löschen
      const x = q.x || {}, da = L.map(y => y.k + ':' + y.id), l = (lies('kr_' + ip) || []).filter(y => !(y.k === x.k && y.tage === x.tage && y.uhr === x.uhr) && da.includes(y.k));
      if (!/^(treff|stufe|aktion|dienst):[\w|-]{1,120}$/.test(x.k) || !tageOk(x.tage) || !UHR.test(x.uhr)) return { fehler: 'fehler' };
      if (!q.aus) { if (l.length >= 50) return { fehler: 'viele' }; l.push({ k: x.k, tage: x.tage, uhr: x.uhr, t: String(x.t || '').slice(0, 100) }); anlegen({ v: 2, t: [], d: [], z: [], uhr: '18:00' }); }
      P.setProperty('kr_' + ip, JSON.stringify(l));
      return e ? fertig() : antwort();
    }
    return { fehler: 'fehler' };
  } finally { s.releaseLock(); }
}

const UHR = /^([01]\d|2[0-3]):[0-5]\d$/, tageOk = t => t >= 0 && t <= 60 && t % 1 === 0;
/* t = was hinein soll, d und z = wie viele Tage vorher an eigene Dienste und eigene Programme erinnert wird */
function auswahlVon(o) {
  if (!o || o.v !== 2) return { v: 2, t: ['dienst', 'zust'], d: [3], z: [7], uhr: '18:00' };
  const r = x => (Array.isArray(x) ? x : []).filter(tageOk).slice(0, 6);
  return { v: 2, t: (Array.isArray(o.t) ? o.t : []).filter(x => ARTEN_K.includes(x)), d: r(o.d), z: r(o.z), uhr: UHR.test(o.uhr) ? o.uhr : '18:00' };
}

/* Alles, was im Kalender dieser Person stehen soll. Erinnerungen hängen an ihrem Termin: wird er verlegt, wandern sie mit,
   fällt er weg oder ist jemand anderes dran, verschwinden sie */
function zusammen(l, o, r, p) {
  const heute = Utilities.formatDate(new Date(), 'Europe/Berlin', 'yyyy-MM-dd'), aus = [], drin = {}, tag = x => String(x.a).slice(8, 10) + '.' + String(x.a).slice(5, 7) + '.', text = l => l.filter(Boolean).join('\n\n');
  const erinnern = (x, tage, uhr, titel) => {
    const id = [x.k, x.id, tage, uhr].join('|'), d = new Date(String(x.a).slice(0, 10) + 'T12:00:00Z'); if (drin[id]) return; drin[id] = 1;
    d.setUTCDate(d.getUTCDate() - tage);
    const t = d.toISOString().slice(0, 10); if (t < heute) return;
    const m = +uhr.slice(3) + 15, h = +uhr.slice(0, 2), ende = m > 59 && h === 23 ? '23:59' : ('0' + (h + (m > 59 ? 1 : 0))).slice(-2) + ':' + ('0' + m % 60).slice(-2);
    aus.push({ id: id, a: t + 'T' + uhr + ':00', b: t + 'T' + ende + ':00', frei: true, t: titel, d: text([x.t + ' am ' + tag(x) + (x.a.length > 10 ? ' um ' + x.a.slice(11, 16) + ' Uhr' : ''), x.u]) });
  };
  for (const x of l) {
    if (!x || x.w && !x.w.includes(p)) continue;
    const mein = x.k === 'treff' && x.z && x.z.includes(p);
    if (o.t.includes(x.k) && (x.k !== 'treff' || x.g) || mein && o.t.includes('zust')) aus.push({ id: x.k + ':' + x.id, a: x.a, b: x.b, o: x.o, t: mein ? 'Dein Programm: ' + x.t : x.t + (x.k === 'treff' && x.n ? ' (' + x.n + ')' : ''), d: text([x.zu, x.da, x.x, x.u]) });
    for (const q of r) if (q.k === x.k + ':' + x.id) erinnern(x, q.tage, q.uhr, q.t || 'Denk an: ' + x.t);
    if (x.k === 'dienst') o.d.forEach(t => erinnern(x, t, o.uhr, 'Vorbereiten: ' + (x.n || x.t) + ' am ' + tag(x)));
    if (mein) o.z.forEach(t => erinnern(x, t, o.uhr, 'Vorbereiten: ' + x.t + ' am ' + tag(x)));
  }
  return aus;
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
    const e = { summary: String(x.t || '').slice(0, 200), location: String(x.o || '').slice(0, 200), description: String(x.d || '').slice(0, 3000), start: z(x.a), end: z(x.b), status: 'confirmed', transparency: x.a.length > 10 && !x.frei ? 'opaque' : 'transparent', extendedProperties: { private: { h: h } } };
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
