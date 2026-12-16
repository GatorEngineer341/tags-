/* Colour themes for the app and the finder page.
   To change the finder page's colour on your site (what people see when they scan a tag),
   set TAG_THEME_DEFAULT to one of the names below. */
const TAG_THEME_DEFAULT = 'yellow';

const TAG_THEMES = {
  yellow:  { name: 'Airport yellow', sign: '#ffc629', ink: '#141414', strap: '#ffc629' },
  leather: { name: 'Cognac leather', sign: '#8a4b2a', ink: '#fff8f0', strap: '#b5753f' },
  red:     { name: 'Boarding-pass red', sign: '#c8102e', ink: '#ffffff', strap: '#c8102e' },
  blue:    { name: 'Sky blue', sign: '#1d5fd1', ink: '#ffffff', strap: '#3b7be8' },
  mono:    { name: 'Black and white', sign: '#141414', ink: '#ffffff', strap: '#2a2a2a', focus: '#8a8a8a' },
};

function applyTagTheme(id) {
  const t = TAG_THEMES[id] || TAG_THEMES[TAG_THEME_DEFAULT];
  const r = document.documentElement.style;
  r.setProperty('--sign', t.sign);
  r.setProperty('--signink', t.ink);
  r.setProperty('--focus', t.focus || t.sign);   // a black focus ring would vanish in dark mode
  return t;
}
