/*
 * Alterações no perfil do cliente (foto, bio, link da bio, fixar post, destaques…) em qualquer rede.
 * A pessoa vai marcando o checklist e entrega; Kim/João (ou quem pediu) conferem antes de fechar.
 */

export type PerfilStatus = 'fazendo' | 'revisao' | 'concluido' | 'cancelado';
export type PerfilItem = { tipo: string; detalhe: string; feito: boolean };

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
export function perfilTitle(p: Pick<PerfilPedido, 'client_name' | 'redes' | 'itens'> & { clients?: { name: string } | null }) {
  if (isAgendamento(p)) {
    const n = p.itens.length;
    return [perfilCliente(p), (p.redes ?? []).join(', '), `agendar ${n} conteúdo${n > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
  }
  const what = [...new Set((p.itens ?? []).map((i) => tipoLabel(i.tipo).toLowerCase()))];
  const joined = what.length > 1 ? `${what.slice(0, -1).join(', ')} e ${what[what.length - 1]}` : what[0] ?? '';
  return [perfilCliente(p), (p.redes ?? []).join(', '), joined].filter(Boolean).join(' · ');
}
