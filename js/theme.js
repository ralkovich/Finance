// Тема, шрифт, жирність цифр і кольори категорій — налаштування цього пристрою.
import { state } from './store.js';
import { privacy } from './util.js';

export const FONTS = [
  { id: 'Verdana', label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { id: 'SF', label: 'Системний SF', stack: '-apple-system, system-ui, "Helvetica Neue", sans-serif' },
  { id: 'Inter', g: 'Inter' }, { id: 'Roboto', g: 'Roboto' }, { id: 'Open Sans', g: 'Open Sans' },
  { id: 'Montserrat', g: 'Montserrat' }, { id: 'Manrope', g: 'Manrope' }, { id: 'IBM Plex Sans', g: 'IBM Plex Sans' },
  { id: 'Rubik', g: 'Rubik' }, { id: 'Nunito', g: 'Nunito' }, { id: 'Golos Text', g: 'Golos Text' }, { id: 'Fira Sans', g: 'Fira Sans' },
].map(f => Object.assign({ label: f.id, stack: f.g ? "'" + f.g + "', sans-serif" : f.stack }, f));

export const fontById = id => FONTS.find(f => f.id === id) || FONTS[0];

/** Підвантажити шрифти Google (кешуються service worker'ом для офлайну). */
export function loadFonts(families) {
  const need = families.filter(Boolean).filter(f => !document.getElementById('gf-' + f.replace(/\s/g, '')));
  need.forEach(f => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.id = 'gf-' + f.replace(/\s/g, '');
    l.href = 'https://fonts.googleapis.com/css2?family=' + f.replace(/ /g, '+') + ':wght@400;600;700&display=swap';
    document.head.append(l);
  });
}

const mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

export function currentTheme() {
  const t = state.prefs.theme;
  if (t === 'light' || t === 'dark') return t;
  return mql && mql.matches ? 'light' : 'dark';
}

export function applyPrefs() {
  const p = state.prefs;
  const root = document.documentElement;
  const theme = currentTheme();
  root.dataset.theme = theme;
  const f = fontById(p.font);
  if (f.g) loadFonts([f.g]);
  root.style.setProperty('--ff', f.stack);
  root.style.setProperty('--nw', p.boldNums ? '700' : '400');
  root.style.setProperty('--cw', p.boldCur ? '700' : '400');
  privacy.on = !!p.hideAmounts;
  root.classList.toggle('masked', privacy.on);
  let meta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.append(meta); }
  meta.content = theme === 'light' ? '#F4F4F1' : '#000000';
}
if (mql && mql.addEventListener) mql.addEventListener('change', () => { if (!state.prefs.theme || state.prefs.theme === 'system') applyPrefs(); });

// ── кольори категорій ──
// [темна, світла]; перевірено на розрізнюваність (у т.ч. дальтонізм) для обох тем
export const PALETTE = {
  green: ['#0aac23', '#008a17'], blue: ['#338ced', '#257de0'], orange: ['#e76624', '#f47230'], aqua: ['#00a888', '#00b894'],
  violet: ['#9887ef', '#6a4ce2'], yellow: ['#d28e05', '#f2a600'], magenta: ['#e24d8b', '#ee7fac'], red: ['#eb6263', '#ec4647'],
  grey: ['#8E8E93', '#9A9A96'],
};
export const PALETTE_NAMES = { green: 'Зелений', blue: 'Синій', orange: 'Помаранчевий', aqua: 'Бірюзовий', violet: 'Фіолетовий', yellow: 'Жовтий', magenta: 'Рожевий', red: 'Червоний', grey: 'Сірий' };
export const REST_COLOR = () => (currentTheme() === 'light' ? '#D6D5D0' : '#48484A');
const DEFAULT_BY_NAME = {
  'Продукти харчування': 'green', 'Одяг і взуття': 'blue', 'Техніка': 'orange', 'Інше': 'aqua',
  "Здоров'я": 'violet', 'Здоровʼя': 'violet', 'Дім': 'yellow', 'Комунальні послуги': 'magenta', 'Подарунки': 'red',
};
export const colorKey = cat => (cat && (cat.color || (cat.kind === 'expense' && DEFAULT_BY_NAME[cat.name]))) || 'grey';
export function colorOf(cat) {
  const key = colorKey(cat);
  if (/^#[0-9a-f]{6}$/i.test(key)) return key;
  return (PALETTE[key] || PALETTE.grey)[currentTheme() === 'light' ? 1 : 0];
}
export const swatch = key => (PALETTE[key] || PALETTE.grey)[currentTheme() === 'light' ? 1 : 0];
