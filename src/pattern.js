/* An eight-pointed star pattern behind the framed heroes ([data-pattern]:
 * the landing page, each matn's title page and the doc page),
 * drawn in gold line by line, outward from the middle, the first time the
 * hero is seen; then it rests. With reduced motion it is simply there.
 * Plain SVG: no library, and nothing runs once it is drawn. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const pt = (cx, cy, r, a) => (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1);

  // The star outline: two overlapping squares (the khatam), 16 vertices
  // alternating between the points (R) and the notches between them.
  function star(cx, cy, R) {
    const notch = R * Math.cos(Math.PI / 4) / Math.cos(Math.PI / 8);
    let d = '';
    for (let k = 0; k < 16; k++) d += (k ? 'L' : 'M') + pt(cx, cy, k % 2 ? notch : R, (k * Math.PI) / 8);
    return d + 'Z';
  }

  // A small octagon at the star's heart.
  function octagon(cx, cy, r) {
    let d = '';
    for (let k = 0; k < 8; k++) d += (k ? 'L' : 'M') + pt(cx, cy, r, Math.PI / 8 + (k * Math.PI) / 4);
    return d + 'Z';
  }

  function draw(host, animate) {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return false;
    const old = host.querySelector(':scope > .pattern');
    if (old) old.remove();
    host.dataset.size = w + 'x' + h;
    // Stars on a square grid, points touching left/right and up/down, which
    // leaves the cross shapes between them.
    const s = w < 500 ? 46 : 58;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'pattern' + (animate ? ' drawing' : ''));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    const cx = w / 2;
    const cy = h / 2;
    const far = Math.hypot(cx, cy);
    const cols = Math.ceil(cx / s) + 1;
    const rows = Math.ceil(cy / s) + 1;
    for (let i = -cols; i <= cols; i++) {
      for (let j = -rows; j <= rows; j++) {
        const x = cx + i * s;
        const y = cy + j * s;
        const g = document.createElementNS(NS, 'g');
        // Outward from the middle: each star starts by its distance.
        g.style.setProperty('--d', ((Math.hypot(x - cx, y - cy) / far) * 1.4).toFixed(2) + 's');
        for (const d of [star(x, y, s / 2), octagon(x, y, s * 0.17)]) {
          const p = document.createElementNS(NS, 'path');
          p.setAttribute('d', d);
          p.setAttribute('pathLength', '1');
          g.appendChild(p);
        }
        svg.appendChild(g);
      }
    }
    host.prepend(svg);
    return true;
  }

  const hosts = document.querySelectorAll('[data-pattern]');
  if (!hosts.length) return;

  // Draw each hero the first time it is on screen (the app's landing page
  // may be hidden at load), animated unless motion is reduced.
  const drawn = new Set();
  const show = (host) => {
    if (!drawn.has(host) && draw(host, !reduce.matches)) drawn.add(host);
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) show(en.target);
    });
    hosts.forEach((h) => io.observe(h));
  } else hosts.forEach(show);

  // A new size (the window, or another matn's title in the same hero)
  // redraws at once, without the animation.
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver((entries) => {
      for (const en of entries) {
        const h = en.target;
        if (drawn.has(h) && h.clientWidth && h.dataset.size !== h.clientWidth + 'x' + h.clientHeight) draw(h, false);
      }
    });
    hosts.forEach((h) => ro.observe(h));
  }
})();
