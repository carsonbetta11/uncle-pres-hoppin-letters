// The letter box. Everything it shows comes from data/letters.js, which tools/build.py writes.
(() => {
'use strict';
const BOX = window.BOX, items = BOX.items, byId = new Map(items.map((it, i) => [it.id, Object.assign(it, { i })]));
const $ = id => document.getElementById(id);
// Everything is added to the page through these, with appendChild. Do not use append(), prepend(),
// replaceChildren() or innerHTML: in Safari 27 on an iPhone (2026-12-25) the timeline, the transcriptions and the
// search results stayed empty, and making append() refuse plain text gives exactly that.
function add(e, kids) {
  for (const kid of kids) if (kid || kid === 0) e.appendChild(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k of Object.keys(props)) e[k] = props[k];
  return add(e, kids);
}
const fill = (e, kids) => { while (e.firstChild) e.removeChild(e.firstChild); return add(e, kids); };
// Runs one part of the page. If it fails, the rest still works, and adding ?check to the address shows why.
const faults = [];
function fault(name, err) { faults.push(name + ': ' + (err && err.message || err) + (err && err.stack ? '\n' + String(err.stack).slice(0, 400) : '')); if (report) report(); }
let report = null;
const part = (name, fn) => { try { return fn(); } catch (err) { fault(name, err); } };
addEventListener('error', e => { if (e.message) fault('page', e.error || e.message); });
addEventListener('unhandledrejection', e => fault('page', e.reason));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)');

/* ---------- Words ---------- */
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const niceDate = it => {
  const [y, m, d] = it.date.split('-').map(Number);
  return (it.dateNote ? it.dateNote + ' ' : '') + (d ? `${MONTHS[m - 1]} ${d}, ${y}` : m ? `${MONTHS[m - 1]} ${y}` : `${y}`);
};
const shortDate = it => { const [, m, d] = it.date.split('-').map(Number); return m ? MONTHS[m - 1].slice(0, 3) + (d ? ' ' + d : '') : 'No day'; };
const place = it => {
  const l = it.location || {};
  if (!l.place) return 'Location unknown';
  return l.confidence === 'confirmed' ? l.place : `${l.confidence === 'probable' ? 'Probably' : 'Possibly'} ${l.place.replace(/^(At|Somewhere|Near|In|On|Aboard|A|An|The)\b/, w => w.toLowerCase())}`;
};
const kind = it => ({ telegram: 'Telegram', clipping: 'Newspaper clipping', envelope: 'Envelope', card: 'Card', photo: 'Photograph' })[it.type] || 'Letter';
const under = it => it.type === 'clipping' && !it.location?.place ? kind(it) : place(it);

/* ---------- What each visitor has done, kept in their own browser ---------- */
const KEY = 'letter-box-1';
let pile = [], opened = new Set(), tip = 0;
try {
  const s = JSON.parse(localStorage.getItem(KEY)) || {};
  pile = [...new Set(s.pile || [])].filter(id => byId.has(id));
  opened = new Set((s.opened || []).filter(id => byId.has(id)));
  tip = s.guide === 'done' || s.step > 9 || s.tip > 3 ? 11 : s.guide || 0; // "step" and "tip" are from earlier guides
} catch { /* private browsing: start fresh */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ pile, opened: [...opened], guide: tip > 10 ? 'done' : tip })); } catch { /* fine */ } };
const inBox = () => items.filter(it => !pile.includes(it.id));

/* ---------- The table ---------- */
const face = it => it.front || it.pages[0];
const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
const stage = $('stage'), layer = $('cards');
const spots = {};
const cards = new Map(items.map(it => {
  const b = el('button', { className: 'card', tabIndex: -1 });
  b.appendChild(el('img', { alt: '', draggable: false }));
  if (face(it).cut) b.appendChild(el('img', { className: 'lift', alt: '', draggable: false })); // only its shadow shows, while the paper is in the air
  b.dataset.id = it.id; b.classList.toggle('cut', !!face(it).cut); b.classList.toggle('folded', !!it.fullSheet);
  layer.appendChild(b);
  return [it.id, b];
}));

function layout() {
  const cs = getComputedStyle($('top')), top = parseFloat(cs.top) || 8;
  const credit = $('credit'); credit.hidden = false;
  const W = stage.clientWidth, b = BOX.box; let H = stage.clientHeight - credit.offsetHeight; // the credit line keeps the bottom edge
  const wide = W > H * 1.05 && W >= 640, low = H < 520;
  const head = top + $('top').offsetHeight + (low ? 0 : 10);
  const rimAR = (b.rim[2] * b.width) / (b.rim[3] * b.height);
  const capH = low ? 44 : 78;
  $('caption').classList.toggle('low', wide && low);
  let rimW, cx, cy, pcx, pcy, pw, sheet, pileTop = 0;
  if (wide) {
    rimW = Math.min(W * .48, 860, (H - (low ? 56 : head) - capH - 24) * rimAR);
    const front = low ? 0 : rimW * (b.front || 0), rimH = rimW / rimAR, gap = Math.max(W * .05, 24);
    pw = rimW * .86;
    const total = rimW + gap + pw * 1.1;
    cx = (W - total) / 2 + rimW / 2; pcx = cx + rimW / 2 + gap + pw * .55;
    const y0 = low ? 56 : head;
    cy = y0 + (H - y0 - capH - front) / 2 + 4; pcy = cy + (low ? 0 : capH * .2);
    sheet = rimH * (low ? 1 : 1.08);
    spots.capTop = cy + rimH / 2 + (low ? 6 : 18) + front;
  } else {
    // Box on top, pile underneath. On short screens the pile runs off the bottom edge.
    const most = h => Math.min(W * .94, 640, (h - head - capH - 170) * rimAR / (1 + (b.front || 0) * rimAR));
    // To keep the pile off the credit line the box may shrink a little. If that is not enough, the line is only in the menu.
    const clear = (H - head - capH - 24) / (1 / rimAR + (b.front || 0) + .62);
    if (clear >= most(H) * .8) rimW = Math.min(most(H), clear);
    else { credit.hidden = true; H = stage.clientHeight; rimW = most(H); }
    const front = rimW * (b.front || 0), rimH = rimW / rimAR; pw = rimW * .84;
    const spare = Math.max(0, H - head - rimH - front - 16 - capH - pw * .66 - 40);
    cx = pcx = W / 2; cy = head + rimH / 2 + spare * .15;
    spots.capTop = cy + rimH / 2 + 16 + front;
    pileTop = spots.capTop + capH;
    const room = H - pileTop;
    pcy = pileTop + Math.max(pw * .33 + 14, room / 2);
    sheet = Math.max(pw * .66, Math.min(rimH * 1.1, room - 24));
  }
  const imgW = rimW / b.rim[2], imgH = imgW * b.height / b.width;
  const x0 = cx - (b.rim[0] + b.rim[2] / 2) * imgW, y0 = cy - (b.rim[1] + b.rim[3] / 2) * imgH;
  Object.assign($('box').style, { left: x0 + 'px', top: y0 + 'px', width: imgW + 'px', height: imgH + 'px' });
  const o = { x: x0 + b.opening[0] * imgW, y: y0 + b.opening[1] * imgH, w: b.opening[2] * imgW, h: b.opening[3] * imgH };
  Object.assign($('shade').style, { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px' });
  Object.assign(spots, { W, H, wide, box: { x: o.x + o.w / 2, y: o.y + o.h / 2, w: o.w * .91, h: o.h * .88 }, pile: { x: pcx, y: pcy, w: pw, h: pw * .66, sheet, top: pileTop }, rim: { x: cx - rimW / 2, y: cy - rimW / rimAR / 2, w: rimW, h: rimW / rimAR } });
  Object.assign($('pileSpot').style, { left: pcx - pw / 2 + 'px', top: pcy - pw * .28 + 'px', width: pw + 'px', height: pw * .56 + 'px' });
  Object.assign($('caption').style, { left: wide ? cx - Math.max(rimW / 2, 170) + 'px' : '12px', width: wide ? Math.max(rimW, low ? Math.min(620, W * .72) : 340) + 'px' : W - 24 + 'px', top: spots.capTop + 'px' });
  for (const it of items) {
    const f = face(it), c = cards.get(it.id), h = it.fullSheet ? f.h / 2 : f.h; // a full sheet lies folded in half
    const s = it.fullSheet ? Math.min(o.w * .97 / f.w, o.h * .96 / h) : Math.min(spots.box.w / f.w, spots.box.h / f.h) * (it.size || 1);
    it.cw = f.w * s; it.ch = h * s;
    c.style.width = it.cw + 'px'; c.style.height = it.ch + 'px';
  }
  place3();
}

const put = (c, it, x, y, s, r) => { c.style.transform = `translate3d(${x - it.cw / 2}px,${y - it.ch / 2}px,0) rotate(${r}deg) scale(${s})`; Object.assign(it, { x, y, s, r }); };
const need = (c, it) => { const img = c.firstChild; if (!img.getAttribute('src')) img.src = face(it).small; };

const SHEET = 1.3; // a typed sheet is 8.5 inches wide, his envelopes about 6.5
// Where every card lies: in the box, oldest on top, or on the pile, last set aside on top.
function place3() {
  const box = inBox(), B = spots.box, P = spots.pile;
  box.forEach((it, n) => {
    const c = cards.get(it.id), deep = items.length - box.length + n;
    c.style.zIndex = 60 - Math.min(n, 50);
    c.style.visibility = n < 7 ? '' : 'hidden';
    if (n < 9) need(c, it);
    put(c, it, B.x + rnd(it.i, 1) * B.w * .017, B.y + rnd(it.i, 2) * B.h * .03, 1 - deep * .0035, n || it.i ? rnd(it.i, 3) * 1.7 : -.6);
    live(c, it, n === 0, `${kind(it)}, ${niceDate(it)}. ${it.subject}. Open`);
  });
  const left = spots.wide ? spots.rim.x + spots.rim.w : 0; // a full sheet stays between the box and the edge of the screen
  pile.forEach((id, n) => {
    const it = byId.get(id), c = cards.get(id), fromTop = pile.length - 1 - n, big = it.fullSheet, s = big ? Math.max(1, Math.min(spots.box.w * SHEET / it.cw, (spots.W - left - 22) / (it.cw * 1.02), P.sheet / it.ch)) : 1;
    const half = it.cw * s * .51 + 6, px = P.x + rnd(it.i, 4) * P.w * .05;
    c.style.zIndex = 100 + n;
    c.style.visibility = fromTop < 8 ? '' : 'hidden';
    if (fromTop < 9) need(c, it);
    put(c, it, big ? clamp(px, left + half, Math.max(left + half, spots.W - half)) : px, P.y + rnd(it.i, 5) * P.w * .035 + (!spots.wide ? Math.max(0, it.ch * s / 2 + 10 - (P.y - P.top)) : 0), s, rnd(it.i, 6) * (big ? 1.6 : 8));
    live(c, it, fromTop === 0, `Pile of ${pile.length}. View the letters in the pile`);
  });
  $('shade').style.zIndex = 70;
}
function live(c, it, on, label) {
  c.classList.toggle('live', on);
  c.tabIndex = on ? 0 : -1;
  c.setAttribute('aria-hidden', String(!on));
  const lift = on && c.querySelector('.lift'); if (lift && !lift.getAttribute('src')) lift.src = face(it).small;
  if (on) c.setAttribute('aria-label', label); else c.classList.remove('nudge');
}

function captions() {
  const box = inBox(), it = box[0], n = pile.length;
  $('capDate').textContent = it ? niceDate(it) : 'The box is empty';
  $('capWhat').textContent = it ? under(it) : `Every letter is on the pile. ${tapWord()} the pile to see them.`;
  $('pileSpot').style.opacity = n ? 0 : 1;
}
const redraw = () => { place3(); captions(); listState(); guide(); };

// The move itself is the transition in style.css. A card let go by hand settles from where it is; any other hops across.
const LAND = 340; // the same as --land in style.css
function fly(c, thrown) {
  c.classList.toggle('hop', !thrown); c.style.zIndex = 250; clearTimeout(c.t);
  c.t = setTimeout(() => { c.classList.remove('hop'); if (!c.classList.contains('held')) redraw(); }, calm.matches ? 10 : LAND);
}
function setAside(id, thrown) {
  if (!id || pile.includes(id)) return;
  pile.push(id); save(); moving(LAND); redraw(); fly(cards.get(id), thrown);
}
function bringBack(id, thrown) {
  if (!pile.includes(id)) return;
  pile = pile.filter(p => p !== id); save(); moving(LAND); redraw(); fly(cards.get(id), thrown);
}
function refill() { pile = []; save(); redraw(); }

/* ---------- The guide: shown on the first visit, and by the Help button ----------
   One tip at a time. Doing what it says is the only way to the next one, apart from Skip, which ends the guide. */
const DRAG = 0, OPEN = 1, BACK = 2, FRONT = 3, SCROLL = 4, NEXT = 5, CLOSE = 6, PILE = 7, RETURN = 8, MENU = 9, ALL = 10, TIPS = 11;
const tapWord = () => fine.matches ? 'Click' : 'Tap';
const roll = () => $('rMain').scrollHeight - $('rMain').clientHeight; // how far an open letter can scroll on a phone
// The photo to turn to in the guide: the back of the envelope, or else the last one. 0 when there is only one.
const otherSide = () => { const n = views.findIndex(v => v.name === 'Back'); return n > 0 ? n : views.length - 1; };
// The tip to show here and now, or -1. "tip" is how far they have got. It moves past a step that can't be done, such as
// viewing an empty pile. Someone who has wandered off gets the step that leads back.
function tipNow() {
  if (tip >= TIPS || !$('find').hidden) return -1;
  if (!$('menu').hidden) return tip === ALL ? ALL : -1;
  if (!$('fan').hidden) return tip === RETURN && !fanAll ? RETURN : -1;
  if (cur) {
    if (!$('opener').hidden) return -1; // still coming out of its envelope
    if (tip === OPEN) tip = BACK;
    if (tip === BACK && view === otherSide()) tip = FRONT;
    if (tip === FRONT && view === 0) tip = SCROLL;
    if (tip === SCROLL && !small()) tip = NEXT;
    if (tip === NEXT && $('rNext').disabled) tip = CLOSE;
    return tip === DRAG ? CLOSE : tip <= CLOSE ? tip : -1;
  }
  if (tip < PILE && !inBox().length) tip = PILE;
  if ((tip === PILE || tip === RETURN) && !pile.length) tip = MENU;
  return tip <= OPEN ? tip : tip <= CLOSE ? OPEN : tip <= RETURN ? PILE : MENU;
}
let aimed = '', shown = -1, coming = -1, comingAt, movingUntil = 0;
const PAUSE = 400; // between one tip and the next, once whatever was moving has settled
const moving = ms => { if (!calm.matches) movingUntil = performance.now() + ms; };
function guide() {
  const now = tipNow(), G = $('guide'), tap = tapWord();
  cards.forEach(c => c.classList.remove('nudge'));
  if (now !== coming) { clearTimeout(comingAt); coming = -1; }
  if (now < 0) { G.hidden = true; aimed = ''; shown = -1; return; }
  if (now !== shown) { // a new tip: take the old one away, and leave a pause
    G.hidden = true; aimed = '';
    if (coming < 0) { coming = now; comingAt = setTimeout(() => { shown = coming; coming = -1; guide(); }, Math.max(0, movingUntil - performance.now()) + PAUSE); }
    return;
  }
  G.hidden = false;
  const { wide, rim, pile: P } = spots, W = innerWidth, H = innerHeight, M = 12;
  const inside = now !== DRAG && now !== OPEN && now !== PILE && now !== MENU; // over an open letter, the pile or the menu
  G.classList.toggle('inside', inside);
  const side = now === BACK ? otherSide() : 0, photo = (now === BACK || now === FRONT) && $('pages').childNodes[side];
  const here = [now, cur?.id, view].join();
  if (aimed !== here) { // new here
    aimed = here;
    if (photo) photo.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (photo && small()) { // bring the small photos into view if the bottom bar cuts them off
      const cutOff = $('pages').getBoundingClientRect().bottom + 10 - $('rMain').getBoundingClientRect().bottom;
      if (cutOff > 0) $('rMain').scrollBy({ top: cutOff, behavior: calm.matches ? 'auto' : 'smooth' });
    }
  }
  const spot = id => { const b = (id.nodeType ? id : $(id)).getBoundingClientRect(), sliding = now === ALL ? $('menu').getBoundingClientRect().x : 0; return { x: b.x - sliding, y: b.y, w: b.width, h: b.height }; };
  const heap = { x: P.x - P.w * .55, y: P.y - P.h * .58, w: P.w * 1.1, h: P.h * 1.16 };
  const both = { x: Math.min(rim.x, heap.x), y: Math.min(rim.y, heap.y) }; both.w = Math.max(rim.x + rim.w, heap.x + heap.w) - both.x; both.h = Math.max(rim.y + rim.h, heap.y + heap.h) - both.y;
  const [text, more, at] = {
    [DRAG]: () => [`Drag the letter ${wide ? 'over' : 'down'} to the pile.`, (fine.matches ? 'Or press the right arrow key. ' : '') + 'The next letter is underneath.', both],
    [OPEN]: () => [`${tap} the letter once to open it.`, '', rim],
    [BACK]: () => [`${tap} "${views[side].name}" to see ${views[side].name === 'Back' ? 'the back of the envelope' : 'the other side'}.`, '', spot(photo)],
    [FRONT]: () => [`Now ${tap.toLowerCase()} "${views[0].name}" to go back to the ${views[0].name === 'Letter' ? 'letter' : 'start'}.`, '', spot(photo)],
    [SCROLL]: () => [...roll() - $('rMain').scrollTop > 40 ? ['Scroll down to read the transcription.', 'Or tap Show Transcription.'] : ['Tap Show Transcription to read the words.', ''], spot('rType')],
    [NEXT]: () => [`${tap} Next to read the next letter.`, 'Previous takes you back one.', spot('rNext')],
    [CLOSE]: () => [`${tap} the red X to close the letter.`, '', spot('rClose')],
    [PILE]: () => [`${tap} the pile to see every letter in it.`, '', heap],
    [RETURN]: () => [`${tap} "Return all to box" to put the letters back.`, '', spot('fanAll')],
    [MENU]: () => [`${tap} the menu for the timeline.`, 'It lists every letter by date.', spot('menuBtn')],
    [ALL]: () => [`${tap} "View all with envelopes" to see every letter at once.`, `${tap} Help on the first screen to see this guide again.`, spot('viewAll')],
  }[now]();
  $('tipText').textContent = text; $('tipMore').textContent = more;
  const less = small() ? 0 : 1; // no scrolling step where the words are beside the photo
  $('tipCount').textContent = now !== tip ? '' : `${now + 1 - (now > SCROLL ? less : 0)} of ${TIPS - less}`;
  if (now === DRAG) { const c = cards.get(inBox()[0].id); c.style.setProperty('--nx', wide ? '60px' : '0px'); c.style.setProperty('--ny', wide ? '0px' : '46px'); c.classList.add('nudge'); }
  // the bright area, kept on screen
  const x0 = Math.max(4, at.x - 6), y0 = Math.max(4, at.y - 6), x1 = Math.min(W - 4, at.x + at.w + 6), y1 = Math.min(H - 4, at.y + at.h + 6);
  Object.assign($('spot').style, { left: x0 + 'px', top: y0 + 'px', width: x1 - x0 + 'px', height: y1 - y0 + 'px' });
  // the words go beside it, on the first side with room
  const t = $('tip'), w = Math.min(340, W - 2 * M); t.style.width = w + 'px';
  const h = t.offsetHeight, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, g = 16;
  const fitX = v => clamp(v, M, W - w - M), fitY = v => clamp(v, M, H - h - M);
  const sides = [[fitX(mx - w / 2), y1 + g, 'up'], [fitX(mx - w / 2), y0 - g - h, 'down'], [x1 + g, fitY(my - h / 2), 'left'], [x0 - g - w, fitY(my - h / 2), 'right']];
  let [x, y, dir] = sides.find(([a, b]) => a >= M && b >= M && a + w <= W - M && b + h <= H - M) || [fitX(mx - w / 2), fitY(H), ''];
  if (now === DRAG) { dir = ''; if (!wide) y = fitY(rim.y + rim.h + 8); else if (H < 520) x = W - w - M; } // on a phone on its side, off the letter to be dragged
  Object.assign(t.style, { left: x + 'px', top: y + 'px' });
  const a = $('tipArrow').style; a.display = dir ? '' : 'none';
  const across = clamp(mx - x, 24, w - 24) + 'px', down = clamp(my - y, 24, h - 24) + 'px';
  a.left = dir === 'left' ? '0' : dir === 'right' ? '100%' : across; a.top = dir === 'up' ? '0' : dir === 'down' ? '100%' : down;
}
const tipTo = n => { tip = n; save(); guide(); };
const tried = n => { if (tip === n) { tip = n + 1; save(); } }; // they did what this tip says
$('tipSkip').onclick = () => { tipTo(TIPS); $(!$('menu').hidden ? 'menuClose' : !$('fan').hidden ? 'fanClose' : cur ? 'rClose' : 'helpBtn').focus({ preventScroll: true }); };
$('helpBtn').onclick = () => { shown = DRAG; tipTo(DRAG); $('tip').focus({ preventScroll: true }); };

/* ---------- Tapping, swiping and dragging ---------- */
let drag = null;
layer.addEventListener('pointerdown', e => {
  const c = e.target.closest('.card.live'); if (!c || drag || e.button) return;
  drag = { c, it: byId.get(c.dataset.id), id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, moved: false, trail: [[e.timeStamp, e.clientX, e.clientY]] };
  c.classList.remove('nudge');
  try { c.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
});
layer.addEventListener('pointermove', e => {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  d.dx = e.clientX - d.x; d.dy = e.clientY - d.y;
  if (!d.moved && Math.hypot(d.dx, d.dy) > 9) { d.moved = true; d.c.classList.remove('hop', 'rest'); d.c.classList.add('held', 'up'); d.c.style.zIndex = 260; clearTimeout(d.c.t); }
  if (!d.moved) return;
  d.trail.push([e.timeStamp, e.clientX, e.clientY]); if (d.trail.length > 6) d.trail.shift();
  const it = d.it;
  d.c.style.transform = `translate3d(${it.x + d.dx - it.cw / 2}px,${it.y + d.dy - it.ch / 2}px,0) rotate(${it.r + d.dx * .03}deg) scale(${it.s * 1.03})`;
});
function drop(e) {
  const d = drag; if (!d || e.pointerId !== d.id) return;
  drag = null; d.c.classList.remove('held', 'up');
  if (!d.moved) return;
  d.c.classList.add('rest'); // stay down under the mouse until it moves off
  d.c.skip = true; setTimeout(() => { d.c.skip = false; }, 60);
  const [t0, x0, y0] = d.trail[0], dt = Math.max(1, e.timeStamp - t0);
  const speed = Math.hypot(e.clientX - x0, e.clientY - y0) / dt, dist = Math.hypot(d.dx, d.dy);
  const away = e.type !== 'pointercancel' && (dist > Math.min(90, spots.box.w * .18) || (speed > .3 && dist > 24));
  void d.c.offsetWidth; // let the transition start from where the finger left it
  if (!away) return redraw();
  if (pile.includes(d.it.id)) bringBack(d.it.id, true); else { tried(DRAG); setAside(d.it.id, true); }
}
cards.forEach(c => c.addEventListener('pointerleave', () => { if (!c.classList.contains('held')) c.classList.remove('rest'); }));
layer.addEventListener('pointerup', drop);
layer.addEventListener('pointercancel', drop);
layer.addEventListener('click', e => {
  const c = e.target.closest('.card.live'); if (!c || c.skip) return;
  pile.includes(c.dataset.id) ? spread() : go(c.dataset.id);
});

/* ---------- The pile, spread out ---------- */
let lastFocus = null, fanAll = false, returnTo = null; // fanAll: every letter, not only the pile
function spread(all = false) {
  if (!all && !pile.length) return;
  if (!all) tried(PILE);
  fanAll = all; lastFocus = document.activeElement;
  $('fanTitle').textContent = all ? 'All letters' : 'The pile'; $('fanTitle').hidden = !all; $('fanAll').hidden = all; // the pile's name is only read aloud
  $('fan').hidden = false; $('home').inert = true; guide();
  drawFan(true); $('fanScroll').scrollTop = 0; $('fanClose').focus({ preventScroll: true });
}
function drawFan(fresh) {
  const wrap = $('fanCards'), W = $('fanScroll').clientWidth, H = $('fanScroll').clientHeight;
  const list = fanAll ? items : pile.map(id => byId.get(id)).sort((a, b) => a.i - b.i);
  const cols = clamp(Math.floor((W - 16) / 330), 1, Math.max(1, Math.min(4, Math.ceil(list.length / 3))));
  const w = Math.min(420, (W - 32 - (cols - 1) * 28) / cols), per = Math.ceil(list.length / cols);
  const step = clamp((H - w * .7 - 70) / Math.max(1, per - 1), 46 + w * (fanAll ? .44 : .2), 46 + w * .56);
  wrap.style.width = cols * w + (cols - 1) * 28 + 'px';
  fill(wrap, []); let bottom = 0;
  list.forEach((it, n) => {
    const col = Math.floor(n / per), row = n % per, f = face(it), h = w * Math.min(.72, f.h / f.w) + 46;
    const x = col * (w + 28), y = 16 + row * step;
    const img = el('img', { alt: '', draggable: false, src: f.small }); img.style.cssText = 'object-fit:cover;object-position:top'; img.classList.toggle('cut', !!f.cut);
    const tab = el('div', { className: 'tab' }, el('span', null, el('b', { textContent: `${shortDate(it)}, ${it.date.slice(0, 4)}` }), ` ${it.subject}`));
    const open = el('button', { className: 'open', ariaLabel: `Open ${kind(it).toLowerCase()}, ${niceDate(it)}, ${it.subject}` }, img);
    const back = el('button', { className: 'back', textContent: 'Put back', ariaLabel: `Put ${niceDate(it)} back in the box` });
    tab.firstChild.style.paddingRight = fanAll ? '14px' : '92px';
    const c = el('div', { className: 'spread' }, open, tab, ...fanAll ? [] : [back]);
    tab.style.pointerEvents = 'none';
    c.style.cssText = `width:${w}px;height:${h}px;z-index:${row + 1};transform:translate(${x}px,${y}px) rotate(${rnd(it.i, 7) * .7}deg)`;
    open.onclick = () => { const r = open.getBoundingClientRect(); returnTo = fanAll ? $('fanScroll').scrollTop : null; closeFan(); go(it.id, { x: r.left + w / 2, y: r.top + 46 + (h - 46) / 2, w, r: 0 }); };
    back.onclick = () => { bringBack(it.id); pile.length ? drawFan() : closeFan(); $('fanClose').focus({ preventScroll: true }); };
    wrap.appendChild(c); bottom = Math.max(bottom, y + h);
    if (fresh && !fanAll && !calm.matches) {
      const o = wrap.getBoundingClientRect(), P = spots.pile;
      c.animate([{ transform: `translate(${P.x - o.left - w / 2}px,${P.y - o.top - h / 2}px) rotate(${rnd(it.i, 6) * 8}deg) scale(${P.w / w})` }, { transform: c.style.transform }],
        { duration: 420, delay: Math.min(n * 18, 260), easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' });
    }
  });
  wrap.style.height = bottom + 24 + 'px';
}
function closeFan() { $('fan').hidden = true; $('home').inert = false; (lastFocus?.isConnected && !lastFocus.closest('[hidden]') ? lastFocus : $('menuBtn')).focus?.({ preventScroll: true }); guide(); }
$('fanClose').onclick = closeFan;
$('fanAll').onclick = () => { tried(RETURN); closeFan(); refill(); };
$('fanScroll').onclick = e => { if (e.target.id === 'fanScroll' || e.target.id === 'fanCards') closeFan(); };

/* ---------- The list ---------- */
// The icons are drawn in index.html and copied from there.
const icon = type => $('icons')?.content.querySelector(`[data-icon="${type}"]`)?.cloneNode(true) || '';
const rows = new Map();
function buildList() {
  let year;
  for (const it of items) part('timeline ' + it.id, () => {
    const y = it.date.slice(0, 4);
    if (y !== year) { $('list').appendChild(el('h3', { textContent: y })); year = y; }
    const sub = el('small', null), pic = el('span', null);
    const b = el('button', null, el('span', { className: 'd', textContent: shortDate(it) }), el('span', null, it.subject || kind(it), sub), pic);
    b.onclick = () => { closeMenu(); go(it.id); };
    $('list').appendChild(b); rows.set(it.id, [b, sub]);
    part('icon', () => { const i = icon(it.type); if (i) pic.appendChild(i); });
  });
  const a = $('about');
  if (!BOX.about?.length) a.hidden = true;
  else {
    a.appendChild(el('h3', { textContent: BOX.fullName }));
    if (BOX.aboutPhoto) a.appendChild(el('img', { src: BOX.aboutPhoto, alt: BOX.fullName }));
    add(a, BOX.about.map(t => el('p', { textContent: t })));
    const c = a.appendChild(el('p', { className: 'credit' })); // the same line as on the home page
    $('credit').childNodes.forEach(n => c.appendChild(n.cloneNode(true)));
  }
}
function listState() {
  rows.forEach(([b, sub], id) => {
    const it = byId.get(id), s = [it.location?.place ? place(it) : '', opened.has(id) && 'Opened', pile.includes(id) && 'On the pile'].filter(Boolean);
    sub.textContent = s.join(' · '); b.setAttribute('aria-current', String(cur?.id === id));
  });
}
let menuFrom = null;
function openMenu(from) {
  tried(MENU); moving(260); menuFrom = from; listState(); $('menu').hidden = $('scrim').hidden = false; guide();
  $('home').inert = $('reader').inert = true; $('menuBtn').setAttribute('aria-expanded', 'true');
  $('menuClose').focus({ preventScroll: true });
  if (cur) rows.get(cur.id)?.[0].scrollIntoView({ block: 'center' });
}
function closeMenu() {
  if ($('menu').hidden) return;
  $('menu').hidden = $('scrim').hidden = true; $('reader').inert = false; $('home').inert = !!cur;
  $('menuBtn').setAttribute('aria-expanded', 'false'); menuFrom?.focus({ preventScroll: true }); guide();
}
$('menuBtn').onclick = e => openMenu(e.currentTarget);
$('rMenu').onclick = e => openMenu(e.currentTarget);
$('viewAll').onclick = () => { tried(ALL); closeMenu(); returnTo = null; if (cur) closeReader(); spread(true); };
$('menuClose').onclick = closeMenu;
$('scrim').onclick = () => { closeMenu(); closeFind(); };

/* ---------- Search: every word typed must be somewhere in the letter ---------- */
const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();
const plain = t => (t || '').normalize('NFC').replace(/\s*\{\{.+?\}\}/g, '').replace(/\[\[|\]\]/g, '').replace(/\s+/g, ' ').trim();
let shelf = null;
const spotWord = (f, w, k = 0) => { for (;;) { const at = f.indexOf(w, k); if (at < 1 || !/[a-z0-9]/.test(f[at - 1]) || !/[a-z0-9]/.test(w[0])) return at; k = at + 1; } }; // "arm" finds arm and army, not warm
// Each page with writing on it, and where setItem() puts it among the views.
const writing = it => [...it.pages.map((p, n) => ({ view: n, name: it.pageNames?.[n] || (it.pages.length > 1 ? `Page ${n + 1}` : ''), text: plain(p.text) })),
  it.front && { view: it.pages.length, name: 'Envelope', text: plain(it.envelopeText) },
  it.back && { view: it.pages.length + !!it.front, name: 'Back', text: plain(it.backText) },
  it.inside && { view: it.pages.length + !!it.front + !!it.back, name: 'Inside', text: plain(it.insideText) }].filter(b => b && b.text);
// Every place in a text where one of the words is, in order: [position, length]
function places(t, words) {
  const f = fold(t), out = [];
  if (f.length !== t.length) return out; // positions would not match: show the text unmarked
  for (let k = 0; k < t.length;) {
    const next = words.map(w => [spotWord(f, w, k), w.length]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0] || b[1] - a[1])[0];
    if (!next) break;
    out.push(next); k = next[0] + next[1];
  }
  return out;
}
function marked(t, words, cls = '') {
  const out = []; let k = 0;
  for (const [at, len] of places(t, words)) { out.push(t.slice(k, at), el('mark', { className: cls, textContent: t.slice(at, at + len) })); k = at + len; }
  out.push(t.slice(k)); return out;
}
// The sentences that hold the words. When several words are typed, only the sentences with the most of them.
const SHORT = /\b(?:[A-Z]|Mr|Mrs|Ms|Dr|St|Lt|Lieut|Capt|Col|Gen|Maj|Sgt|Pvt|Jr|Sr|No|Ave|Jan|Feb|Aug|Sept|Oct|Nov|Dec)$/;
function lines(texts, words) {
  const out = [];
  for (const { view, name, text } of texts) {
    const spots = places(text, words), ends = [];
    for (const m of text.matchAll(/[.!?]["')\]]*\s+(?=["'(]?[A-Z0-9])/g)) if (!SHORT.test(text.slice(0, m.index))) ends.push(m.index + m[0].length);
    ends.push(text.length);
    let from = 0;
    for (const to of ends) {
      const here = spots.filter(p => p[0] >= from && p[0] < to);
      if (here.length) {
        const [first, len] = here[0], s = fold(text.slice(from, to));
        let a = from, z = to; // long sentences are cut around the word
        if (first - from > 110) { a = text.indexOf(' ', first - 90) + 1; if (!a || a > first) a = first; }
        if (to - first > 170) z = Math.max(text.lastIndexOf(' ', first + 150), first + len);
        out.push({ view, name, at: spots.indexOf(here[0]), score: words.filter(w => spotWord(s, w) >= 0).length, text: (a > from ? '\u2026' : '') + text.slice(a, z).trim() + (z < to ? '\u2026' : '') });
      }
      from = to;
    }
  }
  const best = Math.max(0, ...out.map(l => l.score));
  return out.filter(l => l.score === best);
}
const SHOWN = 5; // sentences listed for one letter before "Show more"
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
function look() {
  shelf ||= items.map(it => ({ it, texts: writing(it), about: [niceDate(it), it.subject, under(it), kind(it)].join(' ') }));
  const words = fold($('findBox').value).split(/\s+/).filter(Boolean), box = fill($('found'), []);
  $('findCount').textContent = '';
  if (!words.length) return;
  const hits = shelf.filter(s => { const all = fold(s.about + ' ' + s.texts.map(b => b.text).join(' ')); return words.every(w => spotWord(all, w) >= 0); });
  let total = 0;
  for (const { it, texts } of hits) {
    const found = lines(texts, words); total += found.length;
    const pick = l => { closeFind(); returnTo = null; go(it.id, null, l ? { words, view: l.view, at: l.at } : null); };
    const row = l => {
      const b = el('button', { className: 'line' }, l.name && el('span', { className: 'where', textContent: l.name }), ...marked(l.text, words));
      b.onclick = () => pick(l); return b;
    };
    const head = el('button', { className: 'head' }, el('b', null, ...marked(niceDate(it), words)), ' ', ...marked(it.subject, words), !found.length && el('small', null, ...marked(under(it), words)));
    head.onclick = () => pick(found[0]);
    const group = add(el('section', null), [head, ...found.slice(0, SHOWN).map(row)]);
    if (found.length > SHOWN) {
      const more = el('button', { className: 'more', textContent: `Show ${found.length - SHOWN} more in this letter` });
      more.onclick = () => { const rest = found.slice(SHOWN).map(row); rest.forEach(b => group.insertBefore(b, more)); group.removeChild(more); rest[0].focus({ preventScroll: true }); };
      group.appendChild(more);
    }
    box.appendChild(group);
  }
  $('findCount').textContent = !hits.length ? 'Nothing found. Try fewer or shorter words.' : many(hits.length, 'item') + (total ? `, ${many(total, 'matching sentence')}` : '');
  box.scrollTop = 0;
}
const findRoom = () => $('find').style.setProperty('--vh', (window.visualViewport?.height || innerHeight) + 'px'); // stay above the phone's keyboard
function openFind() {
  $('find').hidden = $('scrim').hidden = false; $('home').inert = true; $('findBtn').setAttribute('aria-expanded', 'true');
  guide(); findRoom(); $('findBox').focus(); $('findBox').select();
}
function closeFind() {
  if ($('find').hidden) return;
  $('find').hidden = $('scrim').hidden = true; $('home').inert = !!cur; $('findBtn').setAttribute('aria-expanded', 'false');
  $('findBtn').focus({ preventScroll: true }); guide();
}
$('findBtn').onclick = openFind; $('findClose').onclick = closeFind;
$('findBox').oninput = look;
window.visualViewport?.addEventListener('resize', findRoom);

/* ---------- Reading ---------- */
let seek = null; // after a search: { words, view, at }, the words, the page and which of the marked words was picked
let cur = null, views = [], view = 0, Z = { s: 1, x: 0, y: 0, fit: 1, w: 0, h: 0 }, busy = 0;
const sheet = $('sheet'), simg = $('sheetImg');
const small = () => innerWidth < 700;

function setItem(it) {
  cur = it;
  const pg = it.pages.length;
  views = it.pages.map((p, n) => ({ ...p, name: it.pageNames?.[n] || (pg > 1 ? `Page ${n + 1}` : kind(it).replace('Newspaper c', 'C')), first: !n }));
  if (it.front) views.push({ ...it.front, text: it.envelopeText, name: 'Envelope' });
  if (it.back) views.push({ ...it.back, text: it.backText || '', name: 'Back', blank: 'Nothing is written on the back of this envelope.' });
  if (it.inside) views.push({ ...it.inside, text: it.insideText || '', name: 'Inside', blank: 'This is the inside of the envelope. There is no writing on it.' });
  $('rDate').textContent = niceDate(it);
  $('rSubject').textContent = it.subject;
  const why = it.location?.why;
  fill($('rPlace'), [under(it), why && el('span', { textContent: 'How do we know?' })]);
  $('rPlace').disabled = !why; $('rPlace').setAttribute('aria-expanded', 'false');
  $('rWhy').textContent = why || ''; $('rWhy').hidden = true;
  fill($('pages'), views.map((v, n) => {
    const b = el('button', null, el('img', { src: v.small, alt: '' }), el('span', { textContent: v.name }));
    b.onclick = () => turnTo(n); return b;
  }));
  $('pages').hidden = views.length < 2;
  $('rPrev').disabled = !it.i; $('rNext').disabled = it.i === items.length - 1;
  opened.add(it.id); save(); listState();
  show(0, true);
}
function photo(n, still) {
  n = clamp(n, 0, views.length - 1);
  const dir = n < view ? -1 : 1; view = n;
  const v = views[n], want = v.src;
  $('pages').childNodes.forEach((b, k) => b.setAttribute('aria-current', String(k === n)));
  if (!still) $('pages').childNodes[n].scrollIntoView({ block: 'nearest', inline: 'center' });
  simg.src = v.small; simg.alt = `${v.name} of the ${kind(cur).toLowerCase()} from ${niceDate(cur)}`;
  const big = new Image(); big.src = want;
  big.decode().then(() => { if (cur && views[view].src === want) simg.src = want; }).catch(() => {});
  simg.classList.remove('turn');
  if (!still) { void simg.offsetWidth; simg.style.setProperty('--from', dir * 30 + 'px'); simg.classList.add('turn'); }
  fit();
}
function show(n, still) {
  photo(n, still); typed(); typedTo(view);
  if (!still && small()) $('rMain').scrollTop = 0;
}
const turnTo = n => { show(n); guide(); save(); };
function fit() {
  if (!cur) return;
  const v = views[view];
  if (small()) {
    const w = sheet.clientWidth, h = w * v.h / v.w;
    sheet.style.flex = 'none'; sheet.style.height = h + 'px';
    Z = { s: 1, x: 0, y: 0, fit: w / v.w, w, h };
  } else {
    sheet.style.flex = ''; sheet.style.height = '';
    const W = sheet.clientWidth, H = sheet.clientHeight;
    // A phone on its side is too short to show a whole page legibly, so fill the width and let it scroll
    const k = innerHeight < 520 ? Math.min(W, 620) / v.w : Math.min(W / v.w, H / v.h, 1.2);
    Z = { s: 1, x: 0, y: 0, fit: k, w: v.w * k, h: v.h * k };
  }
  simg.style.width = Z.w + 'px'; simg.style.height = Z.h + 'px';
  paint();
}
function paint() {
  const W = sheet.clientWidth, H = sheet.clientHeight, w = Z.w * Z.s, h = Z.h * Z.s;
  Z.x = w <= W ? (W - w) / 2 : clamp(Z.x, W - w, 0);
  Z.y = h <= H ? (H - h) / 2 : clamp(Z.y, H - h, 0);
  simg.style.transform = `translate(${Z.x}px,${Z.y}px) scale(${Z.s})`;
  sheet.classList.toggle('zoomed', Z.s > 1.01); sheet.classList.toggle('tall', !small() && h > H + 1);
  $('zOut').disabled = Z.s <= 1.01; $('zIn').disabled = Z.s >= maxZ() - .01;
}
const loose = () => Z.s > 1.01 || sheet.classList.contains('tall');
const maxZ = () => Math.max(3, 1.6 / Z.fit);
function zoomTo(s, px = sheet.clientWidth / 2, py = sheet.clientHeight / 2) {
  s = clamp(s, 1, maxZ());
  Z.x = px - (px - Z.x) * s / Z.s; Z.y = py - (py - Z.y) * s / Z.s; Z.s = s; paint();
}
const at = (x, y) => { const r = sheet.getBoundingClientRect(); return [x - r.left, y - r.top]; };
$('zIn').onclick = () => zoomTo(Z.s * 1.5);
$('zOut').onclick = () => zoomTo(Z.s / 1.5);

// Mouse and trackpad
let pan = null;
sheet.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button) return;
  pan = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y, moved: false }; sheet.setPointerCapture(e.pointerId);
});
sheet.addEventListener('pointermove', e => {
  if (!pan) return;
  const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
  if (Math.hypot(dx, dy) > 4) pan.moved = true;
  if (pan.moved) { Z.x = pan.zx + dx; Z.y = pan.zy + dy; paint(); }
});
sheet.addEventListener('pointerup', e => {
  if (!pan) return;
  if (!pan.moved) Z.s > 1.01 ? fit() : zoomTo(2.2, ...at(e.clientX, e.clientY));
  pan = null;
});
sheet.addEventListener('pointercancel', () => { pan = null; });
sheet.addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomTo(Z.s * Math.exp(-e.deltaY * .01), ...at(e.clientX, e.clientY)); }
  else if (loose()) { e.preventDefault(); Z.x -= e.deltaX; Z.y -= e.deltaY; paint(); }
}, { passive: false });
// Safari on a Mac reports trackpad pinches this way
let g0 = 1;
sheet.addEventListener('gesturestart', e => { e.preventDefault(); g0 = Z.s; });
sheet.addEventListener('gesturechange', e => { e.preventDefault(); if (!touch) zoomTo(g0 * e.scale, ...at(e.clientX, e.clientY)); });

// Fingers: pinch, pan while zoomed, double tap, and swipe sideways to turn the page
let touch = null, lastTap = 0;
const spanOf = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
sheet.addEventListener('touchstart', e => {
  const t = e.touches;
  if (t.length === 2) {
    e.preventDefault();
    const [mx, my] = at((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    touch = { pinch: true, d: spanOf(t), s: Z.s, ix: (mx - Z.x) / Z.s, iy: (my - Z.y) / Z.s };
  } else if (t.length === 1) touch = { x: t[0].clientX, y: t[0].clientY, zx: Z.x, zy: Z.y, dx: 0, dy: 0 };
}, { passive: false });
sheet.addEventListener('touchmove', e => {
  if (!touch) return;
  const t = e.touches;
  if (touch.pinch) {
    e.preventDefault(); if (t.length < 2) return;
    const [mx, my] = at((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    Z.s = clamp(touch.s * spanOf(t) / touch.d, 1, maxZ()); Z.x = mx - touch.ix * Z.s; Z.y = my - touch.iy * Z.s; paint(); return;
  }
  touch.dx = t[0].clientX - touch.x; touch.dy = t[0].clientY - touch.y;
  if (loose()) { e.preventDefault(); Z.x = touch.zx + touch.dx; Z.y = touch.zy + touch.dy; paint(); }
}, { passive: false });
sheet.addEventListener('touchend', e => {
  const t = touch; if (!t) return;
  if (e.touches.length) { if (t.pinch && e.touches.length === 1) touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, zx: Z.x, zy: Z.y, dx: 0, dy: 0, after: true }; return; }
  touch = null; if (t.pinch || t.after) return;
  if (Math.hypot(t.dx, t.dy) < 10) {
    if (e.timeStamp - lastTap < 320) { e.preventDefault(); lastTap = 0; Z.s > 1.01 ? fit() : zoomTo(2.4, ...at(t.x, t.y)); } else lastTap = e.timeStamp;
  } else if (Z.s <= 1.01 && Math.abs(t.dx) > 55 && Math.abs(t.dx) > Math.abs(t.dy) * 1.8) {
    const n = view + (t.dx < 0 ? 1 : -1); if (n >= 0 && n < views.length) turnTo(n);
  }
});
sheet.addEventListener('touchcancel', () => { touch = null; });

// The typed words. Written as text, never as HTML, so nothing in a transcription can break the page.
// A letter of several pages is one long read. Beside the photo, the photo follows along; on a phone, the words
// run straight on under the photo. Envelopes, and the back of a photograph, stay on their own.
const flows = () => cur.pages.length > 1 && view < cur.pages.length && !['envelope', 'photo'].includes(cur.type);
let typedFor = null, typedAt = 0; // the layout the words were set for, and where we last scrolled them to
function typed() {
  const box = $('typed');
  const text = t => seek ? marked(t, seek.words, 'hit') : [t];
  typedFor = small();
  const all = flows(), list = !all ? [view] : cur.pages.map((_, n) => n).filter(n => !small() || n >= view), seen = new Set();
  const parts = list.map(n => {
    const v = views[n], kids = [];
    kids.push(el('h3', { textContent: v.name }));
    if (!v.text) kids.push(el('p', { textContent: v.blank || 'Nothing is written here.' }));
    else for (const para of v.text.split(/\n\s*\n/)) {
      const p = el('p', null);
      for (const bit of para.split(/(\{\{.+?\}\}|\[\[.+?\]\]|\[illegible\]|\[censored\])/)) {
        if (bit.startsWith('{{')) p.appendChild(el('span', { className: 'note', textContent: `[Note: ${bit.slice(2, -2)}]` })); // ours, not the writer's
        else if (bit.startsWith('[[')) { seen.add('q'); p.appendChild(el('mark', null, ...text(bit.slice(2, -2)))); }
        else if (bit === '[illegible]' || bit === '[censored]') { seen.add(bit); p.appendChild(el('i', { textContent: bit })); }
        else add(p, text(bit));
      }
      kids.push(p);
    }
    const part = add(el('section', null), kids); part.dataset.view = n; return part;
  });
  const key = [seen.has('q') && 'A highlighted word is our best guess.', seen.has('[illegible]') && '[illegible] marks a word we could not read.', seen.has('[censored]') && '[censored] marks words that were cut out or blacked out.'].filter(Boolean);
  if (key.length) parts.push(el('p', { className: 'key', textContent: key.join(' ') }));
  fill(box, parts);
}
const sections = () => [...$('typed').querySelectorAll('section')];
function typedTo(n) { // beside the photo: bring the words of this page to the top
  const box = $('typed'), part = sections().find(q => +q.dataset.view === n), first = sections()[0];
  box.scrollTop = part && part !== first && !small() ? box.scrollTop + part.getBoundingClientRect().top - box.getBoundingClientRect().top - 18 : 0;
  typedAt = box.scrollTop;
}
$('typed').addEventListener('scroll', () => {
  const box = $('typed');
  if (!cur || small() || !flows() || Math.abs(box.scrollTop - typedAt) < 2) return; // ours, not the reader's
  typedAt = -9;
  const r = box.getBoundingClientRect(), line = r.top + r.height * .4, parts = sections();
  const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
  const part = end ? parts.at(-1) : parts.filter(q => q.getBoundingClientRect().top <= line).at(-1) || parts[0];
  if (+part.dataset.view !== view) photo(+part.dataset.view);
}, { passive: true });
// After a search: bring the word that was picked into view.
function toHit() {
  const hits = $('typed').querySelectorAll(`section[data-view="${seek?.view}"] .hit`), h = seek && hits[Math.min(seek.at, hits.length - 1)];
  if (!h) return;
  hits.forEach(x => x.classList.toggle('now', x === h));
  h.scrollIntoView({ block: 'center' }); typedAt = $('typed').scrollTop;
}
// The words are always there: beside the photo, or under it on a phone, where this button goes down to them.
$('rType').onclick = () => {
  $('typed').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' });
  $('typed').focus({ preventScroll: true });
  if (tip === SCROLL) setTimeout(() => { tried(SCROLL); guide(); }, 700);
};
// The guide keeps up with the page, and moves on once they have scrolled and stopped.
let rolling;
$('rMain').addEventListener('scroll', () => {
  if (!cur) return;
  if (tip === BACK || tip === FRONT) requestAnimationFrame(guide);
  if (tip !== SCROLL) return;
  clearTimeout(rolling);
  rolling = setTimeout(() => { if (cur && tip === SCROLL && $('rMain').scrollTop >= Math.max(8, Math.min(120, roll() - 2))) { tried(SCROLL); guide(); } }, 350);
}, { passive: true });
$('rPlace').onclick = () => { const w = $('rWhy'); w.hidden = !w.hidden; $('rPlace').setAttribute('aria-expanded', String(!w.hidden)); if (!small()) fit(); guide(); };
$('rClose').onclick = () => go(null);
// Reading on through the box: the letter you leave goes on the pile, and the one you turn to is on top of the box.
const step = d => {
  const it = items[cur.i + d], left = cur.id; if (!it) return;
  moving(260); if (d > 0) tried(NEXT);
  if (d > 0 && !pile.includes(left)) pile.push(left);
  pile = pile.filter(p => p !== it.id); save(); go(it.id);
};
$('rPrev').ariaLabel = 'Previous letter'; $('rNext').ariaLabel = 'Next letter';
$('rPrev').onclick = () => step(-1);
$('rNext').onclick = () => step(1);

/* ---------- Opening and closing ---------- */
const hash = () => { let h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch { /* odd link */ } return byId.has(h) ? h : null; };
let shownHash = null;
function setHash(id) {
  shownHash = id;
  try { if (id) location.hash = id; else history.replaceState(null, '', location.pathname + location.search); } catch { if (!id) location.hash = ''; }
}
addEventListener('hashchange', () => { const h = hash(); if (h !== shownHash) go(h); });

async function go(id, from, found = null) {
  const it = id && byId.get(id), turn = ++busy;
  skipAll();
  if (!it) { if (cur) { tried(CLOSE); closeReader(); } return; }
  const seekIt = () => { if (seek) { show(seek.view, true); toHit(); } };
  if (cur === it) { if (found) { seek = found; seekIt(); } return; }
  tried(OPEN); seek = found;
  if (cur) { // reading straight through: no envelope in between
    $('reader').style.opacity = ''; $('opener').hidden = true; cards.forEach(c => { c.style.opacity = ''; });
    setHash(id); setItem(it); $('rMain').scrollTop = 0; redraw(); seekIt();
    if (!calm.matches) simg.animate([{ opacity: 0, translate: '0 24px' }, {}], { duration: 260, easing: 'ease-out' });
    return;
  }
  const again = opened.has(id), c = cards.get(id);
  if (!from) {
    const seen = c.style.visibility !== 'hidden' && (inBox()[0] === it || pile.at(-1) === id);
    from = seen ? { x: it.x, y: it.y, w: it.cw * it.s, r: it.r } : { x: spots.box.x, y: spots.box.y, w: it.cw * .95, r: 0 };
  }
  setHash(id);
  $('reader').hidden = false; $('reader').style.opacity = 0; $('home').inert = true;
  setItem(it); $('rMain').scrollTop = 0; $('opener').hidden = calm.matches; guide(); // no tips while it opens
  c.style.opacity = 0;
  if (!calm.matches) await unwrap(it, from, again ? 1.5 : 1, () => turn !== busy);
  c.style.opacity = '';
  if (turn !== busy) return; // something else was picked meanwhile
  $('opener').hidden = true; fill($('opener'), []);
  $('reader').style.opacity = '';
  $('rClose').focus({ preventScroll: true }); seekIt(); guide();
}
function closeReader() {
  seek = null;
  const it = cur, r = simg.getBoundingClientRect(); cur = null; moving(460);
  save(); setHash(null);
  $('reader').hidden = true; $('reader').style.opacity = ''; $('home').inert = false; $('opener').hidden = true;
  document.documentElement.classList.add('still'); redraw(); void layer.offsetWidth; document.documentElement.classList.remove('still');
  const c = cards.get(it.id); c.style.opacity = '';
  if (returnTo !== null) { const y = returnTo; returnTo = null; spread(true); $('fanScroll').scrollTop = y; return; }
  const top = c.classList.contains('live'); // on top of the box or of the pile
  if (top && !calm.matches) { // the letter drops back to where it was
    const k = r.width / it.cw;
    c.style.zIndex = 250;
    c.animate([{ transform: `translate3d(${r.left + r.width / 2 - it.cw / 2}px,${clamp(r.top + r.height / 2, 0, innerHeight) - it.ch / 2}px,0) rotate(0deg) scale(${clamp(k, .5, 2.2)})`, opacity: .3 }, { opacity: 1, offset: .3 }, { transform: c.style.transform }],
      { duration: 460, easing: 'cubic-bezier(.3,.7,.3,1)' }).finished.then(place3, () => {});
  }
  (top ? c : cards.get(inBox()[0]?.id ?? pile.at(-1)))?.focus({ preventScroll: true });
}

/* ---------- The letter coming out of its envelope ----------
   Made from the real pictures. The flap is cut out of the photo of the back, so the paper that
   lifts is the real paper. Tap anywhere, or press any key, to skip to the end. */
let running = [], skipped = false;
const skipAll = () => { skipped = true; running.forEach(a => { try { a.finish(); } catch { /* done */ } }); running = []; };
$('opener').addEventListener('click', skipAll); // click, so the same tap cannot also press something underneath

async function unwrap(it, from, fast, stale) {
  const O = $('opener'), page = views[0], end = simg.getBoundingClientRect();
  fill(O, []); O.hidden = false; skipped = false; running = [];
  const pics = [page.small, it.front?.small, it.back?.small, it.empty?.small].filter(Boolean).map(s => { const i = new Image(); i.src = s; return i.decode().catch(() => {}); });
  const node = (cls, css, ...kids) => { const n = el('div', { className: cls }, ...kids); Object.assign(n.style, css); O.appendChild(n); return n; };
  const pic = src => el('img', { src, alt: '', draggable: false });
  const play = (n, frames, ms, o = {}) => {
    const a = n.animate(frames, { duration: ms / fast, easing: 'cubic-bezier(.4,.1,.25,1)', fill: 'both', ...o, delay: (o.delay || 0) / fast });
    running.push(a); if (skipped) a.finish(); return a.finished.catch(() => {});
  };
  const VW = innerWidth, VH = innerHeight, dim = node('dim', { zIndex: 0 });

  /* The page, built as panels hinged on its folds */
  const folds = it.folds ?? 2, cuts = it.foldAt ? [0, ...it.foldAt, 1] : [...Array(folds + 2)].map((_, k) => k / (folds + 1));
  const n = cuts.length - 1, tall = k => cuts[k + 1] - cuts[k];
  const across = !!it.foldAcross, span = across ? end.width : end.height; // folded side to side, or top to bottom
  const base = it.foldBase ?? (it.foldAt ? cuts.slice(1).reduce((b, _, k) => tall(k) > tall(b) ? k : b, 0) : n > 1 ? 1 : 0);
  const ph = span * tall(base), mid = (cuts[base] + cuts[base + 1]) / 2, out = it.foldOut ? -1 : 1; // folded toward us, or behind
  const letter = node('', { zIndex: 4, left: end.left + 'px', top: end.top + 'px', width: end.width + 'px', height: end.height + 'px', transformOrigin: across ? `${mid * 100}% 50%` : `50% ${mid * 100}%` });
  const panels = [...Array(n)].map((_, k) => {
    const p = el('div', { className: 'panel' }), i = pic(page.small), rev = el('div', { className: 'rev' });
    const at = cuts[k] * span - (k ? .5 : 0) + 'px', size = tall(k) * span + (n > 1 ? 1 : 0) + 'px', hinge = k < base ? '100%' : '0';
    Object.assign(p.style, across ? { left: at, right: 'auto', top: 0, width: size, height: '100%' } : { top: at, height: size }, { zIndex: k === base ? 1 : it.foldOut ? 0 : k + 2, transformOrigin: across ? `${hinge} 50%` : `50% ${hinge}` });
    Object.assign(i.style, across ? { left: -cuts[k] * span + 'px', top: 0, width: span + 'px', height: end.height + 'px' } : { top: -cuts[k] * span + 'px', height: span + 'px' });
    rev.style.backgroundColor = page.tone; rev.style.opacity = 0;
    add(p, [i, rev]); letter.appendChild(p); return { p, rev, k };
  });
  const ox = end.left + end.width * (across ? mid : .5), oy = end.top + end.height * (across ? .5 : mid);
  const turn = across ? a => `rotateY(${-a}deg)` : a => `rotateX(${a}deg)`;
  const move = (x, y, s, r = 0) => `translate(${x - ox}px,${y - oy}px) rotate(${r}deg) scale(${s})`;
  const persp = `perspective(${Math.round(end.height * 2.4)}px)`;
  const unfold = (ms, delay = 0) => Promise.all(panels.filter(q => q.k !== base).map(({ p, rev, k }, j) => {
    const a = (k < base ? -1 : 1) * out, o = { delay: delay + (k > base ? 0 : ms * .22) };
    play(rev, [{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0, offset: .5 }, { opacity: 0 }], ms, { ...o, easing: 'linear' });
    return play(p, [{ transform: `${persp} ${turn(a * 180)}` }, { transform: `${persp} ${turn(a * 90)}`, offset: .5 }, { transform: `${persp} ${turn(0)}` }], ms, { ...o, easing: 'linear' });
  }));

  if (!it.front) { // a loose sheet: lift it straight up
    const s = from.w / end.width, dy = it.fullSheet ? 0 : (.5 - mid) * end.height * s;
    if (it.fullSheet) panels.filter(q => q.k !== base).forEach(({ p, rev, k }) => { p.style.transform = `${persp} ${turn((k < base ? -1 : 1) * out * 180)}`; rev.style.opacity = 1; });
    letter.style.transform = move(from.x, from.y - dy, s, from.r);
    await Promise.race([Promise.all(pics), new Promise(r => setTimeout(r, 1200))]);
    if (stale()) return;
    play(dim, [{ opacity: 0 }, { opacity: 1 }], 520);
    await Promise.all([play(letter, [{ transform: letter.style.transform }, { transform: 'none' }], 640), it.fullSheet && unfold(620, 200)]);
    return reveal();
  }

  /* The envelope */
  const f = it.front, ar = f.h / f.w, Ew = Math.min(VW * .86, 620, VH * .36 / ar), Eh = Ew * ar;
  const X = VW / 2, Y = VH * .6, flap = it.opens === 'flap' && it.back;
  const env = { left: X - Ew / 2 + 'px', top: Y - Eh / 2 + 'px', width: Ew + 'px', height: Eh + 'px' };
  const shadow = node('rect', { ...env, zIndex: 1 });
  if (f.cut) shadow.style.boxShadow = 'none';
  const front = node(f.cut ? 'cut' : '', { ...env, zIndex: 6 }, pic(f.small));
  const start = `translate(${from.x - X}px,${from.y - Y}px) rotate(${from.r}deg) scale(${from.w / Ew})`;
  // folded letter, sized to fit inside the envelope
  const s0 = Math.min(Ew * .93 / end.width, Eh * .9 / ph);
  // where it starts: centred, or exactly as it lies behind the envelope's window
  const seen = it.empty && it.window?.letter, s1 = seen ? Ew * seen[2] / end.width : s0;
  let x1 = X, y1 = Y; const r1 = seen ? seen[3] : 0;
  if (seen) {
    const d = (mid - .5) * span * s1, t = (across ? r1 - 90 : r1) * Math.PI / 180;
    x1 = X + (seen[0] - .5) * Ew - Math.sin(t) * d; y1 = Y + (seen[1] - .5) * Eh + Math.cos(t) * d;
  }
  letter.style.transform = move(x1, y1, s1, r1); letter.style.visibility = 'hidden';
  panels.forEach(q => { if (q.k !== base) { q.p.style.transform = `${persp} ${turn((q.k < base ? -180 : 180) * out)}`; q.rev.style.opacity = 1; } });
  front.style.transform = shadow.style.transform = start;

  let back, inside, pocket, lid, lidIn, empty;
  if (seen) { // the same envelope with its window cut out, and the dark inside behind the letter
    const [wx, wy, ww, wh] = it.window.rect, g = .012;
    empty = node('cut', { ...env, zIndex: 6, visibility: 'hidden' }, pic(it.empty.small));
    inside = node('', { zIndex: 2, visibility: 'hidden', left: X - Ew / 2 + (wx - g) * Ew + 'px', top: Y - Eh / 2 + (wy - g) * Eh + 'px', width: (ww + 2 * g) * Ew + 'px', height: (wh + 2 * g) * Eh + 'px', backgroundColor: f.tone, backgroundImage: 'linear-gradient(160deg,#000a,#0005)' });
  }
  if (flap) {
    const d = clamp(it.flap?.depth ?? .56, .2, .95) * 100, e = Math.max(0, d - 6);
    const cut = it.flap?.shape === 'square' ? [[0, 0], [2, d], [98, d], [100, 0]] : [[0, 0], [45, e], [47.5, d - 1.4], [50, d], [52.5, d - 1.4], [55, e], [100, 0]];
    const poly = pts => `polygon(${pts.map(([x, y]) => `${x}% ${y}%`).join(',')})`;
    back = node('', { ...env, zIndex: 6, visibility: 'hidden' }, pic(it.back.small));
    const dark = { backgroundColor: it.back.tone, visibility: 'hidden' };
    inside = node('', { ...env, ...dark, zIndex: 2, backgroundImage: 'linear-gradient(#0008,#0003)' });
    pocket = node('', { ...env, zIndex: 5, visibility: 'hidden', clipPath: poly([...cut, [100, 100], [0, 100]]) }, pic(it.back.small));
    lid = node('', { ...env, zIndex: 6, visibility: 'hidden', transformOrigin: '50% 0', clipPath: poly(cut) }, pic(it.back.small));
    lidIn = node('', { ...env, ...dark, zIndex: 2, top: Y - Eh * 1.5 + 'px', transformOrigin: '50% 100%', backgroundImage: 'linear-gradient(#0000,#0004)', clipPath: poly(cut.map(([x, y]) => [x, 100 - y])) });
  }
  await Promise.race([Promise.all(pics), new Promise(r => setTimeout(r, 1500))]);
  if (stale()) return;

  /* 1. Up from the box, and over onto its back */
  play(dim, [{ opacity: 0 }, { opacity: .82 }], 600);
  const pv = `perspective(${Math.round(Ew * 2.6)}px)`;
  if (flap) {
    play(shadow, [{ transform: start }, { transform: 'none', opacity: 1, offset: .62 }, { transform: 'scaleX(.05)', opacity: .3, offset: .82 }, { transform: 'none', opacity: 1 }], 900, { easing: 'ease-in-out' });
    await play(front, [{ transform: start }, { transform: 'none' }], 540);
    await play(front, [{ transform: `${pv} rotateY(0deg)` }, { transform: `${pv} rotateY(90deg)` }], 190, { easing: 'ease-in' });
    if (stale()) return;
    front.style.visibility = 'hidden'; back.style.visibility = '';
    await play(back, [{ transform: `${pv} rotateY(-90deg)` }, { transform: `${pv} rotateY(0deg)` }], 210, { easing: 'ease-out' });
    if (stale()) return;
    /* 2. The flap lifts */
    for (const x of [inside, pocket, lid, letter]) x.style.visibility = '';
    back.style.visibility = 'hidden';
    await play(lid, [{ transform: `${pv} rotateX(0deg)` }, { transform: `${pv} rotateX(90deg)` }], 210, { easing: 'ease-in' });
    if (stale()) return;
    lid.style.visibility = 'hidden'; lidIn.style.visibility = '';
    await play(lidIn, [{ transform: `${pv} rotateX(-90deg)` }, { transform: `${pv} rotateX(0deg)` }], 200, { easing: 'ease-out' });
  } else {
    play(shadow, [{ transform: start }, { transform: 'none' }], 540);
    await play(front, [{ transform: start }, { transform: 'none' }], 540);
    letter.style.visibility = '';
    if (empty) { inside.style.visibility = empty.style.visibility = ''; front.style.visibility = 'hidden'; }
  }
  if (stale()) return;

  /* 3. The letter slides out */
  const parts = [shadow, front, empty, inside, pocket, lidIn].filter(Boolean);
  const side = it.opens === 'right' ? 1 : it.opens === 'left' ? -1 : 0;
  let lx = X, ly = y1;
  if (side) {
    const need = (Ew + end.width * s1) / 2 + 4;
    lx = X + side * need / 2;
    parts.forEach(p => play(p, [{ transform: 'none' }, { transform: `translateX(${-side * need / 2}px)` }], 620));
  } else ly = Y - (Eh + ph * (across ? s1 : s0)) / 2 - 4;
  await play(letter, [{ transform: move(x1, y1, s1, r1) }, { transform: move(lx, ly, s1, r1) }], side ? 620 : 460);
  if (stale()) return;

  /* 4. It unfolds and comes up to the reader while the envelope drops away */
  letter.style.zIndex = 8;
  const gone = side ? `translate(${-side * Ew * .9}px,${VH * .25}px) rotate(${-side * 8}deg)` : `translateY(${VH * .5}px) rotate(3deg)`;
  parts.forEach(p => play(p, [{ opacity: 1 }, { transform: gone, opacity: 0 }], 460, { easing: 'ease-in' }));
  play(dim, [{ opacity: .82 }, { opacity: 1 }], 500);
  await Promise.all([play(letter, [{ transform: move(lx, ly, s1, r1) }, { transform: 'none' }], 760), unfold(620, 60)]);
  return reveal();

  function reveal() {
    if (stale()) return;
    $('reader').style.opacity = '';
    if (skipped) return;
    // the page is already exactly in place, so only the words around it fade in
    const around = [$('rTop'), $('rBar'), $('pages'), $('rPlace'), $('typed')];
    around.forEach(x => x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240 }));
  }
}

/* ---------- Keyboard ---------- */
addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const k = e.key;
  if (!$('opener').hidden) { if (k !== 'Tab' && k !== 'Shift') { e.preventDefault(); skipAll(); } return; }
  if (!$('find').hidden) { if (k === 'Escape') closeFind(); else if (k === 'Enter' && document.activeElement === $('findBox')) { e.preventDefault(); $('found').querySelector('button')?.focus(); } return; }
  if (!$('menu').hidden) { if (k === 'Escape') closeMenu(); return; }
  if (!$('fan').hidden) { if (k === 'Escape') closeFan(); return; }
  if (k === 'Escape' && !cur && !$('guide').hidden) { tipTo(TIPS); return; }
  if (cur) {
    if (k === 'Escape') go(null);
    else if (k === 'ArrowRight' || k === 'ArrowLeft') { const n = view + (k === 'ArrowRight' ? 1 : -1); if (n >= 0 && n < views.length) turnTo(n); }
    else if (k === '+' || k === '=') zoomTo(Z.s * 1.5);
    else if (k === '-') zoomTo(Z.s / 1.5);
    else return;
    e.preventDefault(); return;
  }
  if (k === 'ArrowRight') { tried(DRAG); setAside(inBox()[0]?.id); }
  else if (k === 'ArrowLeft') bringBack(pile.at(-1));
  else if (k === 'Enter' && document.activeElement === document.body && inBox()[0]) go(inBox()[0].id);
  else return;
  e.preventDefault();
});
// Keep Tab inside whichever panel is open
for (const p of ['menu', 'find', 'fan', 'reader']) $(p).addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const f = [...$(p).querySelectorAll('button:not(:disabled),input,[tabindex="0"]')].filter(x => x.offsetParent);
  const a = f[0], z = f.at(-1), at = document.activeElement;
  if (e.shiftKey && at === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && at === z) { e.preventDefault(); a.focus(); }
});

/* ---------- Start ---------- */
document.title = BOX.title;
$('title').textContent = BOX.title;
$('box').src = BOX.box.image;
if (BOX.sampleNote && items.some(it => it.sample)) { $('sampleNote').textContent = BOX.sampleNote; $('sampleNote').hidden = false; }
document.documentElement.classList.add('still');
part('box', layout); part('caption', captions); part('timeline', buildList); part('timeline state', listState);
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('still')));
document.fonts?.ready.then(() => { layout(); guide(); });
const first = hash();
if (first) { // a link straight to one letter
  shownHash = first; $('reader').hidden = false; $('home').inert = true; setItem(byId.get(first)); guide();
}
let rt;
const relayout = () => { clearTimeout(rt); rt = setTimeout(() => {
  document.documentElement.classList.add('still'); layout(); captions(); if (cur) { if (typedFor !== small()) { typed(); typedTo(view); } fit(); } if (!$('fan').hidden) drawFan(); guide();
  void layer.offsetWidth; document.documentElement.classList.remove('still');
}, 60); };
addEventListener('resize', relayout);
new ResizeObserver(relayout).observe(stage);

// Adding ?check to the address lists the browser and anything that went wrong, for fixing problems from a screenshot.
if (/[?&]check\b/.test(location.search)) {
  const box = el('pre', { id: 'check' });
  report = () => { box.textContent = [navigator.userAgent, `${innerWidth}x${innerHeight}, ${items.length} letters, ${rows.size} in the timeline`, ...(faults.length ? faults : ['No problems found so far']), '(Tap this box to hide it)'].join('\n\n'); };
  box.onclick = () => { box.hidden = true; };
  document.body.appendChild(box); report(); addEventListener('click', () => setTimeout(report, 50));
}
})();
