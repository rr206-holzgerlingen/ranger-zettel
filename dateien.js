/* PDFs und Bilder im Drive des Stamms, über das Skript drive.gs. Wird erst geladen, wenn jemand Dateien nutzt */
const C = 'rr-datei-1', MAX = 10 * 1024 * 1024;
export const TEXT = { zugang: 'Google hat deine Anmeldung nicht erkannt. Öffne die App neu und versuche es noch einmal.', recht: 'Das darf nur, wer die Datei hochgeladen hat, oder die Verwaltung.', art: 'Es gehen nur PDFs und Bilder.', gross: 'Die Datei ist zu groß. Bis 10 MB geht es.', voll: 'Der Drive des Stamms ist voll. Gib der Verwaltung Bescheid.', doppelt: 'Diese Datei ist hier schon dabei.', viele: 'Mehr als 50 Erinnerungen gehen nicht. Lösch zuerst ein paar.', kalender: 'Der Google Kalender ist noch nicht eingerichtet. Das macht einmal die Verwaltung.', weg: 'Diese Datei gibt es im Drive nicht mehr.', netz: 'Keine Verbindung. Prüf dein Internet und versuch es noch einmal.', fehler: 'Das hat nicht geklappt. Bitte noch einmal versuchen.' };
export async function ruf(a, d = {}, url = RR.ablage(), bleib = false) {
  if (!navigator.onLine) throw { art: 'netz' };
  const ab = new AbortController(), t = setTimeout(() => ab.abort(), 12e4); let j;
  /* Text statt JSON als Art: sonst fragt der Browser vorher an, und das beantwortet Google nicht */
  try { const r = await fetch(url, { method: 'POST', body: JSON.stringify({ a, token: await RR.token(), ...d }), signal: ab.signal, keepalive: bleib }); j = await r.json() } catch { throw { art: 'netz' } } finally { clearTimeout(t) }
  if (!j?.ok) throw { art: j?.fehler in TEXT ? j.fehler : 'fehler' };
  return j;
}
const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(b) });
const merken = async (id, b) => { try { const c = await caches.open(C); await c.put('datei/' + id, new Response(b, { headers: { 'content-type': b.type } })); const k = await c.keys(); for (const q of k.slice(0, -40)) await c.delete(q) } catch { } };
/* Bilder werden auf 2000 Punkte verkleinert. Dabei fallen auch Ort und Kameradaten weg */
async function klein(f) {
  let b; try { b = await createImageBitmap(f, { imageOrientation: 'from-image' }) } catch { throw { art: 'art' } }
  const k = Math.min(1, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((ok, no) => c.toBlob(q => q ? ok(q) : no({ art: 'art' }), 'image/jpeg', .85));
}
/* da: sagt, ob es die fertige Datei bei der Idee schon gibt */
export async function hoch(f, titel, da, k, von) {
  const pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name); if (!pdf && !f.type.startsWith('image/')) throw { art: 'art' };
  const b = pdf ? new Blob([f], { type: 'application/pdf' }) : await klein(f); if (b.size > MAX) throw { art: 'gross' };
  let n = f.name.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); if (!n || !pdf && /^(img|image|bild|photo|foto|dsc|pxl|whatsapp|signal|screenshot)?[\s_\-\d.]*/i.exec(n)[0].length === n.length) n = 'Bild zu ' + titel.replace(/[\\/:*?"<>|]/g, ' ').slice(0, 60);
  n += pdf ? '.pdf' : '.jpg'; if (da(n, b.size)) throw { art: 'doppelt' };
  /* Im Drive steht zusätzlich, zu welcher Idee die Datei gehört und von wem sie kommt. Höchstens 120 Zeichen, so viel nimmt das Skript */
  const sb = (s, l) => String(s || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, l).trim(), a = n.replace(/\.[^.]*$/, ''), dn = [sb(a, 45), a.startsWith('Bild zu ') || a.toLowerCase() === sb(titel, 80).toLowerCase() ? '' : sb(titel, 35), sb(von, 30)].filter(Boolean).join(' - ') + (pdf ? '.pdf' : '.jpg');
  const r = await ruf('hoch', { n: dn, k: k || '', t: b.type, d: await b64(b) }); merken(r.id, b); return { i: r.id, n, t: b.type, g: b.size, ...(von && { v: von }) };
}
export async function hol(x) {
  try { const a = await (await caches.open(C)).match('datei/' + x.i); if (a) return await a.blob() } catch { }
  const r = await ruf('lies', { id: x.i }), s = atob(r.d), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  const b = new Blob([u], { type: ['application/pdf', 'image/jpeg', 'image/png'].includes(r.t) ? r.t : 'application/octet-stream' }); merken(x.i, b); return b;
}
/* l: [Datei, Thema] */
export async function ordne(l) { let n = 0; for (let i = 0; i < l.length; i += 25) n += (await ruf('ordne', { l: l.slice(i, i + 25).map(([d, k]) => [d.i, k || '']) })).n; return n }
export async function weg(x) { try { await ruf('weg', { id: x.i }) } catch (e) { if (e.art !== 'weg') throw e } try { (await caches.open(C)).delete('datei/' + x.i) } catch { } }
export async function zeige(el, b, name) {
  if (b.type !== 'application/pdf') { const i = new Image(), u = URL.createObjectURL(b); i.alt = name; i.onload = () => URL.revokeObjectURL(u); i.src = u; el.replaceChildren(i); return }
  const P = await import('./vendor/pdf.min.js'); P.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', document.baseURI).href;
  const l = P.getDocument({ data: new Uint8Array(await b.arrayBuffer()), isEvalSupported: false }), d = await l.promise; el.replaceChildren();
  try {
    for (let i = 1; i <= Math.min(d.numPages, 40) && el.isConnected && el.closest('dialog').open; i++) {
      const s = await d.getPage(i), w = Math.min(el.clientWidth, 900), v = s.getViewport({ scale: w / s.getViewport({ scale: 1 }).width * Math.min(devicePixelRatio || 1, 2) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${name}, Seite ${i}`);
      await s.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; el.append(c); s.cleanup();
    }
    if (d.numPages > 40) { const p = document.createElement('p'); p.textContent = `Hier siehst du die ersten 40 von ${d.numPages} Seiten. Lade die Datei herunter, um alle zu sehen.`; el.append(p) }
  } finally { l.destroy() }
}
