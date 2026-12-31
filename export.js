/* Excel und PDF, wird erst beim Exportieren geladen. PDF mit jsPDF und AutoTable (beide MIT-Lizenz, Ordner vendor) */
const te = new TextEncoder(), x = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 });
const crc = b => { let c = ~0; for (const v of b) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0 };
/* Zip ohne Komprimierung, reicht für eine Excel-Datei */
function zip(dateien) {
  const teile = [], kopf = []; let pos = 0;
  for (const [name, inhalt] of dateien) {
    const n = te.encode(name), d = te.encode(inhalt), h = [20, 0, 0, 0, 33], v = (sig, vorn, hinten) => { const b = new DataView(new ArrayBuffer(4 + vorn.length * 2 + 12 + hinten.reduce((q, [, l]) => q + l, 0))); let o = 4; b.setUint32(0, sig, true); for (const w of vorn) { b.setUint16(o, w, true); o += 2 } for (const w of [crc(d), d.length, d.length]) { b.setUint32(o, w, true); o += 4 } for (const [w, l] of hinten) { l === 2 ? b.setUint16(o, w, true) : b.setUint32(o, w, true); o += l } return new Uint8Array(b.buffer) };
    kopf.push(v(0x02014b50, [20, ...h], [[n.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]]), n);
    const l = v(0x04034b50, h, [[n.length, 2], [0, 2]]); teile.push(l, n, d); pos += l.length + n.length + d.length;
  }
  const g = kopf.reduce((q, b) => q + b.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, dateien.length, true); e.setUint16(10, dateien.length, true); e.setUint32(12, g, true); e.setUint32(16, pos, true);
  return new Blob([...teile, ...kopf, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const sp = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s };
const datNr = d => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5) + 25569;
/* spalten: [Name, Breite]. zeilen: { z: [Werte], grau }. Ein Wert { d: 'JJJJ-MM-TT' } wird ein echtes Datum */
export function excel(blatt, spalten, zeilen) {
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', N = 'http://schemas.openxmlformats.org/', M = N + 'spreadsheetml/2006/main', R = N + 'officeDocument/2006/relationships';
  const zelle = (w, c, r, g) => w?.d ? `<c r="${sp(c)}${r}" s="${g ? 4 : 3}"><v>${datNr(w.d)}</v></c>` : typeof w === 'number' ? `<c r="${sp(c)}${r}" s="${g ? 2 : 0}"><v>${w}</v></c>` : `<c r="${sp(c)}${r}" s="${g ? 2 : 0}" t="inlineStr"><is><t xml:space="preserve">${x(w).slice(0, 32000)}</t></is></c>`;
  const f = (id, a) => `<xf numFmtId="${id}" fontId="${a.f || 0}" fillId="${a.b || 0}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"${a.l ? ' horizontal="left"' : ''}/></xf>`;
  return zip([
    ['[Content_Types].xml', H + `<Types xmlns="${N}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', H + `<Relationships xmlns="${N}package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', H + `<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${x(blatt.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', H + `<Relationships xmlns="${N}package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', H + `<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="164" formatCode="ddd\\,\\ dd\\.mm\\.yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FF6B6B60"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00454B"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFECEBDF"/></patternFill></fill></fills><borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FFD5CFAE"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5">${f(0, {})}${f(0, { f: 1, b: 2 })}${f(0, { f: 2, b: 3 })}${f(164, { l: 1 })}${f(164, { f: 2, b: 3, l: 1 })}</cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', H + `<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${spalten.map(([, b], i) => `<col min="${i + 1}" max="${i + 1}" width="${b}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1">${spalten.map(([w], i) => `<c r="${sp(i)}1" s="1" t="inlineStr"><is><t>${x(w)}</t></is></c>`).join('')}</row>${zeilen.map((q, i) => `<row r="${i + 2}">${q.z.map((w, c) => zelle(w, c, i + 2, q.grau)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${sp(spalten.length - 1)}${zeilen.length + 1}"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`]
  ]);
}
const lade = u => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(u)) }; document.head.append(s) });
/* Die eingebaute PDF-Schrift kennt nur westeuropäische Zeichen */
const pt = s => String(s ?? '').replace(/→/g, '->').replace(/[^\n\u0020-\u007e\u00a0-\u00ff\u20ac\u201a\u201e\u2026\u2018-\u201d\u2022\u2013\u2014]/g, '');
/* o: { titel, unter, quer, tabelle: { spalten, breiten, zeilen }, bloecke: [{ titel, unter, teile: [{ h, text, liste }] }] } */
export async function pdf(o) {
  if (!window.jspdf) await lade('vendor/jspdf.umd.min.js');
  if (!window.jspdf.jsPDF.API.autoTable) await lade('vendor/jspdf.plugin.autotable.min.js');
  const d = new window.jspdf.jsPDF({ orientation: o.quer ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' }), B = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), L = 15, U = H - 17; let y = 20;
  const farbe = c => d.setTextColor(...c), PE = [0, 69, 75], TX = [30, 34, 32], GR = [98, 104, 96];
  const schrift = (g, f, c) => { d.setFont('helvetica', f); d.setFontSize(g); farbe(c) }, platz = h => { if (y + h > U) { d.addPage(); y = 18 } };
  const abs = (t, g, f, c, ein = 0) => { schrift(g, f, c); const zh = g * .46; for (const q of pt(t).split('\n')) for (const w of d.splitTextToSize(q, B - 2 * L - ein)) { platz(zh); schrift(g, f, c); d.text(w, L + ein, y); y += zh } };
  abs(o.titel, 20, 'bold', PE); if (o.unter) { y -= 1; abs(o.unter, 11, 'normal', GR) } y += o.tabelle ? 1 : 6;
  if (o.tabelle) {
    d.autoTable({ startY: y, head: [o.tabelle.spalten.map(pt)], body: o.tabelle.zeilen.map(q => q.voll ? [{ content: pt(q.z[0]) }, { content: pt(q.z[1]), colSpan: o.tabelle.spalten.length - 1 }].map(c => ({ ...c, styles: { fillColor: [236, 235, 223], textColor: GR } })) : q.z.map(pt)), margin: { left: L, right: L, top: 16, bottom: 17 }, theme: 'plain', rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 10, cellPadding: 1.35, textColor: TX, valign: 'top', lineColor: [213, 207, 174], lineWidth: { bottom: .2 } }, headStyles: { fillColor: PE, textColor: 255, fontStyle: 'bold' }, columnStyles: Object.fromEntries(o.tabelle.breiten.map((b, i) => [i, { cellWidth: b || 'auto', ...(i === 2 && { fontStyle: 'bold' }) }])) });
    y = d.lastAutoTable.finalY + 12;
  }
  for (const b of o.bloecke || []) {
    platz(34); d.setDrawColor(249, 177, 30); d.setLineWidth(.8); if (o.tabelle || b !== o.bloecke[0]) { d.line(L, y - 5, B - L, y - 5); y += 2 }
    abs(b.titel, 14, 'bold', PE); if (b.unter) abs(b.unter, 10, 'normal', GR); y += 1.5;
    for (const t of b.teile) {
      if (t.h) { platz(12); y += 1; abs(t.h, 10.5, 'bold', TX) }
      if (t.text) abs(t.text, 10.5, 'normal', TX);
      for (const q of t.liste || []) { platz(5); schrift(10.5, 'normal', TX); d.text('•', L + 1, y); abs(q, 10.5, 'normal', TX, 5) }
      y += 2;
    }
    y += 7;
  }
  const n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i); schrift(9, 'normal', GR); d.text('RR206 Holzgerlingen', L, H - 9); d.text(`Seite ${i} von ${n}`, B - L, H - 9, { align: 'right' }) }
  d.setProperties({ title: pt(o.titel) }); return d.output('blob');
}
