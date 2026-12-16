// Small helpers that every part of the website uses.
export const $ = (id) => document.getElementById(id);

export function el(tag, text, props = {}) {
  const node = Object.assign(document.createElement(tag), props);
  if (text !== undefined) node.textContent = text;
  return node;
}

let toastTimer;
export function toast(text, bad = false) {
  $('toast').textContent = text;
  $('toast').className = bad ? 'show bad' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').className = ''; }, 6000);
}
