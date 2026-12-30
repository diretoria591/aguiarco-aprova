import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { AdminShell, type ShellFeedbackMensal } from '@/components/admin/shell';
import { MeProvider } from '@/components/admin/me';
import { FotosProvider } from '@/components/admin/foto';
import { ConfigWarning } from '@/components/config-warning';
import { Wordmark } from '@/components/ui';
import { loadCobrar, loadCobrarReuniao } from '@/lib/cobrar-server';
import { loadMonthTasks } from '@/lib/month-tasks';
import { currentViewer } from '@/lib/auth';
import { loadPendingPautas } from '@/lib/pautas-pending';
import { loadEntregas } from '@/lib/entregas-server';
import { addMonths, currentMonth, firstName, todayYMD } from '@/lib/format';
import { loadAltCounts } from '@/lib/alteracoes-server';
import { ensureFixos, loadPedidoCounts } from '@/lib/pedidos-roteiro-server';
import { loadUnseenFeedback } from '@/lib/desempenho-server';
import { loadDesignCounts } from '@/lib/design-server';
import { loadPlanCounts } from '@/lib/planejamento-server';
import { loadBatePapo, loadCargaHoje, loadConcluidas, loadNaoLidas, loadParaResponder, loadSubiCounts, textoOrganizacao } from '@/lib/demandas-server';
import type { TeamRole } from '@/lib/types';
import { loadNumerosNovos } from '@/lib/numeros-aviso';
import { loadNovidades } from '@/lib/novidades-server';
import { loadRankingAviso, loadRankingDica } from '@/lib/ranking-server';
import { TOUR_ANTERIOR, TOUR_VERSAO, type TourInfo } from '@/components/admin/novidades-tour';
import { loadFeedbacks } from '@/lib/feedback-server';
import { agruparAgendar, loadRotina } from '@/lib/rotina-server';
import { quemAgenda, toAgendadores } from '@/lib/agenda-divisao';
import { loadEsperas } from '@/lib/espera-server';
import { tituloBoleto } from '@/lib/boletos';
import { EsperaProvider } from '@/components/admin/espera';
import { aindaNaoLibera } from '@/lib/agendar-janela';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  let supabase;
  try {
    supabase = await createClient();
  } catch (e) {
    return <ConfigWarning message={(e as Error).message} />;
  }

  const viewer = await currentViewer();
  if (!viewer) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect('/login');
    return (
      <div className="invalid">
        <div>
          <Wordmark style={{ fontSize: 26 }} />
          <h2 style={{ margin: '26px 0 8px' }}>Acesso <b>não liberado</b></h2>
          <p className="muted">Sua conta ainda não faz parte da equipe. Rode o <code>supabase/schema.sql</code> ou peça para alguém da equipe te adicionar.</p>
        </div>
      </div>
    );
  }
  const { real, view } = viewer;
  // só a dona escolhe "Ver como": lista da equipe para o seletor
  // quantos posts aprovados esperam agendamento (número na aba Agendamento)
  // demandas fixas: cria os pedidos de roteiro do mês (uma vez por mês, sem duplicar)
  // tudo de uma vez (cada busca é uma ida ao Supabase; em sequência, a página demorava)
  const [team, { data: fila }, { data: agsRows }] = await Promise.all([
    real.owner
      ? supabase.from('profiles').select('id,name,role').order('name').then((r) => (r.data ?? []) as { id: string; name: string; role: TeamRole | null }[])
      : Promise.resolve(null),
    supabase.from('posts').select('client_id, format, scheduled_date').eq('status', 'approved').is('scheduled_at', null).eq('is_roteiro', false),
    supabase.from('profiles').select('*').eq('does_scheduling', true),
    ensureFixos(supabase),
  ]);
  const ags = toAgendadores((agsRows ?? []) as Parameters<typeof toAgendadores>[0]);
  const soMinhas = !view.owner && !view.sections.includes('alteracoes') && ags.some((a) => a.id === view.id);
  const queueCount = ((fila ?? []) as { client_id: string | null; format: string; scheduled_date: string | null }[])
    .filter((p) => !aindaNaoLibera(p.scheduled_date) && (!soMinhas || quemAgenda(p, ags).includes(view.id))).length;
  const role = view.role;
  // quantos clientes estão para cobrar (número na aba Cobrar hoje); quem só agenda não vê a aba
  const [cobrarCount, tasks, pautas, entregas, altCounts, doer, rotCounts, feedback, designCounts, planCounts, subiCounts, naoLidas, perfilCounts, rotina] = await Promise.all([
    view.sections.includes('cobrar') ? Promise.all([loadCobrar(supabase), loadCobrarReuniao(supabase).catch(() => [])]).then(([r, e]) => r.items.length + e.length) : 0,
    loadMonthTasks(supabase, view.owner ? null : view.id),
    // pautas de sábado: lembrete na segunda para quem cuida da estratégia (aba Relatórios)
    view.sections.includes('relatorios') ? loadPendingPautas(supabase, view.owner ? null : view.id) : Promise.resolve([]),
    // termômetro no topo para quem acompanha entregas (ex.: João); a dona vê pela aba
    view.sections.includes('entregas') && !view.owner ? loadEntregas(supabase, view.id, currentMonth()) : Promise.resolve(null),
    // pedidos de alteração: para encaminhar/revisar (Kim e João) e a vez da pessoa
    loadAltCounts(supabase, view.id, view.sections.includes('alteracoes')).catch(() => ({ encaminhar: 0, revisar: 0, minhas: 0, lista: [] })),
    supabase.from('profiles').select('does_changes, tutorial_demandas_at, delivery_days, delivery_hours').eq('id', view.id).maybeSingle()
      .then((r) => (r.data ?? {}) as { does_changes?: boolean; tutorial_demandas_at?: string | null; delivery_days?: number[] | null; delivery_hours?: string | null }),
    // pedidos de texto: para escrever, recebidos de outra pessoa, para revisar e atrasados (Kim e João)
    loadPedidoCounts(supabase, view.id, view.sections.includes('alteracoes'), todayYMD()).catch(() => ({ escrever: 0, revisar: 0, recebidos: 0, atrasados: [], lista: [] })),
    // recado do mês (Desempenho) que a pessoa ainda não leu
    loadUnseenFeedback(supabase, view.id).catch(() => null),
    // artes: fila da designer, artes para a pessoa conferir e atrasadas (Kim e João)
    loadDesignCounts(supabase, view.id, view.owner || view.sections.includes('alteracoes'), todayYMD()),
    // planejamento estratégico: o que precisa da estrategista e atrasados (Kim e João)
    loadPlanCounts(supabase, view.id, view.owner || view.sections.includes('alteracoes'), todayYMD()),
    // demandas que a pessoa subiu (abertas e para conferir) e mensagens novas nas demandas
    loadSubiCounts(supabase, view.id),
    loadNaoLidas(supabase, view.id).catch(() => ({ map: {}, pediu: 0, faz: 0 })),
    // alterações no perfil: da pessoa (fazendo) e, para Kim e João, para conferir
    Promise.all([
      supabase.from('perfil_pedidos').select('id', { count: 'exact', head: true }).eq('profile_id', view.id).eq('status', 'fazendo'),
      supabase.from('perfil_pedidos').select('id', { count: 'exact', head: true }).eq('status', 'revisao'),
    ]).then(([a, b]) => ({ minhas: a.count ?? 0, conferir: b.count ?? 0 })).catch(() => ({ minhas: 0, conferir: 0 })),
    // rotina: relatórios do mês (estrategista) e posts para agendar (quem agenda)
    loadRotina(supabase, view.id).catch(() => ({ relatorios: [], agendar: [] })),
  ]);
  // tarefas abertas da pessoa (reuniões e eventos) e, para Kim e João, rascunhos de reunião para revisar
  const reviewerView = view.owner || view.sections.includes('alteracoes');
  const [tarefasN, reunioesPend, esperas, boletos] = await Promise.all([
    supabase.from('tarefas').select('id', { count: 'exact', head: true }).eq('profile_id', view.id).eq('status', 'fazendo').then((r) => r.count ?? 0, () => 0),
    // sugestões de demanda das reuniões: Kim e João veem todas; cada pessoa vê as das reuniões que o Gmail dela leu
    (() => {
      let q = supabase.from('reuniao_rascunhos').select('nota_id, reuniao_notas!inner(titulo, lido_por)').eq('status', 'pendente').limit(500);
      if (!reviewerView) q = q.eq('reuniao_notas.lido_por', view.id);
      return q.then((r) => {
        const m = new Map<string, { id: string; titulo: string; n: number }>();
        for (const x of (r.data ?? []) as { nota_id: string; reuniao_notas: { titulo: string } | { titulo: string }[] | null }[]) {
          const nota = Array.isArray(x.reuniao_notas) ? x.reuniao_notas[0] : x.reuniao_notas;
          const g = m.get(x.nota_id) ?? { id: x.nota_id, titulo: nota?.titulo || 'Reunião', n: 0 };
          g.n++; m.set(x.nota_id, g);
        }
        return [...m.values()];
      }, () => [] as { id: string; titulo: string; n: number }[]);
    })(),
    // demandas abertas da pessoa: botão "Aguardando retorno" e a pergunta diária "já teve retorno?"
    loadEsperas(supabase, view.id).catch(() => ({})),
    // boletos para pagar (só a Kim, na visão dela): número no menu e aviso no dia do vencimento
    real.owner && view.id === real.id
      ? supabase.from('boletos').select('assunto, valor, vencimento').eq('profile_id', real.id).is('pago_em', null)
        .then((r) => {
          const rows = (r.data ?? []) as { assunto: string; valor: number | null; vencimento: string | null }[];
          const hoje = todayYMD();
          return { abertos: rows.length, urgentes: rows.filter((b) => b.vencimento && b.vencimento <= hoje).map((b) => ({ titulo: tituloBoleto(b.assunto), valor: b.valor == null ? null : Number(b.valor), vencimento: b.vencimento! })) };
        }, () => null)
      : Promise.resolve(null),
  ]);
  const rascunhosN = reunioesPend.reduce((a, g) => a + g.n, 0);
  const entregasAlert = entregas && entregas.rows.length ? {
    atrasado: entregas.rows.filter((r) => r.status === 'atrasado').map((r) => r.name),
    atencao: entregas.rows.filter((r) => r.status === 'atencao').map((r) => r.name),
    acima: entregas.rows.filter((r) => r.status === 'acima').map((r) => r.name),
    total: entregas.rows.length,
  } : null;

  // o resto dos avisos: tudo ao mesmo tempo (antes era uma busca depois da outra)
  const revisa = view.sections.includes('alteracoes');
  const estrategista = !view.owner && view.sections.includes('relatorios');
  const proxMes = addMonths(currentMonth(), 1);
  const rankingIdsP = Promise.resolve(supabase.from('profiles').select('id').eq('ranking', true)
    .then((r) => ((r.data ?? []) as { id: string }[]).map((p) => p.id), () => [] as string[]));
  const conversasP = loadBatePapo(supabase, view.id).catch(() => []);
  // dica do dia no aviso do fechamento do ranking (até o último dia do mês)
  const rankingDicaP = rankingIdsP.then((ids) => (ids.includes(view.id) && todayYMD() <= '2026-12-31' ? loadRankingDica(supabase, view.id) : null)).catch(() => null);
  const [pontoTutorial, numerosNovos, lembretes, concluidas72, novidades0, conversas, responder, organizacao, rankingIds, radar, rankingAviso, bitrixAviso, tour, fotos, feedbacks, videosProntos, fbMensal, fbRevisar] = await Promise.all([
    // tutorial do Ponto: no primeiro acesso de quem bate ponto (não abre no "Ver como")
    view.id === real.id && !real.owner && real.sections.includes('ponto')
      ? supabase.from('profiles').select('tutorial_ponto_at').eq('id', real.id).maybeSingle()
        .then((r) => !r.error && !!r.data && !(r.data as { tutorial_ponto_at: string | null }).tutorial_ponto_at)
      : Promise.resolve(false),
    // números que a social media atualizou para os clientes da estrategista (aviso verde no topo)
    view.sections.includes('relatorios') && !view.owner
      ? loadNumerosNovos(supabase, view.id, view.name).catch(() => null) : Promise.resolve(null),
    // lembretes sazonais: no mês anterior, aviso no topo para quem planeja (ex.: em dezembro, o que vem em janeiro)
    view.sections.includes('lembretes') && !view.owner
      ? supabase.from('lembretes').select('title, theme').eq('ref_month', proxMes).order('sort_order')
        .then((r) => (r.data?.length ? { month: proxMes, items: r.data as { title: string; theme: string }[] } : null), () => null)
      : Promise.resolve(null),
    // Kim e João: na entrada, o que a equipe concluiu nas últimas 72 horas (em ordem), para nada passar sem ver
    reviewerView
      ? loadConcluidas(supabase, todayYMD(), new Date(Date.now() - 72 * 3600e3).toISOString())
        .then((r) => r.rows.slice(0, 60).map((x) => ({
          key: `${x.kind}:${x.id}`, quando: x.entregue!, quem: x.para, cliente: x.cliente, tipo: x.tipo, status: x.status, conferir: x.estado === 'conferir', auto: x.auto ?? null,
          titulo: x.title.startsWith(x.cliente) ? x.title.slice(x.cliente.length).replace(/^ · /, '') || x.title : x.title,
          href: x.kind === 'alteracao' ? '/dashboard/alteracoes' : `/dashboard/demandas?aba=fazer&abrir=${x.kind}:${x.id}`,
        })), () => [])
      : Promise.resolve([]),
    // sininho: novidades (Kim, João, estrategista) e a aba Bate-papo (mensagens nas demandas)
    loadNovidades(supabase, view.id, view.name, !!view.owner, revisa, estrategista).catch(() => null),
    conversasP,
    // aviso no topo: mensagens esperando resposta (some quando a pessoa abre a conversa)
    conversasP.then((c) => loadParaResponder(supabase, view.id, c)).catch(() => []),
    // lembrete cordial para quem está com atraso: quanto tem para entregar hoje (as de hoje + as atrasadas)
    view.owner ? Promise.resolve(null) : loadCargaHoje(supabase, view.id, todayYMD()).then(textoOrganizacao, () => null),
    // ranking: quem participa (o link no menu)
    rankingIdsP,
    // radar: avisos fixos (não são demanda) até a pessoa marcar como resolvido
    supabase.from('radar').select('id, titulo, detalhe, ciente_n, created_by_name, feito_label, repetir_dias, repetir_dia, repetir_mes_dia, aviso').eq('profile_id', view.id).eq('status', 'aberto')
      .lte('mostrar_em', todayYMD()).order('created_at')
      .then((r) => (r.data ?? []) as { id: string; titulo: string; detalhe: string; ciente_n: number; created_by_name: string; feito_label: string; repetir_dias: number | null; repetir_dia: number | null; repetir_mes_dia: number | null; aviso: boolean | null }[], () => []),
    // aviso do ranking no "Bom dia"
    rankingIdsP.then((ids) => (ids.includes(view.id) ? loadRankingAviso(supabase, view.id) : null)).catch(() => null),
    // uma vez só, em dezembro: lançar o que foi entregue pelo Bitrix
    rankingIdsP.then((ids) => ids.includes(view.id) && currentMonth() === '2026-12'
      && supabase.from('profiles').select('bitrix_ok_em').eq('id', view.id).maybeSingle()
        .then((r) => !r.error && !(r.data as { bitrix_ok_em: string | null } | null)?.bitrix_ok_em, () => false)),
    // mini tutorial das novidades (uma vez por pessoa; não abre no "Ver como")
    view.id === real.id ? (async (): Promise<TourInfo | null> => {
      const [{ data: me }, rots, autos, ids] = await Promise.all([
        supabase.from('profiles').select('tour_visto, writes_roteiros, does_design').eq('id', real.id).maybeSingle(),
        supabase.from('rotinas').select('tipo').eq('profile_id', real.id).eq('ativo', true),
        supabase.from('auto_demandas').select('id', { count: 'exact', head: true }).eq('profile_id', real.id),
        rankingIdsP,
      ]);
      const p = me as { tour_visto: string | null; writes_roteiros: boolean | null; does_design: boolean | null } | null;
      if (!p || p.tour_visto === TOUR_VERSAO) return null;
      const rotinas = [...new Set(((rots.data ?? []) as { tipo: string }[]).map((r) => r.tipo))];
      // já viu o tutorial de dezembro: só o que entrou depois
      if (p.tour_visto === TOUR_ANTERIOR) return { passos: ['conversa'], rotinas };
      const passos: TourInfo['passos'] = ['demandas', 'foto'];
      if (ids.includes(real.id)) passos.push('ranking');
      if (rotinas.length) passos.push('rotinas');
      if (p.writes_roteiros || (autos.count ?? 0) > 0) passos.push('textos');
      if (!real.owner) passos.push('semana');
      if (!real.owner && view.sections.includes('alteracoes')) passos.push('delegar');
      if (real.owner) passos.push('delegar', 'dona');
      passos.push('conversa');
      return { passos, rotinas };
    })().catch(() => null) : Promise.resolve(null),
    // fotos da equipe (cartões das demandas e topo)
    supabase.from('profiles').select('id, avatar_url').not('avatar_url', 'is', null)
      .then((r) => Object.fromEntries(((r.data ?? []) as { id: string; avatar_url: string | null }[]).filter((p) => p.avatar_url).map((p) => [p.id, p.avatar_url!])), () => ({} as Record<string, string>)),
    // feedback que os clientes deixaram no fim da área de aprovação (para quem está envolvido)
    loadFeedbacks(supabase, view.id).catch(() => []),
    // vídeos que a editora entregou e esperam a pessoa (enviar ao cliente ou subir a alteração): aviso no topo até resolver
    supabase.from('tarefas').select('id, titulo').eq('profile_id', view.id).eq('status', 'fazendo').not('editora_pedido_id', 'is', null)
      .order('created_at').limit(20)
      .then((r) => (r.data ?? []) as { id: string; titulo: string }[], () => [] as { id: string; titulo: string }[]),
    // feedback mensal da Kim que a pessoa ainda não marcou como lido
    supabase.from('feedback_mensal').select('id, titulo, detalhe, created_by_name, rodada, historico').eq('profile_id', view.id).eq('status', 'acompanhando')
      .is('ciente_em', null).order('created_at')
      .then((r) => (r.data ?? []) as ShellFeedbackMensal[], () => [] as ShellFeedbackMensal[]),
    // Kim (dona, na própria visão): feedbacks que chegaram na data de conferir se melhorou
    real.owner && view.id === real.id
      ? supabase.from('feedback_mensal').select('id, titulo, profile_id, profiles!feedback_mensal_profile_id_fkey(name, nickname)').eq('status', 'acompanhando')
        .lte('revisar_em', todayYMD()).order('revisar_em')
        .then((r) => ((r.data ?? []) as { id: string; titulo: string; profiles: { name: string; nickname: string | null } | { name: string; nickname: string | null }[] | null }[])
          .map((x) => { const p = Array.isArray(x.profiles) ? x.profiles[0] : x.profiles; return { id: x.id, titulo: x.titulo, quem: (p?.nickname || '').trim() || firstName(p?.name ?? '') || 'Equipe' }; }), () => [])
      : Promise.resolve([] as { id: string; titulo: string; quem: string }[]),
  ]);
  const novidades = novidades0 ? { ...novidades0, conversas } : conversas.length ? { items: [], visto: null, conversas } : null;
  // Kim e quem revisa (João) acompanham o ranking; as participantes veem o delas
  // revelação do prêmio: só quem disputa o ranking, a dona e o João (supervisão)
  const premioRanking: 'dona' | 'ranking' | 'joao' | null = real.owner ? 'dona' : rankingIds.includes(real.id) ? 'ranking' : real.id === 'b2c17413-3138-476b-a718-2633f423f5ec' ? 'joao' : null;
  const rankingNav = !!view.owner || view.sections.includes('alteracoes') || rankingIds.includes(view.id);

  return (
    <MeProvider me={{ id: real.id, name: real.name, email: real.email, role, owner: real.owner, sections: view.sections, viewingAs: view.id !== real.id ? { id: view.id, name: view.name } : undefined }}>
      <FotosProvider fotos={fotos}>
      <EsperaProvider esperas={esperas} today={todayYMD()}>
      <AdminShell lembretes={lembretes} reunioes={reunioesPend} reunioesNav={reviewerView || view.sections.includes('planejamento') || reunioesPend.length > 0} feedback={feedback} queueCount={queueCount} cobrarCount={cobrarCount} tasks={tasks} pautas={pautas} entregas={entregasAlert}
        alt={{
          ...altCounts, doesChanges: !!doer.does_changes, roteiros: rotCounts,
          // tutorial no primeiro acesso de quem faz alterações (não abre no "Ver como")
          tutorial: !!doer.does_changes && !doer.tutorial_demandas_at && view.id === real.id,
          days: doer.delivery_days ?? [1, 2, 3, 4, 5], hours: doer.delivery_hours ?? '',
        }}
        design={designCounts} plan={planCounts} pontoTutorial={pontoTutorial} numerosNovos={numerosNovos} feedbacks={feedbacks} novidades={novidades} concluidas72={concluidas72} rankingAviso={rankingAviso} radar={radar} responder={responder} organizacao={organizacao} rankingNav={rankingNav} premioRanking={premioRanking} rankingDica={await rankingDicaP} bitrixAviso={bitrixAviso} tour={tour} videosProntos={videosProntos} fbMensal={fbMensal} fbRevisar={fbRevisar} boletos={boletos}
        extra={{ subi: subiCounts, msgPediu: naoLidas.pediu, msgFaz: naoLidas.faz, perfilMinhas: perfilCounts.minhas, perfilConferir: perfilCounts.conferir, rotina: rotina.relatorios.length + agruparAgendar(rotina.agendar).length + tarefasN, reunioes: rascunhosN }}
        team={team?.map((t) => ({ id: t.id, name: t.name || 'Sem nome', role: t.role || 'team' })) ?? null}>{children}</AdminShell>
      </EsperaProvider>
      </FotosProvider>
    </MeProvider>
  );
}
