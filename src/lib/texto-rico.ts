/*
 * Texto de recado/briefing com um pouco de formatação, sem editor:
 * - quebras de linha e parágrafos são mantidos (quem mostra usa white-space: pre-wrap)
 * - links viram clicáveis
 * - **assim** (botão "Grifar") ou *assim* (jeito do WhatsApp) fica grifado
 */

export type Pedaco = { t: 'txt' | 'grifo'; s: string } | { t: 'link'; url: string; resto: string };

const LINK = /(https?:\/\/[^\s<>"“”]+)/g;
const GRIFO = /\*\*([^*\n]+?)\*\*|\*([^*\s](?:[^*\n]*?[^*\s])?)\*/g;

export function pedacos(texto: string): Pedaco[] {
  const out: Pedaco[] = [];
  texto.split(LINK).forEach((p, i) => {
    if (i % 2 === 1) {
      const url = p.replace(/[.,;:!?)\]*]+$/, '');
      out.push({ t: 'link', url, resto: p.slice(url.length) });
      return;
    }
    let last = 0;
    for (const m of p.matchAll(GRIFO)) {
      if (m.index! > last) out.push({ t: 'txt', s: p.slice(last, m.index) });
      out.push({ t: 'grifo', s: m[1] ?? m[2] });
      last = m.index! + m[0].length;
    }
    if (last < p.length) out.push({ t: 'txt', s: p.slice(last) });
  });
  return out;
}

export const rotuloLink = (url: string) => (/drive\.google\.com|docs\.google\.com/.test(url) ? 'Abrir no Drive' : /\/dashboard\/post\/[0-9a-f-]{36}$/i.test(url) ? 'Ver o post' : url);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Mesmo texto para e-mail (HTML já escapado). Quem usa deve ter white-space:pre-wrap. */
export function textoRicoHtml(texto: string): string {
  return pedacos(texto.trim()).map((p) =>
    p.t === 'link' ? `<a href="${esc(p.url)}" style="color:#7A5A47;font-weight:600">${esc(rotuloLink(p.url))}</a>${esc(p.resto)}`
      : p.t === 'grifo' ? `<b style="background:#FFE58A;padding:0 2px;border-radius:3px">${esc(p.s)}</b>`
        : esc(p.s)).join('');
}
