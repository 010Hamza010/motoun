/* Decorative motion, kept apart from the app logic: 3D tilt toward the
 * pointer on [data-tilt] elements (its value is the maximum angle in
 * degrees), reveal-on-scroll for [data-reveal], and the star pop when a verse
 * is saved. Nothing runs when the system asks for reduced motion, and tilt
 * only follows a mouse or trackpad, never a finger. */
(function () {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');

  // ------------------------------------------------------------------ tilt
  let current = null;
  let frame = 0;
  let last = null;

  function reset(el) {
    el.classList.remove('tilting');
    for (const p of ['--rx', '--ry']) el.style.removeProperty(p);
  }

  function apply() {
    frame = 0;
    const el = last.target instanceof Element ? last.target.closest('[data-tilt]') : null;
    if (current && current !== el) reset(current);
    current = el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (last.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (last.clientY - r.top) / r.height));
    const max = Number(el.dataset.tilt) || 6;
    el.style.setProperty('--rx', ((0.5 - y) * max).toFixed(2) + 'deg');
    el.style.setProperty('--ry', ((x - 0.5) * max).toFixed(2) + 'deg');
    el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
    el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    el.classList.add('tilting');
  }

  document.addEventListener('pointermove', (e) => {
    if (reduce.matches || !mouse.matches || e.pointerType !== 'mouse') return;
    last = e;
    if (!frame) frame = requestAnimationFrame(apply);
  }, { passive: true });
  document.addEventListener('pointerout', (e) => {
    if (!e.relatedTarget && current) {
      reset(current);
      current = null;
    }
  });

  // ---------------------------------------------------------------- reveal
  // Elements start hidden only once this script runs, so without it (or
  // without IntersectionObserver) everything simply shows.
  if (!reduce.matches && 'IntersectionObserver' in window) {
    const els = document.querySelectorAll('[data-reveal]');
    if (els.length) {
      document.documentElement.classList.add('reveal-on');
      const io = new IntersectionObserver((entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          en.target.classList.add('in');
          io.unobserve(en.target);
        }
      }, { rootMargin: '0px 0px -6% 0px' });
      els.forEach((el) => io.observe(el));
    }
  }

  // -------------------------------------------------------------- star pop
  document.addEventListener('click', (e) => {
    const btn = e.target instanceof Element && e.target.closest('#dialog-save');
    if (!btn || reduce.matches) return;
    btn.classList.remove('pop');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('pop');
  });
  document.addEventListener('animationend', (e) => {
    if (e.target instanceof Element && e.target.closest('.pop')) e.target.closest('.pop').classList.remove('pop');
  });
})();
