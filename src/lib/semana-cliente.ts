/* Relatório da semana para o cliente (sexta, pelo WhatsApp): o que foi feito e os próximos passos. */
import { addDays } from './alteracoes';

export type SemanaPost = { label: string; scheduled: boolean; ajustado: boolean };
export type SemanaAjuste = { label: string; pedido: string };
export type SemanaDados = {
  aprovados: SemanaPost[];
  enviados: string[];
  ajustando: SemanaAjuste[];
  /** produção concluída na semana (textos, artes, tarefas, itens de reunião) */
  feitos: string[];
  destaques: boolean;
  videos: number;
  /** o que está em produção e fica pronto na semana seguinte */
  proxima: string[];
  /** quantos conteúdos estão esperando o cliente aprovar */
  esperando: number;
};

/** Segunda e domingo da semana de `ymd`. */
export function semanaDe(ymd: string): [string, string] {
  const dow = (new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = segunda
  const seg = addDays(ymd, -dow);
  return [seg, addDays(seg, 6)];
}

export const dm = (ymd: string | null | undefined) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}` : '');
const joinPt = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

/* Formato → plural e gênero (para "os Reels 06/12 e 08/12 e a Arte 25/12"). */
const FMT: Record<string, { pl: string; f: boolean }> = {
  Reels: { pl: 'Reels', f: false }, Carrossel: { pl: 'Carrosséis', f: false }, Arte: { pl: 'Artes', f: true }, Foto: { pl: 'Fotos', f: true },
  'Vídeo': { pl: 'Vídeos', f: false }, Stories: { pl: 'Stories', f: false }, Destaque: { pl: 'Destaques', f: false }, Texto: { pl: 'Textos', f: false },
};
const RE = /^(\S+) (\d\d\/\d\d)$/;
type Grupo = { txt: string; f: boolean; pl: boolean };
/** Junta por formato mantendo a ordem: "os Reels 06/12, 08/12 e 10/12", "o Carrossel 16/12", "o Comunicado de recesso". */
function grupos(labels: string[]): Grupo[] {
  const out: (Grupo & { fmt?: string; datas?: string[] })[] = [];
  for (const l of labels) {
    const m = RE.exec(l);
    if (m && FMT[m[1]]) {
      const g = out.find((x) => x.fmt === m[1]);
      if (g) { g.datas!.push(m[2]); continue; }
      out.push({ fmt: m[1], datas: [m[2]], txt: '', f: FMT[m[1]].f, pl: false });
    } else out.push({ txt: l, f: false, pl: false });
  }
  return out.map((g) => g.fmt ? { txt: `${g.datas!.length > 1 ? FMT[g.fmt].pl : g.fmt} ${joinPt(g.datas!)}`, f: g.f, pl: g.datas!.length > 1 } : g);
}
const art = (g: Grupo) => (g.f ? (g.pl ? 'as' : 'a') : (g.pl ? 'os' : 'o'));
const em = (g: Grupo) => (g.f ? (g.pl ? 'nas' : 'na') : (g.pl ? 'nos' : 'no'));
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "Copy do post" → "copy do post" no meio da frase (siglas ficam). */
const min = (t: string) => (/^[A-ZÀ-Ý][a-zà-ÿ]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
/** "os Reels 06/12 e 08/12 e o Carrossel 16/12" + se o conjunto é plural. */
function lista(labels: string[]) {
  const gs = grupos(labels);
  return { txt: joinPt(gs.map((g) => `${art(g)} ${g.txt}`)), pl: gs.length > 1 || gs.some((g) => g.pl) };
}

/** Texto pronto para colar no WhatsApp, no formato da Kim. */
export function textoSemana(d: SemanaDados): string {
  const blocos: string[] = [];

  // conteúdos
  const c: string[] = [];
  if (d.aprovados.length) {
    const l = lista(d.aprovados.map((p) => p.label));
    const ag = d.aprovados.every((p) => p.scheduled);
    c.push(`${cap(l.txt)} ${l.pl ? 'foram aprovados' : 'foi aprovado'}${ag ? ` e já ${l.pl ? 'estão agendados' : 'está agendado'}` : ''}.`);
    const aj = d.aprovados.filter((p) => p.ajustado);
    if (aj.length) { const a = lista(aj.map((p) => p.label)); c.push(`${cap(a.txt)} ${a.pl ? 'foram ajustados' : 'foi ajustado'} conforme o seu pedido antes da aprovação.`); }
  }
  if (d.enviados.length) c.push(`Enviamos para a sua aprovação ${lista(d.enviados).txt}.`);
  if (d.ajustando.length) {
    c.push(`Estamos finalizando os ajustes que você pediu ${joinPt(d.ajustando.map((a) => { const g = grupos([a.label])[0]; return `${em(g)} ${g.txt}${a.pedido ? ` (${a.pedido})` : ''}`; }))}.`);
  }
  if (d.feitos.length) c.push(`Também finalizamos: ${joinPt(d.feitos.map(min))}.`);
  if (d.destaques) c.push('Os seus destaques foram atualizados.');
  if (c.length) blocos.push(`✨ Conteúdos:\n${c.join(' ')}`);

  if (d.videos) blocos.push(`✨ Vídeos:\n${d.videos === 1 ? '1 vídeo editado ficou pronto' : `${d.videos} vídeos editados ficaram prontos`} nesta semana e já ${d.videos === 1 ? 'entrou' : 'entraram'} no seu calendário de conteúdos.`);

  if (d.proxima.length) blocos.push(`✨ Próxima semana:\nNa nossa lista de produção para a semana que vem: ${joinPt(d.proxima.map(min))}.`);

  const precisa: string[] = [];
  if (d.esperando) precisa.push(`A aprovação ${d.esperando === 1 ? 'do conteúdo que está' : `dos ${d.esperando} conteúdos que estão`} esperando por você no Aguiar&Co Aprova.`);
  if (d.ajustando.length) precisa.push('A aprovação dos conteúdos ajustados, assim que enviarmos no Aguiar&Co Aprova.');
  if (precisa.length) blocos.push(`✨ Precisamos de você:\n${precisa.join(' ')}`);

  return ['Passando para compartilhar com você o nosso panorama da semana e os próximos passos por aqui:', ...blocos, 'Um excelente final de semana! 🤍'].join('\n\n');
}
