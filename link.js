/* Compact finder links and QR codes that use as few squares as possible.
   A QR code packs uppercase letters, digits and " $%*+-./:" (alphanumeric mode, 5.5 bits
   a character) and digits alone (numeric mode, 3.3 bits) far tighter than other text
   (byte mode, 8 bits). So the details after the # are written to stay in those modes where
   they can, and an optimizer splits the link into the cheapest run of modes. Fewer bits, fewer squares,
   bigger squares on the printed tag. */
const TagLink = (() => {
  // Fields in link order: name, phone, email, WhatsApp, bag, thank-you note, fallback note
  const ORDER = ['n', 'p', 'e', 'w', 'b', 'r', 'm'];

  const titleCase = s => s.toLowerCase().replace(/(^|[\s\-'’.])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  const sentenceCase = s => { const l = s.toLowerCase(); return l.charAt(0).toUpperCase() + l.slice(1); };
  const pct = ch => [...new TextEncoder().encode(ch)].map(b => '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('');

  // Uppercase form: only QR-alphanumeric characters (space becomes +, anything else %XX)
  const encUpper = s => [...s.toUpperCase()].map(ch => /[A-Z0-9.\-\/:]/.test(ch) ? ch : ch === ' ' ? '+' : pct(ch)).join('');
  // Exact form: keeps case; anything a link can't carry plainly becomes %XX
  const encExact = s => [...s].map(ch => /[A-Za-z0-9.\-_~!'(),;:@\/?]/.test(ch) ? ch : ch === ' ' ? '+' : pct(ch)).join('');

  function encodeField(k, v) {
    if (!v) return '';
    if (k === 'p' || k === 'w') return v.replace(/\D/g, '');
    if (k === 'e') return encUpper(v.trim());                        // email: case doesn't matter
    if (k === 'n' || k === 'b') {                                      // shown in normal case if that's recoverable
      const restore = k === 'n' ? titleCase : sentenceCase;
      return restore(v.toUpperCase()) === v ? encUpper(v) : '$' + encExact(v);
    }
    return encExact(v);                                                // notes: kept exactly as typed
  }
  function encode(c) {
    const parts = ORDER.map(k => encodeField(k, (c[k] || '').trim()));
    while (parts.length && !parts[parts.length - 1]) parts.pop();
    return parts.join('*');
  }
  function decode(hash) {
    const parts = hash.split('*'), out = {};
    const dec = s => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch (e) { return s; } };
    ORDER.forEach((k, i) => {
      let v = parts[i] || '';
      if (!v) return;
      if (k === 'n' || k === 'b') {
        if (v[0] === '$') v = dec(v.slice(1));
        else v = (k === 'n' ? titleCase : sentenceCase)(dec(v));
      } else if (k === 'e') v = dec(v).toLowerCase();
      else v = dec(v);
      out[k] = v;
    });
    return out;
  }

  // The address itself stays lowercase. Uppercase ("HTTPS://HOST") would pack tighter, but
  // some phone cameras only treat a code as a link when it starts with a lowercase
  // "https://", and show anything else as plain text. Scheme and host are normalised to
  // lowercase; the path stays as typed (it is case-sensitive on most hosts).
  function compactUrl(url) {
    const m = /^(https?:\/\/)([^\/?#]+)(.*)$/i.exec(url);
    return m ? m[1].toLowerCase() + m[2].toLowerCase() + m[3] : url;
  }

  // Cheapest split of the text into QR segments (numeric / alphanumeric / byte).
  const isNum = c => c >= '0' && c <= '9';
  const isAlnum = c => /[0-9A-Z $%*+\-.\/:]/.test(c);
  function segments(text, version = 5) {
    const cc = version < 10 ? { N: 10, A: 9, B: 8 } : version < 27 ? { N: 12, A: 11, B: 16 } : { N: 14, A: 13, B: 16 };
    const chars = [...text], n = chars.length, modes = ['N', 'A', 'B'];
    // costs in sixths of a bit, so every mode is a whole number
    const charCost = (m, c) => m === 'N' ? 20 : m === 'A' ? 33 : 48 * new TextEncoder().encode(c).length;
    const ok = (m, c) => m === 'B' || (m === 'A' ? isAlnum(c) : isNum(c));
    const INF = 1e15;
    let cur = { N: INF, A: INF, B: INF }; const back = [];
    for (let i = 0; i < n; i++) {
      const c = chars[i], nxt = {}, from = {};
      const bestPrev = modes.reduce((b, m) => cur[m] < cur[b] ? m : b, 'B');
      for (const m of modes) {
        if (!ok(m, c)) { nxt[m] = INF; continue; }
        const stay = cur[m] + charCost(m, c);
        const start = (i === 0 ? 0 : cur[bestPrev]) + (4 + cc[m]) * 6 + charCost(m, c);
        if (i > 0 && stay <= start) { nxt[m] = stay; from[m] = m; } else { nxt[m] = start; from[m] = i === 0 ? null : bestPrev; }
      }
      back.push(from); cur = nxt;
    }
    let m = modes.reduce((b, k) => cur[k] < cur[b] ? k : b, 'B');
    const seq = [];
    for (let i = n - 1; i >= 0; i--) { seq.push(m); m = back[i][m] || m; }
    seq.reverse();
    const segs = [];
    seq.forEach((mm, i) => { if (segs.length && segs[segs.length - 1].mode === mm) segs[segs.length - 1].text += chars[i]; else segs.push({ mode: mm, text: chars[i] }); });
    return segs;
  }

  const MODE = { N: 'Numeric', A: 'Alphanumeric', B: 'Byte' };
  const ver = q => (q.getModuleCount() - 17) / 4;
  function build(segs, level) {
    const q = qrcode(0, level);
    for (const s of segs) q.addData(s.text, MODE[s.mode]);
    q.make();
    return q;
  }
  // Smallest symbol the data fits in, then the strongest error correction that keeps
  // that size (so a scuffed tag still scans).
  function matrix(text) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    let segs = segments(text);
    let q = build(segs, 'L');
    if (ver(q) >= 10) { segs = segments(text, ver(q)); q = build(segs, 'L'); }
    const smallest = q.getModuleCount();
    for (const level of ['H', 'Q', 'M', 'L']) {
      const t = build(segs, level);
      if (t.getModuleCount() === smallest) {
        const n = t.getModuleCount();
        return { level, version: ver(t), segs,
                 m: Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => t.isDark(r, c))) };
      }
    }
  }

  return { encode, decode, compactUrl, segments, matrix, titleCase, sentenceCase };
})();
if (typeof module !== 'undefined') module.exports = TagLink;
