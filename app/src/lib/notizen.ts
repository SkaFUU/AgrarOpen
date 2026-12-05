/**
 * Release-Notizen (Markdown aus dem GitHub-Release) für das Update-Fenster: nur einfache Formatierung –
 * Überschrift (#, ##, ###), Liste (- oder *), **fett** und [Text](https://…). Zuerst wird alles escaped,
 * erst dann formatiert: HTML aus den Notizen kommt nie durch. Links nur mit http(s), immer target="_blank"
 * (App und Programm öffnen sie über das System, siehe App.svelte).
 */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function zeile(s: string): string {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    // Adresse ist schon escaped (&amp; usw.) – darf in href so stehen; nur http(s), keine Anführungszeichen (die sind jetzt &quot;)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

export function notizenHtml(md: string | undefined | null): string {
  if (!md) return '';
  const aus: string[] = [];
  let liste = false, absatz: string[] = [];
  const absatzEnde = () => { if (absatz.length) { aus.push('<p>' + absatz.join(' ') + '</p>'); absatz = []; } };
  const listeEnde = () => { if (liste) { aus.push('</ul>'); liste = false; } };
  for (const roh of md.replace(/\r\n?/g, '\n').split('\n')) {
    const z = roh.trim();
    let m: RegExpExecArray | null;
    if (!z) { absatzEnde(); listeEnde(); continue; }
    if ((m = /^#{1,6}\s+(.*)$/.exec(z))) { absatzEnde(); listeEnde(); aus.push('<p class="nh"><b>' + zeile(m[1]) + '</b></p>'); continue; }
    if ((m = /^[-*]\s+(.*)$/.exec(z))) { absatzEnde(); if (!liste) { aus.push('<ul>'); liste = true; } aus.push('<li>' + zeile(m[1]) + '</li>'); continue; }
    // eine Zeile nur aus **fett**: wie eine Überschrift
    if (/^\*\*[^*]+\*\*$/.test(z)) { absatzEnde(); listeEnde(); aus.push('<p class="nh">' + zeile(z) + '</p>'); continue; }
    listeEnde(); absatz.push(zeile(z));
  }
  absatzEnde(); listeEnde();
  return aus.join('');
}
