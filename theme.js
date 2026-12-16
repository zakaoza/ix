// The light and dark switch. It runs before the page is drawn, so a dark page never flashes white.
(() => {
  const root = document.documentElement;
  let dark = false;
  try { dark = localStorage.getItem('ix-theme') === 'dark'; } catch { /* Saving is switched off. */ }
  const wear = () => { root.dataset.theme = dark ? 'dark' : 'light'; };
  wear();
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme');
    button.setAttribute('aria-checked', dark);
    button.addEventListener('click', () => {
      dark = !dark;
      wear();
      button.setAttribute('aria-checked', dark);
      try { localStorage.setItem('ix-theme', dark ? 'dark' : 'light'); } catch { /* It works until the page is closed. */ }
    });
  });
})();
