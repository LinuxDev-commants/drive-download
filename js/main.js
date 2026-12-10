/* Minecraft Patch — landing page interactions. */
(() => {
  'use strict';
  const root = document.documentElement;
  const cta = document.querySelector('.hero-actions .button-primary');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  root.classList.add('js-ready');
  if (reducedMotion) root.dataset.reducedMotion = 'true';
  if (!cta) return;
  const label = cta.querySelector('span');
  const originalLabel = label?.textContent?.trim() || 'UNDUH MINECRAFT PATCH';
  cta.addEventListener('click', () => {
    cta.setAttribute('aria-busy', 'true');
    if (label) label.textContent = 'MEMBUKA HALAMAN…';
  });
  window.addEventListener('pageshow', () => {
    cta.removeAttribute('aria-busy');
    if (label) label.textContent = originalLabel;
  });
})();
