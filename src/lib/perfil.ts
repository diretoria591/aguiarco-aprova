/*
 * Alterações no perfil do cliente (foto, bio, link da bio, fixar post, destaques…) em qualquer rede.
 * A pessoa vai marcando o checklist e entrega; Kim/João (ou quem pediu) conferem antes de fechar.
 */

export type PerfilStatus = 'fazendo' | 'revisao' | 'concluido' | 'cancelado';
export type Midia = { url: string; path: string; name: string; type: string };
/** Item do checklist. No agendamento, cada item é um conteúdo completo (como no cadastro de conteúdo). */
export type PerfilItem = {
  tipo: string; detalhe: string; feito: boolean;
  formato?: string; quando?: string; legenda?: string; link?: string; obs?: string; midia?: Midia[];
  /** só o direcionamento: quem agenda procura os conteúdos (no link), faz legenda e capa e agenda. `obs` = o direcionamento */
  direcionamento?: boolean;
  /** quantos conteúdos (opcional, no direcionamento) */
  qtd?: number;
};

export const FORMATOS_AGENDA = [
  { key: 'post', label: 'Post (foto)' },
  { key: 'carrossel', label: 'Carrossel' },
  { key: 'video', label: 'Vídeo / Reels' },
  { key: 'story', label: 'Story' },
] as const;
export const formatoLabel = (k?: string) => FORMATOS_AGENDA.find((f) => f.key === k)?.label ?? '';

/** Limpa o item vindo do navegador (servidor). */
export function cleanItem(i: Partial<PerfilItem>, keepFeito = false): PerfilItem {
  const s = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
  const base: PerfilItem = { tipo: s(i.tipo, 40), detalhe: s(i.detalhe, 1000), feito: keepFeito ? !!i.feito : false };
  if (i.tipo !== 'agendar') return base;
  const formato = FORMATOS_AGENDA.some((f) => f.key === i.formato) ? i.formato : 'post';
  const midia = (Array.isArray(i.midia) ? i.midia : []).slice(0, 20)
    .filter((m) => m && /^https:\/\//.test(String(m.url)))
    .map((m) => ({ url: s(m.url, 1000), path: s(m.path, 500), name: s(m.name, 300), type: s(m.type, 100) }));
  const dir = !!i.direcionamento;
  const qtd = Math.max(0, Math.min(500, Math.floor(Number(i.qtd) || 0)));
  return {
    ...base, formato, quando: /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(String(i.quando ?? '')) ? String(i.quando) : '',
    legenda: formato === 'story' || dir ? '' : s(i.legenda, 5000), obs: s(i.obs, dir ? 5000 : 500), link: /^https?:\/\//.test(String(i.link ?? '')) ? s(i.link, 1000) : '', midia,
    ...(dir ? { direcionamento: true, ...(qtd ? { qtd } : {}) } : {}),
  };
}
/** Tem o que agendar? (arquivo, link ou descrição) */
export const itemTemConteudo = (i: PerfilItem) => (i.tipo === 'agendar' ? !!(i.midia?.length || i.link || i.obs) : !!i.detalhe);

export const REDES = ['Instagram', 'TikTok', 'Facebook', 'YouTube', 'LinkedIn'] as const;

export const TIPOS_PERFIL: { key: string; label: string; hint: string }[] = [
  { key: 'foto', label: 'Foto de perfil', hint: 'Ex.: a mesma foto do Instagram' },
  { key: 'bio', label: 'Biografia', hint: 'Ex.: a mesma bio do Instagram, ou o texto novo' },
  { key: 'link', label: 'Link da bio', hint: 'Ex.: https://… (link novo)' },
  { key: 'fixar', label: 'Fixar post', hint: 'Ex.: fixar o reels do dia 20' },
  { key: 'destaques', label: 'Destaques', hint: 'Ex.: trocar as capas dos destaques' },
  { key: 'nome', label: 'Nome / @', hint: 'Ex.: trocar o nome para…' },
  { key: 'outro', label: 'Outro', hint: 'O que precisa mudar' },
];
/** Pedido de agendamento: cada item é um conteúdo para agendar (link · quando). */
export const TIPO_AGENDAR = 'agendar';
export const tipoLabel = (k: string) => (k === TIPO_AGENDAR ? 'Agendar' : TIPOS_PERFIL.find((t) => t.key === k)?.label ?? k);
export const isAgendamento = (p: { itens?: { tipo: string }[] | null }) => !!p.itens?.length && p.itens.every((i) => i.tipo === TIPO_AGENDAR);
/** "Agendamento de conteúdo" ou "Alteração no perfil" */
export const perfilKind = (p: { itens?: { tipo: string }[] | null }) => (isAgendamento(p) ? 'Agendamento de conteúdo' : 'Alteração no perfil');

export interface PerfilPedido {
  /** nome que quem pediu deu (opcional) */
  nome?: string;
  id: string;
  client_id: string | null;
  client_name: string;
  redes: string[];
  itens: PerfilItem[];
  observacao: string;
  anexo_url: string;
  anexo_path: string;
  profile_id: string | null;
  assignee_name: string;
  due_date: string | null;
  status: PerfilStatus;
  entrega_note: string;
  back_note: string;
  delivered_at: string | null;
  done_at: string | null;
  done_by: string;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  clients?: { id: string; name: string; logo_url: string | null } | null;
}

export const perfilCliente = (p: Pick<PerfilPedido, 'client_name'> & { clients?: { name: string } | null }) =>
  p.clients?.name ?? (p.client_name.trim() || 'Cliente');

/** "Manuela Hugo · TikTok · foto de perfil e biografia" */
export function perfilTitle(p: Pick<PerfilPedido, 'client_name' | 'redes' | 'itens'> & { nome?: string | null; clients?: { name: string } | null }) {
  if (p.nome?.trim()) return [perfilCliente(p), p.nome.trim()].join(' · ');
  if (isAgendamento(p)) {
    const n = p.itens.length;
    const dir = p.itens.find((i) => i.direcionamento);
    if (dir && n === 1) {
      return [perfilCliente(p), (p.redes ?? []).join(', '), dir.qtd ? `agendar ${dir.qtd} conteúdo${dir.qtd > 1 ? 's' : ''} pelo direcionamento` : 'agendar pelo direcionamento'].filter(Boolean).join(' · ');
    }
    return [perfilCliente(p), (p.redes ?? []).join(', '), `agendar ${n} conteúdo${n > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
  }
  const what = [...new Set((p.itens ?? []).map((i) => tipoLabel(i.tipo).toLowerCase()))];
  const joined = what.length > 1 ? `${what.slice(0, -1).join(', ')} e ${what[what.length - 1]}` : what[0] ?? '';
  return [perfilCliente(p), (p.redes ?? []).join(', '), joined].filter(Boolean).join(' · ');
}
