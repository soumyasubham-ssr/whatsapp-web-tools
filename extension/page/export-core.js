/* WhatsApp Web Tools — shared export layer (MAIN world). TASK-018; used by F17–F19.
 *
 * Everything runs in the page and saves a file locally; nothing is sent anywhere.
 *
 *   const x = window.__wab.exp
 *   x.toCsv(rows, columns)              Blob, UTF-8 with BOM, RFC 4180, formula guard
 *   x.toXlsx(sheets)                    Blob (.xlsx); sheets = [{ name, columns, rows }]
 *   x.toVcf(contacts)                   Blob; contacts = [{ name, phone }] (phone "+<digits>")
 *   x.saveFile(blob, fileName)          downloads it (temporary <a download>)
 *   x.stamp(date?)                      "YYYY-MM-DD_HH-mm" for file names
 *   x.dateTime(msOrDate)                "YYYY-MM-DD HH:mm" for cells ('' if no time)
 *   x.pace(signal, ms = 0)              yields to the event loop; throws "Cancelled" if aborted
 *   x.checkCancel(signal)               throws "Cancelled" if aborted
 *   x.loadHistory(chat, o)              paced "load earlier messages" (F19, F30); see the function
 *
 * columns = [{ key, title, width?, type? }]  type 'text' (default) or 'number'.
 * rows    = [{ [key]: value }]
 *
 * .xlsx is written here (an uncompressed zip of SpreadsheetML parts, inline
 * strings) instead of bundling a spreadsheet library: owner's choice, TASK-018.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.exp) return;

  // ---------- small helpers ----------
  const pad = (n) => String(n).padStart(2, '0');
  function stamp(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
  }
  function dateTime(v) {
    if (!v) return '';
    const d = v instanceof Date ? v : new Date(v);
    if (isNaN(d)) return '';
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function cancelled() {
    const e = new Error('Cancelled');
    e.name = 'AbortError';
    return e;
  }
  function checkCancel(signal) {
    if (signal && signal.aborted) throw cancelled();
  }
  function pace(signal, ms = 0) {
    checkCancel(signal);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => (signal && signal.aborted ? reject(cancelled()) : resolve()), ms);
      if (signal) signal.addEventListener('abort', () => (clearTimeout(t), reject(cancelled())), { once: true });
    });
  }
  const str = (v) => (v == null ? '' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v));

  // ---------- older history (F19 chat export, F30 stats full scan) ----------
  /**
   * Loads a chat's older messages with WhatsApp's own "load earlier messages", one batch at a
   * time, `gap` ms apart, until the oldest loaded message is before `fromMs` (0 = everything),
   * WhatsApp has nothing older (`msgLoadState.noEarlierMsgs`) or 3 batches add nothing.
   *   o.loadEarlier  WAWebChatLoadMessages.loadEarlierMsgs
   *   o.before()     optional async hook run before each batch (e.g. wait while paused / offline)
   *   o.onBatch(arr) optional, called with the loaded messages (oldest first) before each batch
   * Resolves { complete, stuck?, batches }. Sends no receipts or presence (checked live, F19).
   */
  async function loadHistory(chat, o) {
    const coll = chat.msgs;
    const gap = Number(o.gap) || 0;
    const timeout = Number(o.timeout) || 30000;
    let stuck = 0;
    let last = 0;
    let batches = 0;
    for (;;) {
      const arr = coll.getModelsArray();
      const oldest = arr.length ? (Number(arr[0].t) || 0) * 1000 : NaN;
      if (o.onBatch) o.onBatch(arr, oldest);
      const st = coll.msgLoadState;
      if (st && st.noEarlierMsgs) return { complete: true, batches };
      if (o.fromMs && Number.isFinite(oldest) && oldest < o.fromMs) return { complete: false, batches };
      const wait = last + gap - Date.now();
      await pace(o.signal, wait > 0 ? wait : 0);
      if (o.before) await o.before();
      const before = coll.length;
      let timer;
      try {
        await Promise.race([
          Promise.resolve(o.loadEarlier({ chat, msgCollection: coll })),
          new Promise((resolve) => (timer = setTimeout(resolve, timeout))),
        ]);
      } catch (err) {
        console.warn('[wab] loading earlier messages failed', err);
      } finally {
        clearTimeout(timer);
      }
      last = Date.now();
      batches++;
      checkCancel(o.signal);
      if (coll.length === before) {
        if (++stuck >= 3) return { complete: false, stuck: true, batches }; // WhatsApp gives nothing more
      } else stuck = 0;
    }
  }

  // ---------- CSV ----------
  // Spreadsheet apps run cells that start with = + - @ (also tab / CR) as formulas → prefix '.
  // Exception: a value that is only "+" and digits (a phone number we built) is written as
  // ="+91…": Excel, LibreOffice and Google Sheets show it as text with the "+" and no
  // scientific notation, and it can't carry anything else. (A plain '+91… would show the '.)
  const PHONE = /^\+\d{4,20}$/;
  const guard = (s) => (PHONE.test(s) ? '="' + s + '"' : /^[=+\-@\t\r]/.test(s) ? "'" + s : s);
  function csvCell(v) {
    const s = guard(str(v));
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCsv(rows, columns) {
    const lines = [columns.map((c) => csvCell(c.title)).join(',')];
    for (const r of rows) lines.push(columns.map((c) => csvCell(r[c.key])).join(','));
    return new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }

  // ---------- vCard 3.0 ----------
  const vEsc = (s) => str(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/([,;])/g, '\\$1');
  function fold(line) {
    // RFC 6350/2425: lines over 75 octets are folded; fold by characters (safe for UTF-8 readers)
    if (line.length <= 75) return line;
    const parts = [];
    for (let i = 0; i < line.length; i += 74) parts.push((i ? ' ' : '') + line.slice(i, i + 74));
    return parts.join('\r\n');
  }
  function toVcf(contacts) {
    const out = [];
    for (const c of contacts) {
      if (!c || !c.phone) continue;
      const name = str(c.name).trim() || c.phone;
      out.push('BEGIN:VCARD', 'VERSION:3.0', fold('FN:' + vEsc(name)), fold('N:' + vEsc(name) + ';;;;'),
        'TEL;TYPE=CELL:' + str(c.phone).replace(/[^\d+]/g, ''), 'END:VCARD');
    }
    return new Blob([out.join('\r\n') + '\r\n'], { type: 'text/vcard;charset=utf-8' });
  }

  // ---------- XLSX (SpreadsheetML in an uncompressed zip) ----------
  const XML_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g; // not allowed in XML 1.0
  const xEsc = (s) =>
    str(s).replace(XML_BAD, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function colName(i) {
    let s = '';
    for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }
  function sheetXml(columns, rows) {
    const cols = columns
      .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || Math.max(10, Math.min(50, str(c.title).length + 4))}" customWidth="1"/>`)
      .join('');
    const cell = (ref, v, type, style) => {
      if (type === 'number' && typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
      const s = str(v);
      if (!s) return '';
      // inline strings are never evaluated as formulas; xml:space keeps leading/trailing spaces
      return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xEsc(s.slice(0, 32767))}</t></is></c>`;
    };
    const out = [];
    out.push(`<row r="1">${columns.map((c, i) => cell(colName(i) + '1', c.title, 'text', ' s="1"')).join('')}</row>`);
    rows.forEach((r, ri) => {
      const n = ri + 2;
      out.push(`<row r="${n}">${columns.map((c, i) => cell(colName(i) + n, r[c.key], c.type, '')).join('')}</row>`);
    });
    const last = colName(Math.max(0, columns.length - 1)) + (rows.length + 1);
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      `<cols>${cols}</cols><sheetData>${out.join('')}</sheetData>` +
      `<autoFilter ref="A1:${last}"/></worksheet>`
    );
  }
  function sheetName(n, used) {
    let s = str(n).replace(/[\\/?*[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet';
    let k = 2;
    const base = s;
    while (used.has(s.toLowerCase())) s = (base.slice(0, 28) + ' ' + k++).slice(0, 31);
    used.add(s.toLowerCase());
    return s;
  }
  function toXlsx(sheets) {
    const used = new Set();
    const list = (Array.isArray(sheets) ? sheets : [sheets]).map((s, i) => ({ ...s, name: sheetName(s.name || 'Sheet' + (i + 1), used) }));
    const files = [];
    const add = (name, text) => files.push({ name, data: new TextEncoder().encode(text) });
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    add(
      '[Content_Types].xml',
      head +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
        '</Types>'
    );
    add(
      '_rels/.rels',
      head +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>'
    );
    add(
      'xl/workbook.xml',
      head +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        list.map((s, i) => `<sheet name="${xEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>'
    );
    add(
      'xl/_rels/workbook.xml.rels',
      head +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
        `<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>'
    );
    add(
      'xl/styles.xml',
      head +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
        '</styleSheet>'
    );
    list.forEach((s, i) => add(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.columns || [], s.rows || [])));
    return new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // zip, method 0 (stored), UTF-8 names, CRC-32
  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function zipStore(files) {
    const enc = new TextEncoder();
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const crc = crc32(f.data);
      const size = f.data.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 0x0800, true); // UTF-8 names
      lh.setUint16(8, 0, true); // stored
      lh.setUint16(10, dosTime, true);
      lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, size, true);
      lh.setUint32(22, size, true);
      lh.setUint16(26, name.length, true);
      lh.setUint16(28, 0, true);
      locals.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true);
      ch.setUint16(12, dosTime, true);
      ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, size, true);
      ch.setUint32(24, size, true);
      ch.setUint16(28, name.length, true);
      ch.setUint32(42, offset, true);
      centrals.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + size;
    }
    const cdSize = centrals.reduce((n, a) => n + a.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, offset, true);
    return new Blob([...locals, ...centrals, new Uint8Array(end.buffer)]);
  }

  // ---------- save ----------
  function saveFile(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    a.style.display = 'none';
    // keep WhatsApp's own link handlers away from our temporary link
    a.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---------- phone numbers / countries (shared by F17–F19) ----------
  // Calling code → country. Longest prefix wins. NANP (+1) is shown as one entry.
  const CC = {
    1: 'USA / Canada (+1)', 7: 'Russia / Kazakhstan', 20: 'Egypt', 27: 'South Africa', 30: 'Greece', 31: 'Netherlands', 32: 'Belgium',
    33: 'France', 34: 'Spain', 36: 'Hungary', 39: 'Italy', 40: 'Romania', 41: 'Switzerland', 43: 'Austria', 44: 'United Kingdom',
    45: 'Denmark', 46: 'Sweden', 47: 'Norway', 48: 'Poland', 49: 'Germany', 51: 'Peru', 52: 'Mexico', 53: 'Cuba', 54: 'Argentina',
    55: 'Brazil', 56: 'Chile', 57: 'Colombia', 58: 'Venezuela', 60: 'Malaysia', 61: 'Australia', 62: 'Indonesia', 63: 'Philippines',
    64: 'New Zealand', 65: 'Singapore', 66: 'Thailand', 81: 'Japan', 82: 'South Korea', 84: 'Vietnam', 86: 'China', 90: 'Turkey',
    91: 'India', 92: 'Pakistan', 93: 'Afghanistan', 94: 'Sri Lanka', 95: 'Myanmar', 98: 'Iran', 211: 'South Sudan', 212: 'Morocco',
    213: 'Algeria', 216: 'Tunisia', 218: 'Libya', 220: 'Gambia', 221: 'Senegal', 225: "Côte d'Ivoire", 233: 'Ghana', 234: 'Nigeria',
    237: 'Cameroon', 243: 'DR Congo', 244: 'Angola', 249: 'Sudan', 250: 'Rwanda', 251: 'Ethiopia', 252: 'Somalia', 254: 'Kenya',
    255: 'Tanzania', 256: 'Uganda', 260: 'Zambia', 263: 'Zimbabwe', 351: 'Portugal', 352: 'Luxembourg', 353: 'Ireland', 354: 'Iceland',
    355: 'Albania', 356: 'Malta', 357: 'Cyprus', 358: 'Finland', 359: 'Bulgaria', 370: 'Lithuania', 371: 'Latvia', 372: 'Estonia',
    373: 'Moldova', 374: 'Armenia', 375: 'Belarus', 380: 'Ukraine', 381: 'Serbia', 385: 'Croatia', 386: 'Slovenia', 387: 'Bosnia and Herzegovina',
    420: 'Czechia', 421: 'Slovakia', 852: 'Hong Kong', 853: 'Macau', 855: 'Cambodia', 856: 'Laos', 880: 'Bangladesh', 886: 'Taiwan',
    960: 'Maldives', 961: 'Lebanon', 962: 'Jordan', 963: 'Syria', 964: 'Iraq', 965: 'Kuwait', 966: 'Saudi Arabia', 967: 'Yemen', 968: 'Oman',
    970: 'Palestine', 971: 'United Arab Emirates', 972: 'Israel', 973: 'Bahrain', 974: 'Qatar', 975: 'Bhutan', 976: 'Mongolia', 977: 'Nepal',
    992: 'Tajikistan', 993: 'Turkmenistan', 994: 'Azerbaijan', 995: 'Georgia', 996: 'Kyrgyzstan', 998: 'Uzbekistan',
  };
  /** Calling code (string) of "+<digits>" or digits, or '' if unknown. */
  function callingCode(phone) {
    const d = str(phone).replace(/\D/g, '');
    for (const len of [3, 2, 1]) if (d.length > len && CC[d.slice(0, len)]) return d.slice(0, len);
    return '';
  }
  function countryLabel(code) {
    const n = CC[code];
    if (!n) return '+' + code;
    return n.includes('(+') ? n : `${n} (+${code})`;
  }

  wab.exp = { toCsv, toXlsx, toVcf, saveFile, stamp, dateTime, pace, checkCancel, loadHistory, callingCode, countryLabel, _crc32: crc32 };
})();
