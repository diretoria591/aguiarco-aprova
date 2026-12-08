/* Quem agenda cada post: stories → quem pega stories; cliente → quem tem o cliente; o resto → quem pega o resto. */

export type Agendador = { id: string; stories: boolean; resto: boolean; clientes: string[] };

type Row = { id: string; does_scheduling?: boolean | null; agenda_stories?: boolean | null; agenda_resto?: boolean | null; agenda_clientes?: string[] | null };
export const toAgendadores = (rows: Row[]): Agendador[] => rows.filter((p) => p.does_scheduling)
  .map((p) => ({ id: p.id, stories: !!p.agenda_stories, resto: !!p.agenda_resto, clientes: p.agenda_clientes ?? [] }));

/** Ids de quem deve agendar este post (todo mundo que agenda, se nenhuma regra serve). */
export function quemAgenda(post: { client_id: string | null; format?: string | null }, ags: Agendador[]): string[] {
  const pick = (f: (a: Agendador) => boolean) => ags.filter(f).map((a) => a.id);
  if (post.format === 'stories') { const s = pick((a) => a.stories); if (s.length) return s; }
  if (post.client_id) { const c = pick((a) => a.clientes.includes(post.client_id!)); if (c.length) return c; }
  const r = pick((a) => a.resto);
  return r.length ? r : ags.map((a) => a.id);
}
