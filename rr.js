/* Verbindung zu Firebase: Anmeldung, Rechte und Daten. Die App selbst steht in index.html. */
window.RR = (() => {
  const FB = 'https://www.gstatic.com/firebasejs/13.5.1/', C = window.RR_CONFIG || {}, KAL = window.RR_KALENDER || {};
  let fs, au, store, auth, user = null, fertig, zu = false, zug = null, liest = false, teams = {}, ablage = '', regelnAlt = false, einl = null, code = '';
  const da = new Promise(r => fertig = r), ich = { admin: false, person: '', team: '', sl: '', gruender: false };
  const ABL = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  const mailVon = u => String(u?.email || '').toLowerCase();

  /* Persönlicher Link: #e=<Code>. Der Teil nach # geht nicht über das Netz und verschwindet gleich aus der Adresszeile */
  try {
    const m = location.hash.match(/^#e=([\w-]{30,60})$/); code = m ? m[1] : sessionStorage.rrCode || '';
    if (m) { sessionStorage.rrCode = code; history.replaceState(null, '', location.pathname + location.search) }
  } catch { }
  const codeWeg = () => { code = ''; try { delete sessionStorage.rrCode } catch { } };

  /* ---------- Anmeldeseite ---------- */
  const box = document.createElement('div'); box.id = 'rr-tor';
  box.innerHTML = `<style>#rr-tor{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:24px;background:linear-gradient(170deg,var(--kopf1),var(--kopf2));color:var(--aufk);text-align:center;overflow:auto}#rr-tor>div{display:grid;gap:18px;justify-items:center;max-width:380px;width:100%}#rr-tor img{width:132px;height:132px}#rr-tor .btn{min-height:52px;padding:10px 26px;border-radius:26px;box-shadow:none}#rr-tor .btn:not(.p){background:#fff;color:#00363b}#rr-tor button:disabled{opacity:.6}#rr-g{display:grid;gap:14px;width:100%;text-align:left;background:var(--bg);color:var(--ink);border-radius:24px;padding:20px}#rr-g .btn{justify-self:start}</style><div><img src="icon.png" alt=""><h1>RR206 Holzgerlingen</h1><p id="rr-t" role="status"></p><button type="button" class="btn" id="rr-b" hidden>Mit Google anmelden</button><div id="rr-g" hidden></div></div>`;
  const el = i => box.querySelector('#' + i);
  function tor(text, knopf) {
    if (text) document.querySelectorAll('dialog[open]').forEach(d => d.close());
    box.hidden = !text; el('rr-t').textContent = text || ''; el('rr-b').hidden = !knopf; el('rr-b').textContent = knopf || ''; el('rr-g').hidden = true;
  }
  el('rr-b').onclick = async () => {
    const b = el('rr-b'); b.disabled = true;
    try {
      const p = new au.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      if (user) { user = null; await au.signOut(auth) }
      zu = false; await au.signInWithPopup(auth, p);
    } catch (e) {
      const c = String(e?.code || e?.message || e);
      if (!auth.currentUser && !c.includes('cancelled-popup')) tor(c.includes('popup-closed') ? 'Das Google-Fenster ging zu, bevor die Anmeldung fertig war. Tippe noch einmal und warte, bis es sich von selbst schließt.'
        : c.includes('popup-blocked') ? 'Dein Browser hat das Anmeldefenster blockiert. Erlaube es und versuche es noch einmal.'
        : c.includes('network') ? 'Keine Verbindung. Prüfe dein Netz und versuche es noch einmal.'
        : c.includes('unauthorized-domain') ? 'Diese Adresse ist in Firebase noch nicht freigegeben: Authentication, Einstellungen, Autorisierte Domains.'
        : c.includes('operation-not-allowed') || c.includes('configuration-not-found') ? 'Die Google-Anmeldung ist in Firebase noch nicht eingeschaltet.'
        : 'Die Anmeldung hat nicht geklappt. Versuche es noch einmal. (' + c.replace('auth/', '').slice(0, 60) + ')', 'Mit Google anmelden');
    } finally { b.disabled = false }
  };

  /* ---------- Start ---------- */
  async function laden() {
    for (;;) {
      try { return await Promise.all(['app', 'auth', 'firestore'].map(n => import(FB + 'firebase-' + n + '.js'))) }
      catch { await new Promise(r => { const t = setTimeout(r, 10000); addEventListener('online', () => { clearTimeout(t); r() }, { once: true }) }) }
    }
  }
  const pfad = p => fs.doc(store, ...p.split('/'));
  const verboten = e => e?.code === 'permission-denied';
  async function start() {
    if (!C.apiKey) return tor('Die App ist noch nicht eingerichtet. Es fehlen die Zugangsdaten von Firebase in config.js.');
    const [app, a, f] = await laden(); au = a; fs = zaehlend(f);
    /* Ist das Tageskontingent leer, meldet Firestore keinen Fehler an die App, sondern nur ins Protokoll und versucht es weiter */
    app.onLog?.(p => { if (/resource.exhausted|maximum backoff/i.test(p.message || '')) grenzeVoll() }, { level: 'error' });
    const A = app.initializeApp(C);
    try { store = fs.initializeFirestore(A, { ignoreUndefinedProperties: true, localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }) }
    catch { store = fs.getFirestore(A) }
    auth = au.getAuth(A); auth.languageCode = 'de';
    au.onAuthStateChanged(auth, async u => {
      const vorher = user; user = u;
      if (!u && code) return tor('Du bist eingeladen! Melde dich mit deinem Google-Konto an, dann bist du dabei.', 'Mit Google anmelden');
      if (!u) return tor('Melde dich mit der Google-Adresse an, mit der du angelegt wurdest.', 'Mit Google anmelden');
      if (vorher && vorher.uid !== u.uid) return location.reload();
      tor('Einen Moment …');
      try { await rein() } catch (e) { tor(verboten(e) ? kein() : 'Keine Verbindung zur Datenbank. Prüfe dein Netz und öffne die App noch einmal.', verboten(e) ? 'Anderes Konto wählen' : '') }
    });
  }
  const kein = () => `${mailVon(user)} hat noch keinen Zugang. Schick diese Adresse der Person, die die App verwaltet. Sie kann dich dann anlegen.`;
  /* Rechte stehen in zugang/<adresse>. Der Gründer kommt auch ohne Eintrag hinein, seine Adresse steht in den Regeln. */
  async function rein() {
    const p = pfad('zugang/' + mailVon(user)); let s;
    try { s = await fs.getDocFromServer(p) } catch (e) { if (verboten(e)) throw e; s = await fs.getDoc(p) }
    if (s.exists()) {
      codeWeg(); const d = s.data(); Object.assign(ich, { admin: d.admin === true, person: d.person || '', team: d.team || '', sl: d.sl || '' });
      if (!d.seit && navigator.onLine) fs.updateDoc(p, { seit: heute() }).catch(() => { });
    } else if (code) return einloesen();
    else {
      /* Ohne Eintrag darf hier nur der Gründer lesen */
      const l = await fs.getDocsFromServer(fs.collection(store, 'leiter')); ich.admin = ich.gruender = true;
      if (l.empty) return neustart();
      return zuordnen(l.docs.map(d => ({ id: d.id, ...d.data() })));
    }
    const stand = JSON.stringify(ich);
    fs.onSnapshot(p, q => {
      if (q.metadata.fromCache || liest) return; if (!q.exists()) return location.reload();
      const d = q.data(); if (JSON.stringify({ admin: d.admin === true, person: d.person || '', team: d.team || '', sl: d.sl || '', gruender: false }) !== stand) location.reload();
    }, () => { });
    /* Die Verwaltung sieht alle Zugänge, Stammleiter die ihrer Stufe. Auf deren Abfrage wartet der Start nicht */
    const zg = (ich.admin || ich.sl) && new Promise(ok => horch(() => ich.admin ? fs.collection(store, 'zugang') : fs.query(fs.collection(store, 'zugang'), fs.where('stufe', '==', ich.sl)), q => { zug = new Map(q.docs.map(d => [d.data().person, { mail: d.id, ...d.data() }])); zugNeu.forEach(f => f()); ok() }, () => ok())); if (ich.admin) await zg;
    /* Nummer wie in firestore.rules bei match /regeln/. Kommt „verboten“, stehen in Firebase noch ältere Regeln */
    if (ich.admin) fs.getDoc(pfad('regeln/v4')).catch(e => { if (verboten(e)) { regelnAlt = true; dispatchEvent(new Event('rr-offen')) } });
    if (ich.admin || ich.sl) horch(() => ich.admin ? fs.collection(store, 'einladungen') : fs.query(fs.collection(store, 'einladungen'), fs.where('stufe', '==', ich.sl)), q => { einl = new Map(q.docs.map(d => [d.data().person, { code: d.id, ...d.data() }])); zugNeu.forEach(f => f()) }, e => { if (ich.admin && verboten(e)) { regelnAlt = true; dispatchEvent(new Event('rr-offen')) } });
    horch(() => pfad('einstellungen/drive'), q => { ablage = q.data()?.url || ''; dispatchEvent(new Event('rr-ablage')) }, () => { });
    tor(''); fertig();
  }
  /* Zugang anlegen und Einladung löschen in einem Schritt, so geht der Link nur einmal */
  async function einloesen() {
    const p = pfad('einladungen/' + code); let s;
    try { s = await fs.getDocFromServer(p) } catch (e) { if (!verboten(e)) throw e }
    const d = s?.exists() && s.data();
    if (!d || zeit(d.bis) < Date.now()) { codeWeg(); return tor('Diese Einladung gilt nicht mehr. Sie wurde schon benutzt oder ist abgelaufen. Lass dir einen neuen Link schicken.', 'Anderes Konto wählen') }
    tor(`Hallo ${d.n}!`); const g = el('rr-g'); g.hidden = false;
    g.innerHTML = '<p>Du wirst mit diesem Google-Konto verbunden. Der Link gilt nur einmal, danach meldest du dich immer damit an.</p><p style="overflow-wrap:anywhere"><b id="rr-m"></b></p><button type="button" class="btn p" id="rr-j">Verbinden</button><button type="button" class="btn" id="rr-a" style="box-shadow:var(--up1)">Anderes Konto</button><p class="err" id="rr-e" role="alert"></p>';
    el('rr-m').textContent = mailVon(user); el('rr-a').onclick = () => el('rr-b').click();
    el('rr-j').onclick = async () => {
      const b = el('rr-j'); b.disabled = true; el('rr-e').textContent = '';
      try { const { n, bis, ...z } = d, w = fs.writeBatch(store); w.set(pfad('zugang/' + mailVon(user)), { ...z, code }); w.delete(p); await w.commit(); codeWeg(); location.reload() }
      catch (e) { b.disabled = false; el('rr-e').textContent = verboten(e) ? 'Das hat die Datenbank abgelehnt. Vielleicht wurde der Link gerade schon benutzt. Lass dir einen neuen schicken.' : 'Das hat nicht geklappt. Prüfe dein Netz und versuche es noch einmal.' }
    };
  }
  const zeit = t => t?.toMillis ? t.toMillis() : new Date(t).getTime();
  const heute = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
  /* Erster Start: Daten aus dem Entwurf oder leer */
  function neustart() {
    tor('Willkommen! Die Datenbank ist noch leer.'); const g = el('rr-g'); g.hidden = false;
    g.innerHTML = '<p><b>Daten aus dem Entwurf übernehmen</b><br>Wähl die Datei „RR206 Daten“, die du bekommen hast.</p><span class="btn p up"><span id="rr-dn">Datei wählen</span><input type="file" id="rr-d" accept=".json,application/json" aria-label="Datei wählen"></span><p><b>Oder leer anfangen</b></p><label>Dein Vor- und Nachname<input id="rr-n" maxlength="60"></label><button type="button" class="btn" id="rr-l" style="box-shadow:var(--up1)">Leer anfangen</button><p class="err" id="rr-e" role="alert"></p>';
    const er = t => el('rr-e').textContent = t;
    el('rr-d').onchange = async e => { const f = e.target.files[0]; if (!f) return; el('rr-dn').textContent = 'Wird übernommen …'; er(''); try { await einlesen(JSON.parse(await f.text())); location.reload() } catch (x) { el('rr-dn').textContent = 'Datei wählen'; er(x?.text || 'Das hat nicht geklappt. Ist es die richtige Datei?') } };
    el('rr-l').onclick = async () => { const n = el('rr-n').value.trim(); if (!/\S\s+\S/.test(n)) return er('Trag deinen Vor- und Nachnamen ein.'); try { await leiterSetzen('l' + Date.now().toString(36), { name: n, rolle: 'Teamleiter', admin: true, mail: mailVon(user) }); location.reload() } catch { er('Das hat nicht geklappt. Bitte noch einmal versuchen.') } };
  }
  function zuordnen(l) {
    tor('Zu deiner Adresse gehört noch keine Person.'); const g = el('rr-g'); g.hidden = false; g.innerHTML = '<label>Wer bist du?<select id="rr-w"></select></label><button type="button" class="btn p" id="rr-o">Das bin ich</button>';
    for (const p of l) { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; el('rr-w').append(o) }
    el('rr-o').onclick = async () => { const p = l.find(q => q.id === el('rr-w').value), { id, ...d } = p; await leiterSetzen(id, { ...d, admin: true, mail: mailVon(user) }); location.reload() };
  }

  /* ---------- Zählen für die Tagesgrenze ----------
     Jedes Gerät zählt ungefähr mit und meldet es gesammelt in nutzung/<Tag>. Googles Tag wechselt um Mitternacht in Kalifornien */
  const zahl = { l: 0, s: 0 }; let nutz = null, vollSeit = '', zAus = false, sagVoll; const vollP = new Promise(r => sagVoll = r);
  const gTag = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Los_Angeles' });
  function freiAb() { const [h, m] = new Date().toLocaleTimeString('de-DE', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit' }).split(':').map(Number); return new Date(Math.round((Date.now() + (1440 - h * 60 - m) * 6e4) / 9e5) * 9e5).toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' }) }
  function grenzeVoll() { if (vollSeit) return; vollSeit = gTag(); sagVoll(); dispatchEvent(new Event('rr-grenze')) }
  /* Bei voller Grenze wartet die App nicht auf den Server. Firestore merkt sich die Änderung und reicht sie nach */
  const warte = (n, p) => { zahl.s += n; zahl.l++; p.catch(e => { if (e?.code === 'resource-exhausted') grenzeVoll() }); return Promise.race([p, vollP]) };
  const zaehlend = f => ({ ...f, setDoc: (...a) => warte(1, f.setDoc(...a)), updateDoc: (...a) => warte(1, f.updateDoc(...a)), deleteDoc: (...a) => warte(1, f.deleteDoc(...a)), writeBatch: s => { const b = f.writeBatch(s); let n = 0; return { set: (...a) => { n++; b.set(...a) }, update: (...a) => { n++; b.update(...a) }, delete: (...a) => { n++; b.delete(...a) }, commit: () => warte(n, b.commit()) } }, roh: f });
  async function melden() { if (zAus || vollSeit || !navigator.onLine || !(zahl.l + zahl.s)) return; const { l, s } = zahl; zahl.l = zahl.s = 0; if (nutz) { nutz.l += l; nutz.s += s } try { await fs.roh.setDoc(pfad('nutzung/' + gTag()), { l: fs.increment(l), s: fs.increment(s + 1) }, { merge: true }) } catch (e) { if (verboten(e)) zAus = true } }
  async function nutzungLaden(adm) { await melden(); setInterval(melden, 6e5); document.addEventListener('visibilitychange', () => { if (document.hidden) melden() }); if (!adm) return; try { const d = await fs.getDoc(pfad('nutzung/' + gTag())); nutz = { l: d.data()?.l || 0, s: d.data()?.s || 0 } } catch { } }

  /* ---------- Daten ---------- */
  /* Ohne Netz nicht speichern: sonst sähe es gespeichert aus, obwohl es noch niemand anderes hat */
  const netz = () => { if (!navigator.onLine) throw { code: 'unavailable' } };
  function horch(ziel, ok, no) {
    let ab = null, aus = false, mal = 0, erst = true;
    const los = () => { if (!aus) ab = fs.onSnapshot(ziel(), s => { if (!s.metadata.fromCache) mal = 0; if (erst) zahl.l += (s.docs?.length || 0) + 2; else if (!s.metadata.fromCache && !s.metadata.hasPendingWrites) zahl.l += s.docChanges?.().length || 1; erst = false; ok(s) }, e => { if (!verboten(e) || ++mal > 3) return no?.(e); setTimeout(los, 1500 * mal) }) };
    los(); return () => { aus = true; ab?.() };
  }
  const zugNeu = [], hatAdmin = l => !l.inaktiv && (l.admin === true || ['Hauptstammleitung', 'Stammwart'].includes(l.rolle));
  const stufeVon = t => { const T = teams[t], h = heute(); return T ? (T.wechsel || []).filter(w => w.ab <= h).at(-1)?.stufe || T.stufe || '' : '' };
  /* Inaktive behalten den Zugang, aber ohne Team und Rechte. Termine und Ideen sehen sie damit weiter, Pläne nicht */
  const zugDaten = (id, l, alt) => l.inaktiv ? zugDaten(id, { }, alt) : ({ person: id, stufe: stufeVon(l.team), admin: hatAdmin(l), sl: l.rolle === 'Stammleiter' && l.stufe || '', team: l.team || '', ...(alt?.seit && { seit: alt.seit }), ...(alt?.eingeladen && { eingeladen: alt.eingeladen }) });
  /* Person und Zugang gehören zusammen, die Adresse steht nur im Zugang */
  async function leiterSetzen(id, { mail, seit, eingeladen, ...d }) {
    netz(); const b = fs.writeBatch(store), alt = zug?.get(id), m = String(mail || '').trim().toLowerCase();
    b.set(pfad('leiter/' + id), d);
    if (alt && alt.mail !== m) b.delete(pfad('zugang/' + alt.mail));
    if (m) b.set(pfad('zugang/' + m), zugDaten(id, d, alt?.mail === m ? alt : null));
    /* Ein offener Link zieht mit: neue Aufgabe oder neues Team gelten auch dort. Mit fester Adresse braucht es ihn nicht mehr */
    const e = einl?.get(id); if (e) m ? b.delete(pfad('einladungen/' + e.code)) : b.set(pfad('einladungen/' + e.code), { ...zugDaten(id, d), n: vorn(d.name), bis: e.bis });
    await b.commit();
  }
  const vorn = n => String(n || '').trim().split(/\s+/)[0].slice(0, 40);
  const teamDaten = d => ({ ...d, stufen: [...new Set([d.stufe, ...(d.wechsel || []).map(w => w.stufe)].filter(Boolean))] });
  const db = {
    doc: p => {
      const [c, id] = p.split('/');
      return {
        set: async d => { netz(); if (c === 'leiter') return leiterSetzen(id, d); return fs.setDoc(pfad(p), c === 'teams' ? teamDaten(d) : d) },
        update: async d => { netz(); return fs.updateDoc(pfad(p), d) },
        delete: async () => { netz(); if (c !== 'leiter') return fs.deleteDoc(pfad(p)); const b = fs.writeBatch(store), z = zug?.get(id); b.delete(pfad(p)); if (z) b.delete(pfad('zugang/' + z.mail)); const e = einl?.get(id); if (e) b.delete(pfad('einladungen/' + e.code)); return b.commit() }
      };
    },
    collection: c => ({
      onSnapshot: (ok, no) => {
        const doc = d => ({ id: d.id, data: () => d.data() }), K = () => fs.collection(store, c);
        if (c === 'plaene') {
          /* Nur abfragen, was die Regeln erlauben: eigenes Team, dazu die Stufe des Stammleiters */
          const F = [ich.team && ['team', ich.team], ich.sl && ['stufe', ich.sl]].filter(Boolean), T = F.map(() => null);
          if (!F.length) { ok({ docs: [] }); return }
          /* Dazu, was andere Teams mit uns teilen. Klappt das nicht (alte Regeln), läuft alles andere trotzdem */
          let G = []; const los = () => { if (T.every(Boolean)) ok({ docs: [...new Map([...G, ...T.flat()].map(d => [d.id, doc(d)])).values()] }) };
          if (ich.team) horch(() => fs.query(K(), fs.where('mit', 'array-contains', ich.team)), s => { G = s.docs; los() }, () => { });
          F.forEach(([k, w], i) => horch(() => fs.query(K(), fs.where(k, '==', w)), s => { T[i] = s.docs; los() }, no));
        } else if (c === 'teams') horch(K, s => { teams = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); ok({ docs: s.docs.map(doc) }) }, no);
        else if (c === 'leiter') {
          let letzt = null; const los = () => letzt && ok({ docs: letzt.map(d => { const z = zug?.get(d.id); return { id: d.id, data: () => ({ ...d.data(), ...(z && { mail: z.mail, seit: z.seit, eingeladen: z.eingeladen }) }) } }) });
          zugNeu.push(los); horch(K, s => { letzt = s.docs; los() }, no);
        } else horch(K, s => ok({ docs: s.docs.map(doc) }), no);
      }
    })
  };
  /* Einlesen einer Sicherung: überschreibt gleiche Einträge, löscht nichts. Pläne nur vom eigenen Team */
  async function einlesen(j) {
    if (j?.rr206 !== 1) throw { text: 'Das ist keine Datei aus dieser App.' }; netz();
    liest = true; try { await uebernehmen(j) } finally { liest = false }
  }
  async function uebernehmen(j) {
    const teile = async l => { for (let i = 0; i < l.length; i += 20) { const b = fs.writeBatch(store); l.slice(i, i + 20).forEach(([p, d]) => b.set(pfad(p), d)); await b.commit() } }, von = (c, f = d => d) => Object.entries(j[c] || {}).map(([id, d]) => [c + '/' + id, f(d)]);
    await teile(von('teams', teamDaten)); teams = { ...teams, ...j.teams };
    const L = Object.entries(j.leiter || {}), wir = (j.leiter?.[ich.person] && ich.person) || (L.find(([, l]) => l.mail === mailVon(user)) || L.find(([, l]) => hatAdmin(l)) || [])[0];
    /* Wer leer angefangen hat, wird mit der eigenen Person aus der Datei zusammengelegt und behält den eingetippten Namen */
    const vor = ich.person && wir && wir !== ich.person ? ich.person : '', ich0 = vor ? (await fs.getDoc(pfad('leiter/' + vor))).data() : null;
    for (const [id, l] of L) await leiterSetzen(id, { ...l, ...(id === wir && { mail: mailVon(user), ...(ich0?.name && { name: ich0.name }), ...((ich.gruender || ich.admin) && { admin: true }) }) });
    if (vor) await fs.deleteDoc(pfad('leiter/' + vor));
    const team = j.leiter?.[wir]?.team || ich.team;
    await teile([...von('termine'), ...von('dienste'), ...von('ideen'), ...von('archiv')]);
    await teile(von('plaene').filter(([, d]) => d.team && d.team === team));
  }
  /* Öffentlicher Ranger-Kalender, nur lesen */
  async function kalender(von, bis) {
    const q = new URLSearchParams({ key: KAL.key, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500', timeZone: 'Europe/Berlin', timeMin: von + 'T00:00:00Z', timeMax: bis + 'T00:00:00Z' });
    const a = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(KAL.id)}/events?` + q), j = await a.json().catch(() => ({}));
    if (!a.ok) throw { code: a.status, text: j?.error?.message || '' }; return j.items || [];
  }
  document.addEventListener('DOMContentLoaded', () => { document.body.append(box); tor('Einen Moment …'); start() });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
  return {
    ich, db: async () => (await da, db), get mail() { return mailVon(user) }, kalenderAn: !!(KAL.key && KAL.id), kalender, einlesen,
    /* Wechselt ein Team die Stufe, müssen seine Zugänge nachziehen, damit der neue Stammleiter sie verwalten kann */
    stufenAuffrischen: async () => { if (!ich.admin || !navigator.onLine || !zug) return; for (const z of [...zug.values()]) { const s = stufeVon(z.team); if (z.stufe !== s) await fs.updateDoc(pfad('zugang/' + z.mail), { stufe: s }) } for (const e of [...(einl?.values() || [])]) { const s = stufeVon(e.team); if (e.stufe !== s) await fs.updateDoc(pfad('einladungen/' + e.code), { stufe: s }) } },
    /* Lehnt die Datenbank etwas ab, das die Verwaltung dürfen muss, stehen dort noch ältere Regeln */
    regelnAlt: () => regelnAlt,
    voll: () => !!vollSeit && vollSeit === gTag(), frei: freiAb, nutzungLaden, nutzung: () => nutz && !zAus ? { l: nutz.l + zahl.l, s: nutz.s + zahl.s } : null,
    /* Erst die neuen Ideen schreiben, dann die alten löschen: bricht es ab, fehlt nichts */
    ideenNeu: async (neu, alt) => { netz(); const l = [...Object.entries(neu).map(([i, d]) => ['ideen/' + i, d]), ...alt.filter(i => !(i in neu)).map(i => ['ideen/' + i, null])]; for (let i = 0; i < l.length; i += 20) { const b = fs.writeBatch(store); for (const [p, d] of l.slice(i, i + 20)) d ? b.set(pfad(p), d) : b.delete(pfad(p)); await b.commit() } },
    /* Dateien liegen im Drive des Stamms, in der Idee steht nur Name und Nummer. An diese Adresse geht die Anmeldung, darum nur Google */
    ablage: () => ABL.test(ablage) ? ablage : '', ablageOk: u => ABL.test(u), ablageSetzen: async u => { netz(); await fs.setDoc(pfad('einstellungen/drive'), { url: u }); ablage = u }, token: () => auth.currentUser.getIdToken(),
    dateiDazu: (id, d) => { netz(); return fs.updateDoc(pfad('ideen/' + id), { dat: fs.arrayUnion(d) }) }, dateiWeg: (id, d) => { netz(); return fs.updateDoc(pfad('ideen/' + id), { dat: fs.arrayRemove(d) }) },
    abmelden: async () => { try { await caches.delete('rr-datei-1') } catch { }  await au.signOut(auth); location.reload() },
    /* Offener Link einer Person oder null */
    link: id => { const e = einl?.get(id); return e ? { url: location.origin + location.pathname + '#e=' + e.code, bis: new Date(zeit(e.bis)), gilt: zeit(e.bis) > Date.now() } : null },
    linkNeu: async (id, l) => {
      netz(); if (!einl) throw { code: 'permission-denied' };
      const c = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(30)))).replace(/\+/g, '-').replace(/\//g, '_'), alt = einl.get(id), b = fs.writeBatch(store), bis = new Date(Date.now() + 14 * 864e5), d = { ...zugDaten(id, l), n: vorn(l.name), bis };
      if (alt) b.delete(pfad('einladungen/' + alt.code)); b.set(pfad('einladungen/' + c), d); await b.commit(); einl.set(id, { code: c, ...d });
    },
    eingeladen: id => { const z = zug?.get(id); return z ? fs.updateDoc(pfad('zugang/' + z.mail), { eingeladen: heute() }) : Promise.resolve() }
  };
})();
