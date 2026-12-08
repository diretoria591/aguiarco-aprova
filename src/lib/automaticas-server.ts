import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addMonths, monthName, todayYMD } from './format';
import { dayLabel } from './alteracoes';
import { writerName, type DepoisDesign } from './pedidos-roteiro';
import { teamMail } from './team-mail';
import { loadCarga } from './carga-server';
import type { Carga } from './carga';
import { AUTO_PADRAO_DESDE, cicloPadrao, planejar, type AutoCiclo, type AutoDemanda, type PlanoItem } from './automaticas';

type Prof = { id: string; name: string; nickname: string | null; delivery_days: number[] | null; owner: boolean | null };
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

/** Garante os ciclos da regra padrão dos próximos meses (a partir de março de 2027). */
export async function garantirCiclos(supabase: SupabaseClient, hoje = todayYMD()) {
  const mes = hoje.slice(0, 7);
  const refs = [1, 2, 3].map((k) => addMonths(mes, k)).filter((r) => r >= AUTO_PADRAO_DESDE);
  if (!refs.length) return;
  await supabase.from('auto_ciclos').upsert(refs.map(cicloPadrao), { onConflict: 'ref_month,periodo_ini', ignoreDuplicates: true });
}

export async function carregarBase(supabase: SupabaseClient) {
  const [autos, profs] = await Promise.all([
    supabase.from('auto_demandas').select('*'),
    supabase.from('profiles').select('id, name, nickname, delivery_days, owner'),
  ]);
  const pessoas = (profs.data ?? []) as Prof[];
  const dias = new Map(pessoas.map((p) => [p.id, p.delivery_days?.length ? p.delivery_days : [1, 2, 3, 4, 5]]));
  return { autos: (autos.data ?? []) as AutoDemanda[], pessoas, diasDe: (id: string) => dias.get(id) ?? [1, 2, 3, 4, 5] };
}

/** Cria as demandas de um ciclo (uma vez só). Volta quantas criou. */
export async function criarCiclo(supabase: SupabaseClient, ciclo: AutoCiclo, hoje = todayYMD()) {
  const { autos, pessoas, diasDe } = await carregarBase(supabase);
  const { data: cl } = await supabase.from('clients').select('id, name');
  const clientes = new Map(((cl ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const nome = new Map(pessoas.map((p) => [p.id, writerName(p)]));
  const dono = pessoas.find((p) => p.owner);
  const meus = autos.filter((a) => clientes.has(a.client_id));
  // o que cada pessoa já tem por dia (outras demandas e ciclos que já subiram)
  const carga = await loadCarga(supabase, [...meus.map((a) => a.profile_id ?? ''), ...meus.map((a) => a.designer_id ?? '')]).catch((): Carga => ({ max: {}, dias: {} }));
  const plano = planejar(ciclo, meus, diasDe, hoje > ciclo.sobe_em ? hoje : ciclo.sobe_em, (id) => carga.dias[id] ?? {});
  const mes = monthName(ciclo.ref_month).toLowerCase();
  const periodo = ciclo.fracao < 1 ? `${dm(ciclo.periodo_ini)} a ${dm(ciclo.periodo_fim)}` : mes;
  const rotPeriodo = ciclo.fracao < 1 ? `${dm(ciclo.periodo_ini)} a ${dm(ciclo.periodo_fim)}` : mes;
  const rows = plano.map((it: PlanoItem) => {
    const a = it.auto;
    const cal = a.tipo === 'calendario';
    const cli = clientes.get(a.client_id) ?? 'Cliente';
    const des = cal && a.designer_id && it.arte ? a.designer_id : null;
    const depois: DepoisDesign | null = des ? {
      profile_id: des, designer_name: nome.get(des) ?? 'Design', formatos: ['feed', 'carrossel'], publish_date: ciclo.periodo_ini,
      due_date: it.arte!, observacoes: `Artes do calendário de conteúdo de ${periodo}.`, design_id: null,
    } : null;
    const parte = it.partes > 1 ? ` · parte ${it.parte + 1} de ${it.partes}` : '';
    return {
      tipo: cal ? 'texto' : 'roteiro', client_id: a.client_id, profile_id: a.profile_id, assignee_name: nome.get(a.profile_id!) ?? '',
      quantidade: it.quantidade, ref_month: ciclo.ref_month, due_date: it.texto, parte: it.parte,
      nome: cal ? `Calendário de conteúdo (copies e textos) · ${periodo}` : `${it.quantidade} roteiros · ${rotPeriodo}${parte}`,
      briefing: [
        cal && ciclo.recado ? ciclo.recado : '',
        cal
          ? `Demanda automática do mês: criar as copies e os textos do calendário de conteúdo de ${cli} (${periodo}). Entregue com o link do Drive/Doc.${depois ? ` Ao entregar, vai sozinho para ${depois.designer_name} fazer as artes (prazo ${dm(depois.due_date)}).` : ''}`
          : `Demanda automática do mês: ${it.quantidade} roteiros de ${rotPeriodo} de ${a.nome || cli}${parte}.${it.partes > 1 ? ' Pode ser no mesmo documento das outras partes.' : ''}`,
      ].filter(Boolean).join('\n\n'),
      material: '', peer: false, created_by: dono?.id ?? null, created_by_name: dono?.name ?? 'Demanda automática',
      auto_id: a.id, ciclo_id: ciclo.id, ...(depois ? { depois } : {}),
    };
  });
  if (rows.length) {
    const { error } = await supabase.from('roteiro_pedidos').upsert(rows, { onConflict: 'auto_id,ciclo_id,parte', ignoreDuplicates: true });
    if (error) throw error;
  }
  await supabase.from('auto_ciclos').update({ criado_em: new Date().toISOString(), criado_n: rows.length }).eq('id', ciclo.id);
  // um e-mail por pessoa, com o resumo (e não um por demanda)
  const porPessoa = new Map<string, PlanoItem[]>();
  for (const it of plano) porPessoa.set(it.auto.profile_id!, [...(porPessoa.get(it.auto.profile_id!) ?? []), it]);
  await Promise.all([...porPessoa].map(([pid, its]) => {
    const cals = its.filter((i) => i.auto.tipo === 'calendario');
    const rots = its.filter((i) => i.auto.tipo !== 'calendario');
    const faixa = (l: PlanoItem[]) => { const d = l.map((i) => i.texto).sort(); return d[0] === d[d.length - 1] ? dm(d[0]) : `${dm(d[0])} a ${dm(d[d.length - 1])}`; };
    const partesTxt = [
      cals.length ? `${cals.length} calendário${cals.length > 1 ? 's' : ''} de conteúdo (${periodo}), prazos de ${faixa(cals)}` : '',
      rots.length ? `${rots.reduce((n, i) => n + i.quantidade, 0)} roteiros (${rotPeriodo}) em ${rots.length} parte${rots.length > 1 ? 's' : ''}, prazos de ${faixa(rots)}` : '',
    ].filter(Boolean);
    return teamMail(supabase, pid, {
      tag: 'DEMANDAS DO MÊS', subject: `Demandas automáticas de ${mes}: ${its.length}`,
      lead: `${cals.length && ciclo.recado ? `${ciclo.recado} ` : ''}Chegaram as demandas do mês: ${partesTxt.join(' e ')}.`,
      extra: [...its].sort((x, y) => x.texto.localeCompare(y.texto)).map((i) => `• ${dm(i.texto)} · ${i.auto.nome || clientes.get(i.auto.client_id)} · ${i.auto.tipo === 'calendario' ? 'calendário' : `${i.quantidade} roteiros${i.partes > 1 ? ` (parte ${i.parte + 1}/${i.partes})` : ''}`}`).join('\n'),
      button: 'Abrir Para eu fazer', path: '/dashboard/demandas?aba=fazer&prazo=tudo',
      foot: 'Os prazos já estão espalhados pelos seus dias de entrega. Os calendários, ao serem entregues com o link, vão sozinhos para a designer.',
      key: `auto-${ciclo.id}-${pid}`,
    }).catch(() => null);
  }));
  return rows.length;
}

/** Chamado a cada 10 minutos: sobe os ciclos que começam hoje (ou que ficaram para trás sem subir). */
export async function gerarAutomaticas(supabase: SupabaseClient) {
  const hoje = todayYMD();
  await garantirCiclos(supabase, hoje);
  // os que pedem revisão antes (esperar_ok) só sobem pelo botão "Subir agora"
  const { data } = await supabase.from('auto_ciclos').select('*').is('criado_em', null).eq('esperar_ok', false).lte('sobe_em', hoje).gte('texto_fim', hoje);
  const out: { ciclo: string; n: number }[] = [];
  for (const c of (data ?? []) as AutoCiclo[]) out.push({ ciclo: `${c.ref_month} ${c.periodo_ini}`, n: await criarCiclo(supabase, c, hoje) });
  return out;
}
