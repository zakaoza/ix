// Small helpers that every part of the website uses.
export const $ = (id) => document.getElementById(id);

export function el(tag, text, props = {}) {
  const node = Object.assign(document.createElement(tag), props);
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Which small icon belongs to which text of a self. The icons are in icons.css. */
export const TEXT_ICONS = {
  name: 'tag', title: 'crown', story: 'book', likes: 'heart', dislikes: 'rain', avoid: 'moon', voice: 'bubble', catchphrase: 'star', opening: 'sunrise', answers: 'bell',
};

let toastTimer;
export function toast(text, bad = false) {
  $('toast').textContent = text;
  $('toast').className = bad ? 'show bad' : 'show';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').className = ''; }, 6000);
}
