/* Tag + strap geometry. Every solid is built from stacked "prisms" (a flat
   2D region extruded between two heights). Each prism is a closed, watertight
   shell; slicers merge the shells of one STL into one object.
   Units: millimetres. Uses ClipperLib (2D booleans) and cdt2d (exact constrained triangulation). */
const TagGeo = (() => {
  const C = ClipperLib, S = 1000;                 // Clipper works in integer microns
  const NZ = C.PolyFillType.pftNonZero;
  const P = pts => pts.map(([x, y]) => ({ X: Math.round(x * S), Y: Math.round(y * S) }));

  const circle = (cx, cy, r, n = 72) =>
    Array.from({ length: n }, (_, i) => [cx + r * Math.cos(2 * Math.PI * i / n), cy + r * Math.sin(2 * Math.PI * i / n)]);
  function roundRect(x, y, w, h, r, n = 10) {
    const pts = [], cs = [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]];
    for (const [cx, cy, a0] of cs)
      for (let i = 0; i <= n; i++) { const a = (a0 + 90 * i / n) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return pts;
  }
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

  function clip(type, subj, clp = []) {
    const c = new C.Clipper(), out = new C.Paths();
    c.AddPaths(subj, C.PolyType.ptSubject, true);
    if (clp.length) c.AddPaths(clp, C.PolyType.ptClip, true);
    c.Execute(type, out, NZ, NZ);
    return out;
  }
  const union = paths => clip(C.ClipType.ctUnion, paths);
  // Drop points that are almost in line with their neighbours (within 2 microns). Curved
  // letters are full of them and they make slivers; cleaning the shapes once, before any
  // layer is built from them, keeps every layer's vertices identical.
  const clean = paths => union(C.Clipper.CleanPolygons(paths, 2).filter(p => p.length > 2));
  const minus = (a, b) => b.length ? clip(C.ClipType.ctDifference, a, b) : union(a);
  // Region = subject minus holes, as [{outer, holes}] in mm
  function region(subj, holes = []) {
    const c = new C.Clipper(), tree = new C.PolyTree();
    c.AddPaths(subj, C.PolyType.ptSubject, true);
    if (holes.length) c.AddPaths(holes, C.PolyType.ptClip, true);
    c.Execute(holes.length ? C.ClipType.ctDifference : C.ClipType.ctUnion, tree, NZ, NZ);
    const mm = ring => ring.map(p => [p.X / S, p.Y / S]);
    return C.JS.PolyTreeToExPolygons(tree)
      .map(e => ({ outer: mm(e.outer), holes: e.holes.map(mm).filter(h => h.length > 2) }))
      .filter(e => e.outer.length > 2);
  }

  const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length]; a += x1 * y2 - x2 * y1; } return a / 2; };

  // Flat cap of a region at height z (facing up or down); triangles (9 floats each) go into out.
  // Constrained Delaunay triangulation with exact arithmetic (cdt2d): every outline point
  // is a triangle corner and no edge ever passes through a point, so the cap always meets
  // the side walls edge to edge and the mesh stays watertight.
  function caps(reg, z, up, out) {
    for (const e of reg) {
      const pts = [], idx = new Map(), edges = [];
      const id = ([x, y]) => { const k = x + ',' + y; let i = idx.get(k); if (i === undefined) { i = pts.length; idx.set(k, i); pts.push([x, y]); } return i; };
      for (const r of [e.outer, ...e.holes])
        for (let i = 0; i < r.length; i++) {
          const a = id(r[i]), b = id(r[(i + 1) % r.length]);
          if (a !== b) edges.push([a, b]);
        }
      // cdt2d winds every triangle the same way. Read that winding once from the largest
      // triangle and apply it to all, so zero-area slivers (which close seams along straight
      // runs of points) are oriented correctly too: their own area can't tell.
      const tris = cdt2d(pts, edges, { exterior: false, delaunay: false });
      let best = 0;
      for (const [a, b, c] of tris) {
        const [ax, ay] = pts[a], [bx, by] = pts[b], [cx, cy] = pts[c];
        const cr = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(cr) > Math.abs(best)) best = cr;
      }
      const flip = (best > 0) !== up;
      for (const [a, b, c] of tris) {
        const [ax, ay] = pts[a], [bx, by] = pts[b], [cx, cy] = pts[c];
        if (!flip) out.push(ax, ay, z, bx, by, z, cx, cy, z);
        else out.push(ax, ay, z, cx, cy, z, bx, by, z);
      }
    }
    return out;
  }
  // Side walls of a region between z0 and z1
  function walls(reg, z0, z1, out) {
    for (const e of reg) {
      const outer = area(e.outer) > 0 ? e.outer : e.outer.slice().reverse();
      const holes = e.holes.map(h => area(h) < 0 ? h : h.slice().reverse());
      for (const r of [outer, ...holes])
        for (let i = 0; i < r.length; i++) {
          const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
          out.push(ax, ay, z0, bx, by, z0, bx, by, z1, ax, ay, z0, bx, by, z1, ax, ay, z1);
        }
    }
    return out;
  }
  function prism(reg, z0, z1, out) { caps(reg, z0, false, out); caps(reg, z1, true, out); return walls(reg, z0, z1, out); }

  // One fused, watertight solid from stacked layers [{z0, z1, paths}] (each layer
  // starting where the previous ends). Between two layers only the part that
  // differs gets a floor or ceiling, so the layers share walls instead of touching.
  function solid(layers) {
    const out = [], R = layers.map(l => region(l.paths));
    layers.forEach((l, j) => walls(R[j], l.z0, l.z1, out));
    caps(R[0], layers[0].z0, false, out);
    caps(R[R.length - 1], layers[layers.length - 1].z1, true, out);
    for (let j = 1; j < layers.length; j++) {
      const z = layers[j].z0, below = layers[j - 1].paths, above = layers[j].paths;
      caps(region(below, above), z, true, out);    // material ends here: floor facing up
      caps(region(above, below), z, false, out);   // material starts here: ceiling facing down
    }
    return out;
  }

  // ---- text: opentype glyph outlines -> polygons --------------------------
  // Thinnest stroke as a share of cap height (bar of the H), measured from Liberation Sans.
  const THIN = { bold: 0.17, reg: 0.11 };
  function textRings(font, str, cx, cy, capH, maxW, info) {
    str = (str || '').trim();
    if (!str) return [];
    const minCap = info ? info.minCap : 0;
    if (!(info && info.exact)) capH = Math.max(capH, minCap);   // start no smaller than the nozzle can draw
    const upm = font.unitsPerEm, capU = (font.tables.os2 && font.tables.os2.sCapHeight) || upm * 0.7;
    let size = capH * upm / capU;
    let bb = font.getPath(str, 0, 0, size).getBoundingBox();
    // Long text shrinks to fit its column (it must never run off the tag), and is
    // flagged when its strokes get thinner than the nozzle can draw cleanly.
    if (bb.x2 - bb.x1 > maxW) size *= maxW / (bb.x2 - bb.x1);
    const path = font.getPath(str, 0, 0, size); bb = path.getBoundingBox();
    const capReal = capU * size / upm;
    if (info) info.lines.push({ text: str, cap: capReal, stroke: capReal * info.thin, tooThin: capReal < minCap - 0.01 });
    const ox = cx - (bb.x1 + bb.x2) / 2, oy = cy - capReal / 2;
    const rings = []; let ring = null, px = 0, py = 0;
    const add = (x, y) => { ring.push([ox + x, oy - y]); px = x; py = y; };
    for (const c of path.commands) {
      if (c.type === 'M') { if (ring && ring.length > 2) rings.push(ring); ring = []; add(c.x, c.y); }
      else if (c.type === 'L') add(c.x, c.y);
      else if (c.type === 'Q') { const x0 = px, y0 = py; for (let i = 1; i <= 6; i++) { const t = i / 6, u = 1 - t; add(u * u * x0 + 2 * u * t * c.x1 + t * t * c.x, u * u * y0 + 2 * u * t * c.y1 + t * t * c.y); } }
      else if (c.type === 'C') { const x0 = px, y0 = py; for (let i = 1; i <= 8; i++) { const t = i / 8, u = 1 - t; add(u*u*u*x0 + 3*u*u*t*c.x1 + 3*u*t*t*c.x2 + t*t*t*c.x, u*u*u*y0 + 3*u*u*t*c.y1 + 3*u*t*t*c.y2 + t*t*t*c.y); } }
      else if (c.type === 'Z') { if (ring && ring.length > 2) rings.push(ring); ring = null; }
    }
    if (ring && ring.length > 2) rings.push(ring);
    return clean(union(rings.map(P)));
  }

  // Width of a line of text whose capitals are capH tall
  function textWidth(font, str, capH) {
    const upm = font.unitsPerEm, capU = (font.tables.os2 && font.tables.os2.sCapHeight) || upm * 0.7;
    const bb = font.getPath(str, 0, 0, capH * upm / capU).getBoundingBox();
    return bb.x2 - bb.x1;
  }

  // Contactless "tap" symbol: dot + three arcs
  function nfcIcon(cx, cy, s = 12) {
    const x0 = cx - s * 0.35, paths = [P(circle(x0, cy, s * 0.08, 32))];
    for (let i = 1; i <= 3; i++) {
      const r = s * 0.2 * i, w = s * 0.05, pts = [];
      for (let k = 0; k <= 16; k++) { const a = (-45 + 90 * k / 16) * Math.PI / 180; pts.push([x0 + (r + w) * Math.cos(a), cy + (r + w) * Math.sin(a)]); }
      for (let k = 16; k >= 0; k--) { const a = (-45 + 90 * k / 16) * Math.PI / 180; pts.push([x0 + (r - w) * Math.cos(a), cy + (r - w) * Math.sin(a)]); }
      paths.push(P(pts));
    }
    return clean(union(paths));
  }

  function qrPaths(matrix, x0, y0, size) {
    const n = matrix.length, m = size / n, paths = [], h = 0.15;
    const q = v => Math.round(v * S), dk = (r, c) => r >= 0 && c >= 0 && r < n && c < n && matrix[r][c];
    const sq = (xa, ya, xb, yb) => paths.push([{ X: q(xa), Y: q(ya) }, { X: q(xb), Y: q(ya) }, { X: q(xb), Y: q(yb) }, { X: q(xa), Y: q(yb) }]);
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const x = x0 + c * m, y = y0 + (n - 1 - r) * m;          // row 0 is the top
        if (dk(r, c)) sq(x, y, x + m, y + m);
        // Squares touching only at a corner would pinch the outline to a point:
        // bridge that corner with a tiny 0.3 mm square (invisible once printed).
        const cx = x + m, cy = y;                                // corner shared by (r,c),(r,c+1),(r+1,c),(r+1,c+1)
        const a = dk(r, c), b = dk(r, c + 1), d = dk(r + 1, c), e = dk(r + 1, c + 1);
        if ((a && e && !b && !d) || (b && d && !a && !e)) sq(cx - h, cy - h, cx + h, cy + h);
      }
    return union(paths);
  }

  // ---- the tag -------------------------------------------------------------
  const H = { layer: 0.2, T: 4.0, raise: 0.6, inset: 1.0, pocketBot: 1.6, pocketTop: 2.4, nfcD: 26 };
  // Everything that depends on the nozzle. All heights stay whole multiples of the layer height.
  const NOZZLES = {
    '0.4': { nozzle: 0.4, line: 0.45, layer: 0.2, first: 0.2, raise: 0.6, minStroke: 0.6, nameFont: 'bold', walls: 3, top: 5,
             slicer: '0.2 mm layers, 0.45 mm line width, 3 walls, 5 top layers' },
    '0.2': { nozzle: 0.2, line: 0.22, layer: 0.1, first: 0.2, raise: 0.4, minStroke: 0.3, nameFont: 'reg', walls: 4, top: 8,
             slicer: '0.1 mm layers (0.2 mm first layer), 0.22 mm line width, 4 walls, 8 top layers, outer walls at about 40 mm/s' },
  };
  // QR squares snapped to half-line steps of the nozzle's line width, so the slicer fills
  // each square with even lines (modern "Arachne" walls handle half steps cleanly).
  function qrFit(n, target, prof) {
    const lines = Math.max(1, Math.round(2 * target / n / prof.line) / 2);
    return { lines, module: lines * prof.line, size: +(n * lines * prof.line).toFixed(3) };
  }

  function buildTag(o, fonts) {
    const prof = NOZZLES[o.nozzle] || NOZZLES['0.4'];
    const qf = qrFit(o.qr.length, o.qrSize, prof);
    // Face down: the front is printed on the build plate, so nothing can stand proud of
    // it. Lettering and QR are inset: shallow holes in the light front layers that show the
    // dark layers behind (single nozzle), or a thin flush inlay (multi-colour, 2 swap layers).
    const faceDown = o.orient === 'down';
    o = { ...o, qrSize: qf.size, ...(faceDown ? { qrStyle: 'inset', textStyle: 'inset' } : {}) };
    const inset = faceDown ? (o.printer === 'multi' ? 2 * prof.first : 0.6) : H.inset;
    const Hn = { ...H, layer: prof.layer, raise: prof.raise, inset };
    const txt = f => ({ minCap: prof.minStroke / THIN[f], thin: THIN[f], lines: [] });
    const tTop = txt('bold'), tBot = txt('bold'), tName = txt(prof.nameFont), tPhone = txt('bold');
    // A loop strap goes through the slot folded double: two 2 mm layers plus the bend is
    // about 6 mm, so its slot is 7 mm wide. Either way 5 mm of plastic stays beside the slot.
    // Steel cable loop (default): a round hole its screw end passes through.
    // Other bought strap: a 5 mm slot 2 mm longer than the strap is wide.
    const loopStrap = o.strapOn && (o.strapType || 'loop') === 'loop';
    const source = o.strapSource || (o.strapOn ? 'tpu' : 'cable');
    let slotW = loopStrap ? 7 : 5, slotLen = Math.max(22, (o.strapOn ? o.strapW : 14) + 8);
    if (source === 'cable') { slotW = o.cableHole || 6; slotLen = slotW; }
    if (source === 'other') { slotW = 5; slotLen = Math.max(10, (o.otherW || 16) + 2); }
    // ---- Portrait layout: everything stacked down the middle, so the tag reads upright as it
    // hangs from the strap opening at the top. From the top: opening, IF FOUND, QR code, tap
    // symbol, SCAN OR TAP, name, phone number. Sizes are fixed (not stretched with the tag)
    // and never below what the nozzle can draw; long lines shrink to fit the width.
    const quiet = Math.max(5, 4 * qf.module + 0.5);                        // the QR's blank margin: 4 squares
    const qGap = 4 * qf.module + 0.7;                                       // text kept this far from the code
    const phone = (o.phoneLine || '').trim();
    const W = Math.max(56, o.qrSize + 2 * quiet + 6, slotLen + 16), cx = W / 2, maxW = W - 8;
    const minBold = prof.minStroke / THIN.bold, minName = prof.minStroke / THIN[prof.nameFont];
    const fit = (font, str, cap) => { if (!str) return 0; const w = textWidth(font, str, cap); return w > maxW ? cap * maxW / w : cap; };
    const iconSize = 12 * o.qrSize / 32, iconHalf = 0.46 * iconSize;      // the tap symbol grows with the QR code
    const topText = (o.top || '').trim(), wordsText = (o.bottom || '').trim(), nameText = (o.name || '').trim();
    const capTop = Math.max(6, minBold), capWords = Math.max(4.5, minBold), capName = Math.max(4.8, minName), capPhone = Math.max(4.2, minBold);
    const topMargin = 4, openH = slotW, openCy = topMargin + openH / 2;    // plastic above the opening, then the opening
    let y = topMargin + openH + 3.5;                                          // y runs down from the top edge here
    let topYd = 0, wordsYd = 0, phoneYd = 0, c;
    if (topText) { c = fit(fonts.bold, topText, capTop); topYd = y + c / 2; y += c + qGap; } else y += 1;
    const qrTopD = y; y += o.qrSize + qGap;
    const iconYd = y + iconHalf; y += 2 * iconHalf + 3.2;
    if (wordsText) { c = fit(fonts.bold, wordsText, capWords); wordsYd = y + c / 2; y += c + 2.6; }
    // The name wraps onto two lines (split at the space that makes them most even) when one
    // line would have to shrink below 4 mm, or below what the nozzle can draw. A single long
    // word can't be split, so it shrinks instead.
    const nameFont = fonts[prof.nameFont], wrapBelow = Math.max(4, minName);
    let nameLines = nameText ? [nameText] : [];
    if (nameText && fit(nameFont, nameText, capName) < wrapBelow) {
      const wordsN = nameText.split(/\s+/);
      let best = null;
      for (let i = 1; i < wordsN.length; i++) {
        const l1 = wordsN.slice(0, i).join(' '), l2 = wordsN.slice(i).join(' ');
        const worst = Math.max(textWidth(nameFont, l1, capName), textWidth(nameFont, l2, capName));
        if (!best || worst < best.worst) best = { worst, lines: [l1, l2] };
      }
      if (best) nameLines = best.lines;
    }
    // two lines share one size (set by the longer line), so they look like a pair
    const nameCapUsed = nameLines.length > 1 ? Math.min(...nameLines.map(l => fit(nameFont, l, capName))) : capName;
    if (nameLines.length > 1) tName.exact = true;
    const nameYds = [];
    nameLines.forEach((l, i) => { c = fit(nameFont, l, nameCapUsed); nameYds.push(y + c / 2); y += c + (i < nameLines.length - 1 ? 2 : 3); });
    if (phone) { c = fit(fonts.bold, phone, capPhone); phoneYd = y + c / 2; y += c + 3; }
    const Ht = Math.max(y + 0.2, iconYd + H.nfcD / 2 + 1.5);                // the NFC pocket must fit too
    const Y = d => Ht - d;                                                  // to model coordinates (y up)
    const holeX = cx, holeY = Y(openCy), iconY = Y(iconYd);

    const outline = [P(roundRect(0, 0, W, Ht, 6))];
    // strap opening: round hole for a cable, or a horizontal slot for a strap
    const sl = [], r = slotW / 2, x0 = cx - slotLen / 2 + r, x1 = cx + slotLen / 2 - r;
    for (let k = 0; k <= 16; k++) { const a = Math.PI / 2 + Math.PI * k / 16; sl.push([x0 + r * Math.cos(a), holeY + r * Math.sin(a)]); }
    for (let k = 0; k <= 16; k++) { const a = -Math.PI / 2 + Math.PI * k / 16; sl.push([x1 + r * Math.cos(a), holeY + r * Math.sin(a)]); }
    const slot = [P(sl)];
    const pocket = [P(circle(cx, iconY, H.nfcD / 2))];

    const qr = qrPaths(o.qr, cx - o.qrSize / 2, Y(qrTopD) - o.qrSize, o.qrSize);
    const words = union([
      ...(topText ? textRings(fonts.bold, topText, cx, Y(topYd), capTop, maxW, tTop) : []),
      ...nfcIcon(cx, iconY, iconSize),
      ...(wordsText ? textRings(fonts.bold, wordsText, cx, Y(wordsYd), capWords, maxW, tBot) : []),
      ...nameLines.flatMap((l, i) => textRings(nameFont, l, cx, Y(nameYds[i]), nameCapUsed, maxW, tName)),
      ...(phone ? textRings(fonts.bold, phone, cx, Y(phoneYd), capPhone, maxW, tPhone) : []),
    ]);

    // ---- Optional lettering on the back: cut 0.6 mm into the back face, mirrored so it reads
    // the right way round from behind, centred in the space below the opening.
    const backLines = (o.backLines || []).map(l => (l || '').trim()).filter(Boolean).slice(0, 6);
    const backDepth = 0.6, tBack = txt('bold');
    let backD = [];
    if (backLines.length) {
      const caps = backLines.map(l => fit(fonts.bold, l, Math.max(5, minBold))), gapB = 3;
      const blockH = caps.reduce((a2, b2) => a2 + b2, 0) + gapB * (caps.length - 1);
      let yb = (topMargin + openH + Ht) / 2 - blockH / 2;
      const rings = [];
      backLines.forEach((l, i) => { rings.push(...textRings(fonts.bold, l, cx, Y(yb + caps[i] / 2), Math.max(5, minBold), maxW, tBack)); yb += caps[i] + gapB; });
      const Wi0 = Math.round(W * S);
      backD = union(union(rings).map(pth => pth.map(pt => ({ X: Wi0 - pt.X, Y: pt.Y }))));
    }
    const insetD = [], raisedD = [];
    (o.qrStyle === 'inset' ? insetD : raisedD).push(...qr);
    (o.textStyle === 'inset' ? insetD : raisedD).push(...words);
    const anyInset = insetD.length > 0, anyRaised = raisedD.length > 0;
    const floor = anyInset ? Hn.T - Hn.inset : Hn.T;

    // Layers of the body, bottom to top
    const base = minus(outline, slot), L = [];
    const z0 = backD.length ? backDepth : 0;
    if (backD.length) L.push({ z0: 0, z1: backDepth, paths: minus(base, backD) });   // back lettering, cut into the back face
    if (o.pocket) L.push({ z0, z1: Hn.pocketBot, paths: base }, { z0: Hn.pocketBot, z1: Hn.pocketTop, paths: minus(base, pocket) }, { z0: Hn.pocketTop, z1: floor, paths: base });
    else L.push({ z0, z1: floor, paths: base });
    if (anyInset) L.push({ z0: floor, z1: Hn.T, paths: minus(base, insetD) });
    const raisedL = anyRaised ? { z0: Hn.T, z1: Hn.T + Hn.raise, paths: union(raisedD) } : null;

    // Preview: one closed shell per layer (so each can take its own colour)
    const shells = L.map(l => ({ z0: l.z0, z1: l.z1, tris: prism(region(l.paths), l.z0, l.z1, []) }));
    const raised = raisedL ? prism(region(raisedL.paths), raisedL.z0, raisedL.z1, []) : [];
    const inlay = anyInset ? prism(region(insetD), floor, Hn.T, []) : [];
    const backInlay = backD.length ? prism(region(backD), 0, backDepth, []) : [];   // multi-colour: back lettering filled
    // Export: fused solids
    // Face down: the same tag turned over (a 180 degree turn about the long edge), so the
    // export lies front-down yet reads the right way round once the print is flipped.
    const Wi = Math.round(W * S);
    const mirror = paths => paths.map(pth => pth.map(pt => ({ X: Wi - pt.X, Y: pt.Y })));
    const flip = layers => layers.map(l => ({ z0: +(Hn.T - l.z1).toFixed(3), z1: +(Hn.T - l.z0).toFixed(3), paths: mirror(l.paths) })).reverse();
    const exportSingle = () => faceDown ? solid(flip(L)) : solid(raisedL ? [...L, raisedL] : L);   // single nozzle: everything in one solid
    const exportBody = () => faceDown ? solid(flip(L)) : solid(L);                                  // multi-colour: body ...
    const exportColour = () => faceDown                                                             // ... plus the colour part
      ? [...prism(region(mirror(union(insetD))), 0, Hn.inset, []), ...(backD.length ? prism(region(mirror(backD)), Hn.T - backDepth, Hn.T, []) : [])]
      : [...raised, ...inlay, ...backInlay];

    const lh = Hn.layer, z = v => (Math.round(v * 100) / 100).toFixed(1);
    const light = o.lightName, dark = o.darkName;
    const steps = [`Slicer: ${prof.nozzle} mm nozzle, ${prof.slicer}. ${faceDown
      ? 'The file is already turned front-down: print it as it loads, no supports.'
      : 'Face up, no supports.'}`];
    if (faceDown) {
      steps.push('Use a textured build plate for a matte, glare-free QR code (a smooth plate gives a glossy one). Keep elephant-foot compensation on, about 0.15 mm, ' + (o.printer === 'single' ? 'so the first layer does not squeeze into the QR holes.' : 'so the two colours keep sharp edges.'));
      if (o.printer === 'single') {
        steps.push(`Start with ${light} filament.`);
        steps.push(`Colour change at layer Z = ${z(Hn.inset + lh)} mm to ${dark} filament. It bridges over the holes in the front, so the lettering and QR show ${dark}.`);
      } else {
        steps.push(`Load the body and colour files together as one object with two parts: body in ${light}, colour part in ${dark}. Only the first ${1 + Math.round((Hn.inset - prof.first) / lh)} layers use both colours.`);
      }
      // the pocket sits mid-thickness, so turning the tag over leaves its height unchanged
      if (o.pocket) steps.push(`Pause at layer Z = ${z(Hn.T - Hn.pocketBot + lh)} mm: press the NFC sticker into the round pocket, then resume.`);
      steps.push('When it is done, lift it off and turn it over: the side that was on the plate is the front.');
    } else if (o.printer === 'single') {
      steps.push(`Start with ${anyInset ? dark : light} filament.`);
      if (o.pocket) steps.push(`Pause at layer Z = ${z(Hn.pocketTop + lh)} mm: press the NFC sticker into the round pocket, then resume.`);
      if (anyInset) steps.push(`Colour change at layer Z = ${z(floor + lh)} mm to ${light} filament. The inset lettering and QR show the ${dark} layers underneath, so no painting is needed.`);
      if (anyRaised) steps.push(`Colour change at layer Z = ${z(Hn.T + lh)} mm to ${dark} filament for the raised parts.`);
    } else {
      steps.push(`Load the body and colour files together as one object with two parts.`);
      steps.push(`Body in ${light} filament, colour part in ${dark}.`);
      if (o.pocket) steps.push(`Pause at layer Z = ${z(Hn.pocketTop + lh)} mm: press the NFC sticker into the round pocket, then resume.`);
    }

    const textLines = [...tTop.lines, ...tBot.lines, ...tName.lines, ...tPhone.lines, ...tBack.lines];
    return { W, Ht, shells, raised, inlay, exportSingle, exportBody, exportColour, floor, anyInset, anyRaised, steps, slotLen,
             pocketAt: [cx, iconY], iconSize, slotW, slotLen, nameLines, holeAt: [holeX, holeY], qrBox: [cx - o.qrSize / 2, Y(qrTopD) - o.qrSize, cx + o.qrSize / 2, Y(qrTopD)], source, backInlay, hasBack: backD.length > 0, portrait: true, heights: Hn, prof, qr: qf, quiet, textLines, faceDown };
  }

  // ---- TPU straps -------------------------------------------------------------
  // loop:  one closed band, no fastener. It goes on with lark's-head hitches, so it can only
  //        come off if someone passes the whole tag back through it on purpose.
  // bolt:  ends overlap and an M3 bolt with a lock nut goes through them; adjustable.
  // clip:  barbed arrow squeezed through a window: quick, but a hard pull can fold the barbs.
  const STRAP_HOLE = 3.4;                       // clearance for an M3 bolt
  function buildStrap(o) {
    const w = o.strapW, type = o.strapType || 'loop';
    if (type === 'loop') {
      const t = 2, C = o.strapL, d = w + 10;     // C: length all the way round (centre line)
      const s = Math.max(0, (C - Math.PI * d) / 2);
      const Lx = s + d + w, Hy = d + w;
      const outer = roundRect(0, -Hy / 2, Lx, Hy, Hy / 2, 24);
      const inner = roundRect(w, -(d - w) / 2, s + d - w, d - w, (d - w) / 2, 24);
      return { type, tris: prism(region([P(outer)], [P(inner)]), 0, t, []), L: Lx, w: Hy, t, around: C, fold: 2 * t + 2 };
    }
    if (type === 'bolt') {
      const t = 2.4, L = o.strapL, r = STRAP_HOLE / 2, holes = [];
      holes.push(circle(7, 0, r, 32));                                   // fixed end: one hole
      for (let k = 0; k < 5; k++) holes.push(circle(L - 7 - 8 * k, 0, r, 32));   // other end: 5 holes, 8 mm apart
      const band = roundRect(0, -w / 2, L, w, w / 2, 16);
      return { type, tris: prism(region([P(band)], holes.map(P)), 0, t, []), L, w, t, holes: 6, pitch: 8 };
    }
    const t = o.strapT || 2, L = o.strapL;
    const head = roundRect(0, -(w + 8) / 2, 16, w + 8, 4);
    const body = rect(12, -w / 2, L - 20, w / 2);
    const arrow = [[L - 24, -w / 2], [L - 16, -w / 2], [L - 16, -(w / 2 + 3)], [L, -2], [L, 2], [L - 16, w / 2 + 3], [L - 16, w / 2], [L - 24, w / 2]];
    const windowHole = rect(5.75, -(w + 1.5) / 2, 10.25, (w + 1.5) / 2);
    const slit = roundRect(L - 15, -0.6, 9, 1.2, 0.55, 6);        // lets the barbs fold to pass the window
    const reg = region(union([head, body, arrow].map(P)), [windowHole, slit].map(P));
    return { type: 'clip', tris: prism(reg, 0, t, []), L, w: w + 8, t, windowW: w + 1.5, barbW: w + 6 };
  }

  // ---- STL -----------------------------------------------------------------
  function stl(triArrays, name = 'luggage_tag') {
    const tris = triArrays.reduce((n, a) => n + a.length / 9, 0);
    const buf = new ArrayBuffer(84 + 50 * tris), dv = new DataView(buf);
    const hdr = ('binary STL ' + name).slice(0, 79);
    for (let i = 0; i < hdr.length; i++) dv.setUint8(i, hdr.charCodeAt(i));
    dv.setUint32(80, tris, true);
    let off = 84;
    for (const a of triArrays)
      for (let i = 0; i < a.length; i += 9) {
        const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2];
        const vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        dv.setFloat32(off, nx / l, true); dv.setFloat32(off + 4, ny / l, true); dv.setFloat32(off + 8, nz / l, true);
        for (let k = 0; k < 9; k++) dv.setFloat32(off + 12 + 4 * k, a[i + k], true);
        off += 50;
      }
    return new Uint8Array(buf);
  }

  // How big a handle a loop strap can go round, for a tag of the given height and thickness:
  // the lark's head on the tag takes the loop twice round the 5 mm bar beside the slot, and the
  // tag (edge-on, with the loop's own strands beside it) must pass through what is left.
  function loopFit(C, tagH, tagT, t = 2) {
    const free = C - 4 * (5 + tagT), tagPass = 2 * (tagH + tagT) + 4 * t;
    return { free, tagPass, handle: free - tagPass };
  }

  return { buildTag, buildStrap, loopFit, stl, H, NOZZLES, qrFit, _solid: solid, _region: region };
})();
