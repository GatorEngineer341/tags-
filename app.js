{
const $ = id => document.getElementById(id);
const form = $('f');
const KEY = 'luggage-tag-maker.v1';
// Shared settings (tag design, strap, site) and per-person settings (details, tag text, link).
const TEXT_IDS = ['base','top','bottom','qrSize','cTag','cInk','strapL','strapW','cStrap','cableHole','otherW'];
const CHECK_IDS = ['pocket'];
const RADIOS = ['textStyle','qrStyle','printer','nozzle','orient','strapType','strapSource'];
const PERSON_IDS = ['name','phone','wa','email','reward','fallback','bag','tagName','own','pageName','phoneLine','backText'];
const PERSON_CHECKS = ['phoneOn','backOn'];
const radio = n => form.querySelector(`input[name=${n}]:checked`).value;

// ---------- people ----------
let people = [], current = null;
const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function readPerson() { const p = { id: current, mode: radio('mode') }; PERSON_IDS.forEach(k => p[k] = $(k).value); PERSON_CHECKS.forEach(k => p[k] = $(k).checked); return p; }
function writePerson(p) {
  PERSON_IDS.forEach(k => $(k).value = p[k] == null ? '' : p[k]);
  PERSON_CHECKS.forEach(k => $(k).checked = !!p[k]);
  const r = form.querySelector(`input[name=mode][value="${p.mode || 'builtin'}"]`); if (r) r.checked = true;
}
function storeCurrent() { const i = people.findIndex(p => p.id === current); if (i >= 0) people[i] = readPerson(); }
const personLabel = p => (p.name || '').trim() || 'Unnamed person';
function renderPeople() {
  const sel = $('person'); sel.replaceChildren();
  for (const p of people) { const o = document.createElement('option'); o.value = p.id; o.textContent = personLabel(p); sel.append(o); }
  sel.value = current;
}

// ---------- remembered inputs ----------
let theme = TAG_THEME_DEFAULT;
function save() {
  storeCurrent();
  const s = { theme, people, current };
  TEXT_IDS.forEach(id => s[id] = $(id).value);
  CHECK_IDS.forEach(id => s[id] = $(id).checked);
  RADIOS.forEach(n => s[n] = radio(n));
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
}
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!s) return false;
  if (TAG_THEMES[s.theme]) theme = s.theme;
  TEXT_IDS.forEach(id => { if (s[id] != null) $(id).value = s[id]; });
  CHECK_IDS.forEach(id => { if (s[id] != null) $(id).checked = s[id]; });
  RADIOS.forEach(n => { const r = form.querySelector(`input[name=${n}][value="${s[n]}"]`); if (r) r.checked = true; });
  if ($('bottom').value.trim().toUpperCase() === 'TAP OR SCAN') $('bottom').value = 'SCAN OR TAP';   // the default changed
  if (Array.isArray(s.people) && s.people.length) {
    people = s.people; current = people.some(p => p.id === s.current) ? s.current : people[0].id;
    writePerson(people.find(p => p.id === current));
  } else {
    // saved before people existed: the details were stored at the top level
    PERSON_IDS.forEach(k => { if (s[k] != null) $(k).value = s[k]; });
    const r = form.querySelector(`input[name=mode][value="${s.mode}"]`); if (r) r.checked = true;
  }
  return true;
}
const hadSaved = load();
if (!people.length) { current = newId(); people = [readPerson()]; }
renderPeople();
if (hadSaved) $('sampleNote').hidden = true;

// ---------- colour theme ----------
// Swatches in the header. The strap preview follows the theme unless a strap colour was picked.
function renderThemes() {
  const box = $('themes'); box.querySelectorAll('button').forEach(b => b.remove());
  for (const [id, t] of Object.entries(TAG_THEMES)) {
    const b = document.createElement('button'); b.type = 'button';
    b.title = t.name; b.setAttribute('aria-label', t.name); b.setAttribute('aria-pressed', id === theme);
    b.style.setProperty('--c', t.sign);
    b.onclick = () => {
      if ($('cStrap').value.toLowerCase() === TAG_THEMES[theme].strap) $('cStrap').value = TAG_THEMES[id].strap;
      theme = id; applyTagTheme(id); renderThemes(); rebuild();
    };
    box.append(b);
  }
}
applyTagTheme(theme); renderThemes();

// If this app is served from a real site, the finder page lives next to it.
const topLevel = (() => { try { return window.top === window; } catch (e) { return false; } })();
if (!$('base').value) {
  if (topLevel && location.protocol === 'https:') $('base').value = new URL('.', location.href).href;
  else if (typeof TAG_SITE_URL === 'string' && TAG_SITE_URL) $('base').value = TAG_SITE_URL;   // e.g. inside the Claude preview
}

// ---------- link + QR ----------
const digits = s => (s || '').replace(/[^\d]/g, '');
function contact() {
  return { n: $('name').value.trim(), p: digits($('phone').value), e: $('email').value.trim(), w: digits($('wa').value),
           r: $('reward').value.trim(), m: $('fallback').value.trim(), b: $('bag').value.trim() };
}
// Strap fastenings: length range, what to buy and how to fit it.
const STRAPS = {
  loop: { min: 260, max: 360, def: 280, label: 'Loop length, all the way round',
    hint: 'Most secure: a closed loop with no fastener to fail. It only comes off if someone passes the whole tag back through it on purpose. It prints as a flat oval; the TPU is flexible and opens out into a big loop.',
    how: "Fit: push one end of the loop through the tag's slot, pass the far end through it and pull snug. Then put the loop round the handle and pass the whole tag through the loop." },
  bolt: { min: 150, max: 260, def: 200, label: 'Length',
    hint: 'Secure and adjustable: an M3 bolt with a nylon-insert lock nut clamps the ends together and needs a tool to undo.',
    how: "Fit: thread the strap through the tag's slot and round the handle, overlap the ends, then push an M3 × 10 mm bolt through the single hole and the adjustment hole that fits snugly. Add a washer each side and a nylon-insert (nyloc) nut, and tighten until the TPU just starts to squash." },
  clip: { min: 130, max: 260, def: 180, label: 'Length',
    hint: 'Quick to fit, but the least secure: a hard pull can fold the barbs back through the window. Fine for light bags; use Loop or Bolted for checked luggage.',
    how: "Fit: thread the arrow end through the tag's slot and round the handle, then squeeze it through the window in the strap's head." },
};
const hashOf = c => TagLink.encode(c);   // compact, QR-friendly form (see link.js)
// Page name for "Page on my site": the tag links to <site>/p/<name>, served from p/<name>.html.
const autoPageName = () => (($('name').value || '').trim().split(/\s+/)[0] || 'tag').toLowerCase().normalize('NFKD').replace(/[^a-z0-9-]+/g, '') || 'tag';
const pageName = () => ($('pageName').value || '').trim().toLowerCase().normalize('NFKD').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || autoPageName();
function siteBase() {
  let base = $('base').value.trim();
  const real = /^https?:\/\/\S+\.\S+/.test(base);
  if (!real) base = 'https://your-site.example/';
  if (!base.endsWith('/')) base += '/';
  return { base, real };
}
function makeLink() {
  if (radio('mode') === 'page') {
    const { base, real } = siteBase(), url = base + 'p/' + pageName();
    return { url, qrText: TagLink.compactUrl(url), real };
  }
  if (radio('mode') === 'own') {
    const u = $('own').value.trim();
    const url = u || 'https://example.com/found';
    return { url, qrText: TagLink.compactUrl(url), real: /^https?:\/\/\S+\.\S+/.test(u) };
  }
  let base = $('base').value.trim();
  const real = /^https?:\/\/\S+\.\S+/.test(base);
  if (!real) base = 'https://your-site.example/';
  if (!base.endsWith('/')) base += '/';
  // The app's own address forwards a link with details to the finder page, so "c/" stays out of the QR code.
  // The address stays lowercase everywhere: some phone cameras only treat a QR code as a
  // link when it starts with "https://" (compactUrl just normalises the case).
  const h = '#' + hashOf(contact());
  return { url: base + h, qrText: TagLink.compactUrl(base) + h, real };
}

// Back lettering: the lines typed, or by default "IF FOUND, / PLEASE CALL / number"
// (the name stays on the front only: the back is the fallback if the tag flips over)
const defaultBack = () => ['IF FOUND,', 'PLEASE CALL', ($('phone').value || '').trim()].filter(Boolean);
const backLines = () => { const t = ($('backText').value || '').split('\n').map(l => l.trim()).filter(Boolean); return t.length ? t : defaultBack(); };
const qrMatrix = url => TagLink.matrix(url);
// On-screen QR code for test scans: whole pixels per square, a full 4-square blank margin,
// drawn sharp on high-density screens.
function drawQR(m) {
  const cv = $('qr2d'), n = m.length, css = 176, dpr = Math.min(3, Math.ceil(window.devicePixelRatio || 1));
  const s = Math.max(1, Math.floor(css * dpr / (n + 8))), size = s * (n + 8);
  cv.width = cv.height = size; cv.style.width = cv.style.height = (size / dpr) + 'px';
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size); ctx.fillStyle = '#000';
  m.forEach((row, r) => row.forEach((d, c) => d && ctx.fillRect((c + 4) * s, (r + 4) * s, s, s)));
}

// ---------- fonts + 3D ----------
let fonts = null, three = null, last = null;
async function loadFont(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url);
  return opentype.parse(await r.arrayBuffer());
}
Promise.all([loadFont('fonts/LiberationSans-Bold.ttf'), loadFont('fonts/LiberationSans-Regular.ttf')])
  .then(([bold, reg]) => { fonts = { bold, reg }; initThree(); rebuild(); })
  .catch(() => { $('loading').textContent = 'Could not load the fonts. Open this app from a web address (not a file) and reload.'; });

function initThree() {
  const host = $('view3d');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  cam.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(-60, -120, 200); scene.add(sun);
  const controls = new THREE.OrbitControls(cam, renderer.domElement);
  controls.enableDamping = false;
  const group = new THREE.Group(); scene.add(group);
  const render = () => renderer.render(scene, cam);
  controls.addEventListener('change', render);
  const resize = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); if (!three.moved) fit(); render(); };
  const ro = new ResizeObserver(resize); ro.observe(host);
  $('loading').remove();
  controls.addEventListener('start', () => three.moved = true);
  renderer.domElement.addEventListener('dblclick', () => { three.moved = false; fit(); render(); });
  three = { renderer, scene, cam, controls, group, render, resize, moved: false, box: null };
}
// Frame the whole scene for the current width and height (seen from the front, tilted 40 degrees).
function fit() {
  const { cam, controls, box } = three; if (!box) return;
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  const tv = Math.tan(cam.fov * Math.PI / 360), th = tv * cam.aspect;
  const d = Math.max(sz.x / 2 / th, (sz.y * 0.8 + sz.z) / 2 / tv) * 1.12 + sz.y * 0.4;
  const a = 40 * Math.PI / 180;
  cam.position.set(c.x, c.y - d * Math.sin(a), c.z + d * Math.cos(a));
  controls.target.copy(c); controls.update();
}
function meshOf(tris, color, dx = 0, dy = 0) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris), 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, flatShading: true }));
  m.position.set(dx, dy, 0);
  return m;
}
function show3D(tag, strap, o) {
  const { group } = three;
  group.children.forEach(c => { c.geometry.dispose(); c.material.dispose(); });
  group.clear();
  const light = $('cTag').value, dark = $('cInk').value;
  const cx = -tag.W / 2, cy = -tag.Ht / 2 + (strap ? 14 : 0);
  for (const s of tag.shells) {
    // single nozzle + inset: everything under the inset floor is printed in the dark colour
    const c = o.printer === 'single' && tag.anyInset && s.z1 <= tag.floor + 1e-6 ? dark : light;
    group.add(meshOf(s.tris, c, cx, cy));
  }
  if (tag.raised.length) group.add(meshOf(tag.raised, dark, cx, cy));
  if (tag.inlay.length && o.printer === 'multi') group.add(meshOf(tag.inlay, dark, cx, cy));
  if (tag.backInlay && tag.backInlay.length && o.printer === 'multi') group.add(meshOf(tag.backInlay, dark, cx, cy));
  if (strap) group.add(meshOf(strap.tris, $('cStrap').value, -strap.L / 2, cy - strap.w / 2 - 14));
  if (tag.source === 'cable') {
    // preview only: a steel loop through the hole at the top and over the tag's top edge, with its screw barrel
    const R = 22, hx = cx + tag.holeAt[0], hy = cy + tag.holeAt[1], hz = tag.heights.T / 2;
    const steel = new THREE.MeshStandardMaterial({ color: 0xb4bcc4, metalness: 0.3, roughness: 0.4 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 1, 12, 96), steel);
    // turned about 50 degrees around the hole so it reads as a loop from the front
    const turn = 0.9;
    ring.rotation.y = turn; ring.position.set(hx, hy + R, hz); group.add(ring);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 11, 24), steel.clone());
    barrel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn)));
    barrel.position.set(hx, hy + 2 * R, hz); group.add(barrel);
  }
  three.box = new THREE.Box3().setFromObject(group);
  if (!three.moved) fit();
  three.resize();
}

// ---------- rebuild everything ----------
function options(qr) {
  return {
    qr: qr.m, qrSize: +$('qrSize').value, qrStyle: radio('qrStyle'), textStyle: radio('textStyle'),
    top: $('top').value, bottom: $('bottom').value, name: $('tagName').value, pocket: $('pocket').checked,
    backLines: $('backOn').checked ? backLines() : [], phoneLine: $('phoneOn').checked ? ($('phoneLine').value.trim() || $('phone').value.trim()) : '', printer: radio('printer'), nozzle: radio('nozzle'), orient: radio('orient'), strapSource: radio('strapSource'), strapOn: radio('strapSource') === 'tpu', cableHole: +$('cableHole').value, otherW: +$('otherW').value, strapW: +$('strapW').value, strapL: +$('strapL').value, strapT: 2, strapType: radio('strapType'),
    lightName: 'light', darkName: 'dark',
  };
}
function fact(html) { const s = document.createElement('span'); s.className = 'fact'; s.innerHTML = html; return s; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function rebuild() {
  const mode = radio('mode');
  $('phoneBox').hidden = !$('phoneOn').checked;
  $('backBox').hidden = !$('backOn').checked;
  $('backText').placeholder = defaultBack().join('\n');
  $('phoneLine').placeholder = $('phone').value.trim() || '+1 415 555 0123';
  $('siteBox').hidden = mode === 'own'; $('pageBox').hidden = mode !== 'page'; $('ownBox').hidden = mode !== 'own';
  $('modeHint').textContent = MODE_HINTS[mode];
  $('pageName').placeholder = autoPageName();
  const opt = $('person').querySelector(`option[value="${current}"]`);
  if (opt) opt.textContent = personLabel({ name: $('name').value });
  if (mode === 'page') updatePageTools();
  const strapSrc = radio('strapSource');
  $('strapBox').hidden = strapSrc !== 'tpu'; $('cableBox').hidden = strapSrc !== 'cable'; $('otherBox').hidden = strapSrc !== 'other';
  $('cableHoleV').textContent = (+$('cableHole').value).toFixed(1) + ' mm';
  $('otherWV').textContent = $('otherW').value + ' mm';
  // Face down puts the front on the build plate: only inset lettering and QR are possible.
  // Remember the face-up choices and give them back when switching back.
  const down = radio('orient') === 'down';
  for (const n of ['textStyle', 'qrStyle']) {
    const raisedIn = form.querySelector(`input[name=${n}][value=raised]`), insetIn = form.querySelector(`input[name=${n}][value=inset]`);
    if (down && !raisedIn.disabled) { form.dataset[n] = radio(n); insetIn.checked = true; }
    if (!down && raisedIn.disabled && form.dataset[n]) form.querySelector(`input[name=${n}][value=${form.dataset[n]}]`).checked = true;
    raisedIn.disabled = down;
  }
  $('orientHint').textContent = down
    ? 'The front prints on the build plate: dead flat, with sharp edges. Lettering and QR are inset; turn the tag over when it is done.'
    : 'Prints front up. Lettering and QR can be raised or inset.';
  const prof = TagGeo.NOZZLES[radio('nozzle')];
  const qs = $('qrSize'); qs.min = prof.nozzle < 0.3 ? 20 : 28;
  if (+qs.value < +qs.min) qs.value = qs.min;
  $('nozzleHint').textContent = prof.nozzle < 0.3
    ? 'Finer QR squares and smaller lettering print cleanly, at 0.1 mm layers. Slower to print.'
    : 'The usual nozzle. Lettering is kept bold enough for 0.45 mm lines, at 0.2 mm layers.';
  // Each fastening has its own sensible length range; keep the value inside it.
  const sType = radio('strapType'), SR = STRAPS[sType], sl = $('strapL');
  if (sl.dataset.type !== sType) {
    sl.min = SR.min; sl.max = SR.max;
    if (sl.dataset.type) sl.value = SR.def;                 // switching type: start from its default
    sl.dataset.type = sType;
  }
  $('strapLLabel').textContent = SR.label;
  $('strapTypeHint').textContent = SR.hint;
  $('strapHow').textContent = SR.how;
  $('strapLV').textContent = $('strapL').value + ' mm';
  $('strapWV').textContent = $('strapW').value + ' mm';

  const link = makeLink();
  $('link').textContent = link.url;
  $('openLink').href = link.url; $('openLink').hidden = !link.real;
  const qr = qrMatrix(link.qrText), n = qr.m.length, fitQ = TagGeo.qrFit(n, +qs.value, prof), mm = fitQ.module;
  $('qrSizeV').textContent = fitQ.size.toFixed(1) + ' mm';
  drawQR(qr.m);
  const qm = $('qrMsg');
  if (!link.real) { qm.className = 'msg warn'; qm.textContent = mode === 'own' ? 'Enter your link above.' : "Enter this app's web address above to make a working link."; }
  else {
    // Squares need 2 line widths, and at least 0.6 mm for a phone camera (checked by
    // decoding simulated prints of each code size with each nozzle).
    const minMod = Math.max(2 * prof.line, 0.6), half = prof.line / 2, need = Math.ceil(n * Math.ceil(minMod / half - 1e-9) * half);
    if (mm < minMod - 1e-6) { qm.className = 'msg warn'; qm.textContent = `${n}×${n} QR, ${mm.toFixed(2)} mm squares: too fine to scan reliably once printed. Set QR size to ${need} mm or more${need > +qs.max ? ' (or shorten the details)' : ''}.`; }
    else { qm.className = 'msg ok'; qm.textContent = `${n}×${n} QR, ${mm.toFixed(2)} mm squares (${fitQ.lines} line widths each): prints and scans cleanly.`; }
  }
  const ndefBytes = new TextEncoder().encode(link.url.replace(/^https?:\/\/(www\.)?/, '')).length + 7;
  $('nfcMsg').className = 'msg';
  $('nfcMsg').textContent = ndefBytes <= 137 ? 'Fits an NTAG213 or NTAG215 sticker.' : ndefBytes <= 496 ? 'Too long for NTAG213: use an NTAG215 sticker.' : 'Too long for an NFC sticker: shorten the details.';

  const c = contact();
  const frame = $('pageFrame'), src = 'c/index.html?theme=' + theme + '#' + hashOf(c);   // theme only for this preview, never in a tag's link
  if (frame.getAttribute('src') !== src) frame.setAttribute('src', src);

  save();
  if (!fonts || !three) return;
  const o = options(qr);
  const tag = TagGeo.buildTag(o, fonts);
  const strap = o.strapOn ? TagGeo.buildStrap(o) : null;
  last = { tag, strap, o, link };
  show3D(tag, strap, o);

  const f = $('facts'); f.replaceChildren(
    fact(`Tag <b>${tag.W.toFixed(1)} × ${tag.Ht.toFixed(1)} × ${(tag.heights.T + (tag.anyRaised ? tag.heights.raise : 0)).toFixed(1)} mm</b>`),
    fact(`Text <b>${tag.faceDown ? 'inset' : o.textStyle}</b>, QR <b>${tag.faceDown ? 'inset' : o.qrStyle}</b>`),
    fact(`Printed <b>${tag.faceDown ? 'face down' : 'face up'}</b>`),
    fact(`Nozzle <b>${tag.prof.nozzle} mm</b>, layers <b>${tag.prof.layer} mm</b>`),
    fact(`QR squares <b>${mm.toFixed(2)} mm</b>`),
    fact(`Tap symbol <b>${tag.iconSize.toFixed(1)} mm</b>`),
    ...(tag.source === 'cable' ? [fact(`Strap <b>steel cable loop</b>, ${tag.slotW.toFixed(1)} mm hole`)] : []),
    ...(tag.source === 'other' ? [fact(`Strap <b>bought, up to ${o.otherW} mm wide</b>, slot 5 × ${tag.slotLen} mm`)] : []),
    ...(strap ? [fact(strap.type === 'loop' ? `Strap <b>loop, ${strap.around} mm round</b> TPU` : `Strap <b>${strap.type === 'bolt' ? 'bolted' : 'clip'}, ${strap.L} × ${o.strapW} × ${strap.t} mm</b> TPU`)] : []));
  // Fit check for a loop: the slot must take the folded loop, and once the loop is hitched to
  // the tag, what is left must pass the tag while going round the handle.
  let fit = null;
  if (strap && strap.type === 'loop') {
    const T = tag.heights.T + (tag.anyRaised ? tag.heights.raise : 0);
    fit = TagGeo.loopFit(strap.around, Math.min(tag.W, tag.Ht), T);   // the tag passes through the loop end-first
    fit.slotOk = tag.slotW >= strap.fold + 0.5;
  }
  const short = fit && fit.handle < 90;
  $('strapMsg').hidden = !fit;
  $('strapMsg').className = short ? 'msg warn' : 'msg ok';
  $('strapMsg').textContent = !fit ? '' :
    `Fit check: the tag's slot is ${tag.slotW} mm wide for the loop's ${strap.fold} mm folded end. ` +
    `Once hitched to the tag, the loop passes this ${tag.Ht.toFixed(0)} mm tag round a handle up to about ${Math.max(0, Math.floor(fit.handle / 5) * 5)} mm around` +
    (short ? ` — too tight for most suitcase handles (80–110 mm around). Make the loop at least ${Math.ceil((strap.around + 100 - fit.handle) / 5) * 5} mm.` : ` (suitcase handles are typically 80–110 mm around).`);

  const steps = [...tag.steps];
  steps.splice(1, 0, 'PETG or ASA survive hot cars and tarmac better than PLA.');
  const thin = tag.textLines.filter(l => l.tooThin);
  $('textMsg').hidden = !thin.length;
  $('textMsg').textContent = thin.length ? `Shrunk to fit, so its strokes are thinner than a ${tag.prof.nozzle} mm nozzle prints cleanly: ${thin.map(l => '"' + l.text + '"').join(', ')}. Shorten it${tag.prof.nozzle > 0.3 ? ' or switch to a 0.2 mm nozzle' : ''}.` : '';
  if (strap) steps.push(`Strap: print separately in TPU (95A), 100% infill, about 25 mm/s, lying flat so every line runs along the strap, its strongest direction${tag.prof.nozzle < 0.3 ? '. Use a 0.4 mm nozzle for it if you can: TPU jams easily in a 0.2 mm nozzle' : ''}.${strap.L > 220 ? ` At ${strap.L} mm long it needs a 256 mm bed, or lay it diagonally on a 220 mm one.` : ''} ${STRAPS[strap.type].how}`);
  if (tag.source === 'cable') steps.push("Cable loop: unscrew it, push the screw end through the tag's round hole and round the bag handle, then screw it shut. A drop of removable thread-locker (or a turn of plumber's tape) on the thread stops it working loose in transit.");
  if (tag.source === 'other') steps.push(`Strap: thread your strap (up to ${o.otherW} mm wide, 4 mm thick) through the tag's slot and fasten it round the handle.`);
  steps.push('Program the sticker with the link (before sealing it in, if you can), then test: scan the QR and tap the tag with a phone.');
  $('steps').replaceChildren(...steps.map(s => { const li = document.createElement('li'); li.textContent = s; return li; }));
  renderFiles(o);
}

// ---------- files ----------
const slug = () => ($('name').value || 'tag').toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'tag';
function fileSet() {
  const { tag, strap, o } = last, base = 'luggage-tag-' + slug() + '-' + o.nozzle + 'mm-nozzle' + (o.orient === 'down' ? '-face-down' : ''), files = [];
  if (o.printer === 'single') files.push([base + '.stl', 'Tag .stl', () => TagGeo.stl([tag.exportSingle()], 'tag')]);
  else {
    files.push([base + '-body.stl', 'Body .stl', () => TagGeo.stl([tag.exportBody()], 'body')]);
    files.push([base + '-colour.stl', 'Colour part .stl', () => TagGeo.stl([tag.exportColour()], 'colour')]);
  }
  if (strap) files.push([base + '-strap-tpu.stl', 'TPU strap .stl', () => TagGeo.stl([strap.tris], 'strap')]);
  return files;
}
function renderFiles(o) {
  const box = $('files'); box.replaceChildren();
  for (const [name, label, make] of fileSet()) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.onclick = () => saveFile(name, make()); box.append(b);
  }
  const page = document.createElement('button'); page.type = 'button'; page.textContent = 'Finder page .html';
  page.onclick = async () => saveFile('finder-page.html', await finderPage()); box.append(page);
  const all = document.createElement('button'); all.type = 'button'; all.className = 'main'; all.textContent = 'Everything .zip';
  all.onclick = zipAll; box.append(all);
}
async function finderPage() {
  const html = await (await fetch('c/index.html')).text();
  const data = JSON.stringify(contact()).replace(/</g, '\\u003c');
  const t = TAG_THEMES[theme];
  // a downloaded page stands alone: it carries its details and theme colours inline
  return html.replace('<script src="../theme.js"></script>', '')
    .replace('<!--CONTACT-->', `<style>:root{--sign:${t.sign};--signink:${t.ink}}</style><script>window.TAG_CONTACT = ${data};<\/script>`);
}
function readme() {
  const { o, link } = last;
  return [
    'LUGGAGE TAG', '===========', '', 'Link (QR code and NFC sticker): ' + link.url, '',
    'Print steps:', ...[...$('steps').children].map((li, i) => `${i + 1}. ${li.textContent}`), '',
    'NFC sticker: 25 mm round NTAG215 (or NTAG213) stickers, not thicker NFC coins: https://www.amazon.com/s?k=NTAG215+NFC+stickers+25mm+round',
    'Program it with the free NFC Tools app: Write > Add a record > URL > paste the link > Write, then hold the phone to the sticker.',
    "Optional: lock it afterwards (NFC Tools > Other > Lock tag) so strangers can't overwrite it. Locking is permanent.",
    '', 'Finder page: finder-page.html works on any web host. If you use it, make that its address the link.',
  ].join('\n');
}
async function zipAll() {
  const z = {};
  for (const [name, , make] of fileSet()) z[name] = make();
  z['finder-page.html'] = fflate.strToU8(await finderPage());
  if (radio('mode') === 'page') z['p/' + pageName() + '.html'] = fflate.strToU8(await finderPage());   // ready to upload to the site's p folder
  z['README.txt'] = fflate.strToU8(readme());
  saveFile('luggage-tag-' + slug() + '.zip', fflate.zipSync(z, { level: 6 }));
}

// Downloads: the Claude artifact viewer offers files through its capability; anywhere else a normal download link.
let dl = null;
try { if (typeof window.claude?.use === 'function') window.claude.use('downloads').then(d => dl = d, () => {}); } catch (e) {}
async function saveFile(name, data) {
  const blob = new Blob([data]);
  if (dl) {
    try { await dl.save({ filename: name, data: blob }); toast('Saved ' + name); }
    catch (e) { if (e && e.code !== 'declined') toast('Could not save ' + name + (e.code === 'host_unavailable' ? ': open this in a browser.' : '.')); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
let tt; function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 2600); }

// ---------- copy + NFC ----------
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(makeLink().url); toast('Link copied'); }
  catch (e) { toast('Copy blocked here: select the link text instead.'); }
};
if ('NDEFReader' in window) { $('nfcWrite').hidden = false; $('nfcLock').hidden = false; $('nfcHint').textContent = 'Tap Write, then hold the sticker to the back of the phone.'; }
$('nfcWrite').onclick = async () => {
  const l = makeLink(); if (!l.real) return toast('Set up the link first.');
  try { toast('Hold the sticker to the phone…'); await new NDEFReader().write({ records: [{ recordType: 'url', data: l.url }] }); toast('Sticker written. Test it with a tap.'); }
  catch (e) { toast('Could not write: ' + (e.message || e.name)); }
};
$('nfcLock').onclick = () => confirmBox('Lock the sticker? Nobody, including you, can change it afterwards.', async () => {
  try { toast('Hold the sticker to the phone…'); await new NDEFReader().makeReadOnly(); toast('Sticker locked.'); }
  catch (e) { toast('Could not lock: ' + (e.message || e.name)); }
});
function confirmBox(text, yes, label = 'Lock it') {
  const d = document.createElement('div'); d.className = 'dialog';
  d.innerHTML = `<div><p>${esc(text)}</p><div class="btns"><button type="button" class="main">${esc(label)}</button><button type="button">Cancel</button></div></div>`;
  const [ok, no] = d.querySelectorAll('button');
  ok.onclick = () => { d.remove(); yes(); }; no.onclick = () => d.remove();
  document.body.append(d); no.focus();
}

// ---------- page on my site ----------
const MODE_HINTS = {
  builtin: "The details travel inside the link, so nothing is stored on your site. To change them later, reprint the tag or rewrite its sticker.",
  page: "The tag links to this person's own page on your site. Change their details any time by uploading a new page file: the printed tag keeps working. The page is public to anyone with its address. The link is short, so the QR code is bolder.",
  own: "Any page you control. Download the finder page below to host your own copy.",
};
// GitHub Pages site https://OWNER.github.io/REPO/ -> its repo, so we can link to the upload screen
function repoOf(base) {
  const m = /^https:\/\/([a-z0-9-]+)\.github\.io\/([^\/]+)\/?$/i.exec(base);
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}
let pageCheck = 0;
async function updatePageTools() {
  const { base, real } = siteBase(), name = pageName(), repo = repoOf(base), st = $('pageStatus');
  $('pageFile').textContent = `Download ${name}.html`;
  $('pageUpload').hidden = !repo;
  if (repo) $('pageUpload').href = `${repo}/upload/main/p`;
  $('pageHow').textContent = repo
    ? `To publish: download ${name}.html, then Upload it on GitHub, drag the file in and click Commit changes. It's live in about a minute. To update this person later, change their details here and upload the new file the same way: it replaces the old one.`
    : `To publish: download ${name}.html and put it in a folder named p on your site, so it's served at ${base}p/${name}.`;
  const clash = people.find(p => p.id !== current && p.mode === 'page' && (p.pageName || '').trim().toLowerCase() === name);
  if (clash) { st.className = 'msg warn'; st.textContent = `${personLabel(clash)} already uses the page name "${name}". Pick another.`; return; }
  if (!real) { st.className = 'msg warn'; st.textContent = "Enter this app's web address above."; return; }
  // On the live site the app can see whether the page is uploaded and matches these details.
  if (!topLevel || !base.startsWith(location.origin + '/')) { st.className = 'msg'; st.textContent = `Page: ${base}p/${name}. Upload the page file, then use Open link to check it before printing.`; return; }
  const token = ++pageCheck;
  st.className = 'msg'; st.textContent = 'Checking your site…';
  try {
    const r = await fetch(`${base}p/${name}.html`, { cache: 'no-store' });
    if (token !== pageCheck) return;
    if (!r.ok) { st.className = 'msg warn'; st.textContent = `Not on your site yet: download ${name}.html and upload it.`; return; }
    const m = /window\.TAG_CONTACT = (\{.*?\});/s.exec(await r.text());
    let same = false; try { same = m && JSON.stringify(JSON.parse(m[1])) === JSON.stringify(contact()); } catch (e) {}
    if (token !== pageCheck) return;
    st.className = same ? 'msg ok' : 'msg warn';
    st.textContent = same ? 'Live on your site, with these details.' : `Live, but with older details: download ${name}.html again and upload it to update the page.`;
  } catch (e) { if (token === pageCheck) { st.className = 'msg'; st.textContent = 'Could not check your site right now.'; } }
}
$('pageFile').onclick = async () => saveFile(pageName() + '.html', await finderPage());

// ---------- people: switch, add, delete ----------
$('person').addEventListener('change', () => {
  storeCurrent(); current = $('person').value;
  writePerson(people.find(p => p.id === current)); $('sampleNote').hidden = true; rebuild();
});
$('newPerson').onclick = () => {
  storeCurrent();
  const p = { id: newId(), mode: radio('mode') }; PERSON_IDS.forEach(k => p[k] = ''); PERSON_CHECKS.forEach(k => p[k] = false);
  people.push(p); current = p.id; writePerson(p); renderPeople();
  $('sampleNote').hidden = true; rebuild(); $('name').focus();
};
$('delPerson').onclick = () => {
  const p = people.find(x => x.id === current);
  confirmBox(`Delete ${personLabel(readPerson())} from this list? Tags already printed keep working${p && p.mode === 'page' ? ', and their page stays on your site until you delete its file from the p folder' : ''}.`, () => {
    people = people.filter(x => x.id !== current);
    if (!people.length) { const q = { id: newId(), mode: 'builtin' }; PERSON_IDS.forEach(k => q[k] = ''); people.push(q); }
    current = people[0].id; writePerson(people[0]); renderPeople(); rebuild();
  }, 'Delete');
};

// ---------- tabs + events ----------
function tab(which) {
  $('t3d').setAttribute('aria-selected', which === '3d'); $('tPage').setAttribute('aria-selected', which === 'page');
  $('view3d').hidden = which !== '3d'; $('viewPage').hidden = which !== 'page';
  if (which === '3d' && three) three.resize();
}
$('t3d').onclick = () => tab('3d'); $('tPage').onclick = () => tab('page');
let timer; form.addEventListener('input', () => { $('sampleNote').hidden = true; clearTimeout(timer); timer = setTimeout(rebuild, 120); });
form.addEventListener('submit', e => e.preventDefault());
rebuild();
}
