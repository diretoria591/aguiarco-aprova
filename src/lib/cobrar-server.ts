import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CONTACT_TYPES, buildCobrar,
  type CobrarClientRow, type CobrarContactRow, type CobrarPostRow,
} from './cobrar';

/** Lê do banco e monta a lista "Cobrar hoje". */
export async function loadCobrar(supabase: SupabaseClient) {
  // 30 dias: o suficiente para mostrar "última cobrança há X dias"
  const since = new Date(Date.now() - 30 * 86400e3).toISOString();
  const [clientsRes, postsRes, contactsRes] = await Promise.all([
    supabase.from('clients').select('id,name,contact_name,whatsapp,access_token,logo_url').order('name'),
    supabase.from('posts').select('id,client_id,title,sent_at,first_viewed_at,scheduled_date').eq('status', 'pending'),
    supabase.from('activity_logs').select('client_id,created_at,actor,type')
      .in('type', CONTACT_TYPES).gte('created_at', since),
  ]);
  const error = clientsRes.error ?? postsRes.error ?? contactsRes.error;
  const items = buildCobrar(
    (clientsRes.data ?? []) as CobrarClientRow[],
    (postsRes.data ?? []) as CobrarPostRow[],
    (contactsRes.data ?? []) as CobrarContactRow[],
  );
  return { items, error: error?.message ?? null };
}

/** Estrategista com relatório pronto e reunião com o cliente ainda não marcada (Cobrar hoje → equipe). */
export type CobrarReuniao = { profileId: string; nome: string; clientes: { client_id: string; cliente: string; mes: string; pronto: string | null; cobrado: string | null }[] };

/** Cobrada há pouco: sai da lista por esse tempo. */
export const REUNIAO_COOLDOWN_HOURS = 24;

export async function loadCobrarReuniao(supabase: SupabaseClient): Promise<CobrarReuniao[]> {
  const mes = new Date(Date.now() - 3 * 3600e3); // horário de Brasília, aproximado
  const atual = `${mes.getUTCFullYear()}-${String(mes.getUTCMonth() + 1).padStart(2, '0')}`;
  const [y, m] = atual.split('-').map(Number);
  const anterior = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const { data, error } = await supabase.from('relatorios')
    .select('client_id, ref_month, reviewed_at, reuniao_cobrada_em, clients(name, strategist_id)')
    .eq('ref_month', anterior).eq('status', 'pronto').is('reuniao_marcada_em', null);
  if (error || !data?.length) return [];
  type Row = { client_id: string; ref_month: string; reviewed_at: string | null; reuniao_cobrada_em: string | null; clients: { name: string; strategist_id: string | null } | { name: string; strategist_id: string | null }[] | null };
  const corte = new Date(Date.now() - REUNIAO_COOLDOWN_HOURS * 3600e3).toISOString();
  const rows = (data as Row[]).map((r) => ({ ...r, cli: Array.isArray(r.clients) ? r.clients[0] : r.clients }))
    .filter((r) => r.cli?.strategist_id && (!r.reuniao_cobrada_em || r.reuniao_cobrada_em < corte));
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => r.cli!.strategist_id!))];
  const { data: ps } = await supabase.from('profiles').select('id, name, nickname').in('id', ids);
  const nomes = new Map(((ps ?? []) as { id: string; name: string; nickname: string | null }[]).map((p) => [p.id, (p.nickname || '').trim() || p.name.split(' ')[0]]));
  const out = new Map<string, CobrarReuniao>();
  for (const r of rows) {
    const id = r.cli!.strategist_id!;
    const g = out.get(id) ?? { profileId: id, nome: nomes.get(id) ?? 'Estrategista', clientes: [] };
    g.clientes.push({ client_id: r.client_id, cliente: r.cli!.name, mes: r.ref_month, pronto: r.reviewed_at, cobrado: r.reuniao_cobrada_em });
    out.set(id, g);
  }
  return [...out.values()].map((g) => ({ ...g, clientes: g.clientes.sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR')) }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
