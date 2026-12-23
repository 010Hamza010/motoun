/* Decorative motion, kept apart from the app logic: reveal-on-scroll for
 * [data-reveal], and the star pop when a verse is saved. Nothing runs when
 * the system asks for reduced motion. */
(function () {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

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
