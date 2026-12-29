import { RECESSO } from './recesso';

/** Pedido da Kim: o cliente vê o nosso prazo + 3 dias úteis (se a equipe atrasar um pouco, ele ainda recebe no prazo). */
export const FOLGA_CLIENTE_DIAS_UTEIS = 3;

export type AndamentoRow = { tipo: 'tarefa' | 'arte' | 'texto' | 'planejamento' | 'ajustes'; titulo: string; sub: string; due: string; n: number };
export type AndamentoItem = { emoji: string; titulo: string; sub: string; data: string | null };

const util = (ymd: string) => {
  const w = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  return w !== 0 && w !== 6 && !(ymd >= RECESSO.inicio && ymd < RECESSO.volta);
};
const mais1 = (ymd: string) => new Date(Date.parse(`${ymd}T12:00:00Z`) + 86400e3).toISOString().slice(0, 10);

/** Data que o cliente vê: o prazo interno + N dias úteis (sem fim de semana e sem o recesso). */
export function dataCliente(due: string, dias = FOLGA_CLIENTE_DIAS_UTEIS) {
  let d = due;
  for (let n = 0; n < dias;) { d = mais1(d); if (util(d)) n++; }
  return d;
}

const MESES_TIPO: Record<string, string> = { roteiro: 'Roteiros', copy: 'Textos', legenda: 'Legendas', texto: 'Calendário de conteúdo', stories: 'Stories' };
const FORMATO: Record<string, string> = { calendario: 'Calendário de conteúdo', feed: 'Arte', carrossel: 'Carrossel', capa_reels: 'Capa de reels', story: 'Stories', video: 'Vídeo' };

/** Emoji e rótulo pelo que é (Kim gostou dos emojis na prévia). A ordem importa: o primeiro que bater vale. */
const REGRAS: [RegExp, string, string][] = [
  [/identidade/, '🎨', 'Identidade visual'], [/site|landing|p[aá]gina/, '🌐', 'Site'], [/certificado/, '📜', 'Certificado'],
  [/planejamento|estrat[eé]g/, '🗺️', 'Planejamento'], [/anamnese|ficha/, '📋', 'Material'], [/kit|brinde|bolsa/, '🎁', 'Kit'],
  [/passaporte|aluna|forma[cç][aã]o/, '🎓', 'Formação'], [/whats|mensage|grupo/, '💬', 'Textos'], [/stories|story/, '📱', 'Stories'],
  [/reels|v[ií]deo|roteiro|grava/, '🎬', 'Vídeo'], [/carross|arte|post|capa/, '🖼️', 'Artes'], [/calend[aá]rio/, '🗓️', 'Calendário'],
  [/legenda|copy|texto/, '✍️', 'Textos'], [/apresenta|slide/, '📊', 'Apresentação'],
];
export function emojiDe(texto: string, tipo: AndamentoRow['tipo']): { emoji: string; rotulo: string } {
  if (tipo === 'ajustes') return { emoji: '✏️', rotulo: 'Ajustes' };
  const t = texto.toLowerCase();
  for (const [re, e, r] of REGRAS) if (re.test(t)) return { emoji: e, rotulo: r };
  return tipo === 'arte' ? { emoji: '🖼️', rotulo: 'Artes' } : tipo === 'texto' ? { emoji: '✍️', rotulo: 'Textos' } : tipo === 'planejamento' ? { emoji: '🗺️', rotulo: 'Planejamento' } : { emoji: '✨', rotulo: '' };
}

/** Título para o cliente: sem "⚠️ Prioridade ·" e sem o nome dele na frente; o prefixo de marca (ex.: LIPEDEMAPRO) vira o subtítulo. */
export function limparTitulo(titulo: string, cliente: string) {
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // separa por "·" e "|" e tira o que é interno: prioridade, urgente, multa, recados "NÃO…", emojis de alerta
  let partes = titulo.replace(/[⚠️🔴🟠🟡❗‼️]/gu, '').split(/\s+[·|]\s+|\s*\|\s*/).map((x) => x.trim()).filter(Boolean)
    .filter((x) => !/^(prioridade|urgente)$/i.test(x) && !/sujeitos? a multa/i.test(x));
  partes = partes.filter((x, i) => i === 0 || !/^n[aã]o\b/i.test(x));
  let marca = '';
  if (partes.length > 1) {
    const cab = partes[0];
    const cli = norm(cliente).replace(/^espaco\s+/, '');
    const c = norm(cab).replace(/^espaco\s+/, '');
    // nome do cliente (ou abreviado, ex.: "HI Saúde") na frente sai
    if (c === cli || cli.startsWith(c) || c.startsWith(cli)) partes = partes.slice(1);
    else if (/^[A-Z0-9®&\s]{3,}$/.test(cab)) { marca = cab; partes = partes.slice(1); }
  }
  // parênteses com recado para a equipe (ex.: "(usar o mockup da Brenda)") saem
  const t = (partes.join(' · ') || titulo).replace(/\s*\([^)]*\b(brenda|carol|duda|eduarda|renata|jo[aã]o|kim|kimberly|cintia|usar|pedir|interno)\b[^)]*\)/gi, '').trim();
  return { titulo: t.charAt(0).toUpperCase() + t.slice(1), marca };
}

export function montarAndamento(rows: AndamentoRow[], cliente: string, hoje: string, calendarios = true): AndamentoItem[] {
  // calendário de conteúdo só para quem tem os calendários liberados (Suzane)
  const ehCalendario = (r: AndamentoRow) => r.sub === 'calendario' || /^\s*(⚠️\s*)?(prioridade\s*·\s*)?calend[aá]rio de conte[uú]do/i.test(r.titulo);
  return rows.filter((r) => calendarios || !ehCalendario(r)).map((r) => {
    if (r.tipo === 'ajustes') {
      return { emoji: '✏️', titulo: 'Ajustes que você pediu nas publicações', sub: `${r.n} pedido${r.n > 1 ? 's' : ''} de ajuste`, data: r.due };
    }
    const base = r.titulo || (r.tipo === 'texto' ? MESES_TIPO[r.sub] ?? 'Textos' : r.tipo === 'planejamento' ? 'Planejamento' : 'Arte');
    const { titulo, marca } = limparTitulo(base, cliente);
    const { emoji, rotulo } = emojiDe(`${titulo} ${r.sub}`, r.tipo);
    const sub = marca || (r.tipo === 'arte' ? FORMATO[r.sub] ?? 'Artes' : r.tipo === 'texto' ? MESES_TIPO[r.sub] ?? 'Textos' : r.tipo === 'planejamento' ? 'Planejamento' : rotulo);
    return { emoji, titulo, sub, data: r.due };
  }).map((i) => {
    const d = i.data ? dataCliente(i.data) : null;
    // já passou da data do cliente: "Em finalização", sem data
    return { ...i, data: d && d >= hoje ? d : null };
  }).sort((a, b) => (a.data ?? '') .localeCompare(b.data ?? ''));
}
