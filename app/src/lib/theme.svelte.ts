// Darstellung: hell, dunkel oder wie das Gerät eingestellt ist (pro Gerät gemerkt)
import { Capacitor, SystemBars, SystemBarsStyle, registerPlugin } from '@capacitor/core';
const Leisten = registerPlugin<{ farbe(o: { farbe: string }): Promise<void> }>('Leisten');
/** CSS-Farbe → #rrggbb (Android versteht kein #fff, rgb() oder Farbnamen; beim Bauen wird #ffffff zu #fff verkürzt) */
function hex(css: string) {
  if (!css) return '';
  const el = document.createElement('i'); el.style.color = css; document.body.append(el);
  const m = getComputedStyle(el).color.match(/\d+/g); el.remove();
  return m && m.length >= 3 ? '#' + m.slice(0, 3).map(v => (+v).toString(16).padStart(2, '0')).join('') : '';
}
export const THEMES = { system:['Wie System', 'auto'], light:['Hell', 'sun'], dark:['Dunkel', 'moon'] } as const;
export type ThemeKey = keyof typeof THEMES;

let saved: ThemeKey = 'system';
try { const v = localStorage.getItem('agraropenTheme') as ThemeKey; if (v && v in THEMES) saved = v; } catch { }
export const theme = $state({ key:saved });

const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null;
export function applyTheme() {
  const t = theme.key === 'system' ? (mq?.matches ? 'light' : 'dark') : theme.key;
  document.documentElement.dataset.theme = t;
  // Handy-App: Uhr, Akku und Gestenleiste passend einfärben (hell auf dunkler App, dunkel auf heller)
  if (Capacitor.isNativePlatform()) {
    SystemBars.setStyle({ style:t === 'light' ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
    // Hintergrund hinter den Leisten wie Kopf- und Fußzeile der App (ältere WebViews zeichnen nicht bis an den Rand)
    const farbe = hex(getComputedStyle(document.documentElement).getPropertyValue('--top').trim());
    if (farbe) Leisten.farbe({ farbe }).catch(() => {});
  }
}
mq?.addEventListener('change', applyTheme);

export function setTheme(k: ThemeKey | 'next') {
  const keys = Object.keys(THEMES) as ThemeKey[];
  theme.key = k === 'next' ? keys[(keys.indexOf(theme.key) + 1) % keys.length] : k;
  try { localStorage.setItem('agraropenTheme', theme.key); } catch { }
  applyTheme();
}
