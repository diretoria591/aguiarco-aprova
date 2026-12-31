'use client';

import { PONTOS } from '@/lib/ranking';
/** Recado vermelho do radar parado: a partir da volta do recesso (pedido da Kim, 31/12). */
const RECADO_RADAR_DESDE = '2027-01-11';
import { EsperaBanner } from '@/components/admin/espera';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { firstName, fmtAgo, greet, monthName } from '@/lib/format';
import { Linkify } from '@/components/linkify';
import { Icon } from '@/components/icon';
import { useMe } from './me';
import { SECTIONS } from '@/lib/sections';
import { DemandasTutorial } from './demandas-tutorial';
import { Sino } from './novidades';
import { FotoPerfil, useFotos } from './foto';
import { RankingBanner } from './ranking-banner';
import { BitrixAviso } from './bitrix-aviso';
import { NovidadesTour, type TourInfo } from './novidades-tour';
import { PremioRevelacao } from './premio-revelacao';
import { AnoNovoAviso } from './ano-novo-aviso';
import type { RankingAviso, RankingDica } from '@/lib/ranking-server';
import type { Novidades } from '@/lib/novidades-server';
import { PontoTutorial } from './ponto-tutorial';
import { addDays, dayLabel } from '@/lib/alteracoes';
import { todayYMD } from '@/lib/format';
import { markFeedbackSeen } from '@/app/dashboard/desempenho/actions';
import { radarMarcar } from '@/app/dashboard/radar-actions';
import { fbCiente } from '@/app/dashboard/feedback-mensal-actions';
import { resolverConversa } from '@/app/dashboard/subi/actions';

/** Tarefas do começo do mês (vêm de lib/month-tasks, no servidor). */
export type ShellTasks = { day: number; month: string; numbersMissing: number; reportsTotal: number; reportsReady: number } | null;

export type TeamOption = { id: string; name: string; role: string };
const ROLE_LABEL: Record<string, string> = { admin: 'administração', scheduler: 'social media', team: 'equipe' };
const VIEW_AS_COOKIE = 'aprova_ver_como';
const links0 = SECTIONS.map((x) => ({ key: x.key as string, href: x.href as string, label: x.label as string }));
/** Caminho das páginas visitadas nesta aba, para a setinha de voltar saber se dá para voltar dentro do Aprova. */
const NAV_STACK = 'aprova_nav';

/** Para onde a setinha leva quando não há página anterior no Aprova (ex.: abriu um link direto). */
function parentOf(path: string, home: string) {
  if (path.startsWith('/dashboard/clientes')) return '/dashboard';
  const parts = path.split('/').filter(Boolean);
  if (parts.length > 2) return '/' + parts.slice(0, -1).join('/');
  return home;
}

export type ShellPauta = { id: string; client_id: string; name: string; ref_month: string; doc_url: string; sent_at: string };

export type ShellEntregas = { atrasado: string[]; atencao: string[]; acima: string[]; total: number } | null;

/** Pedidos de alteração: para encaminhar/revisar (Kim e João) e a vez da pessoa (Minhas demandas). */
export type ShellAlt = {
  encaminhar: number; revisar: number; minhas: number; doesChanges: boolean; tutorial?: boolean; days?: number[]; hours?: string;
  /** demandas da pessoa (a vez dela), para o aviso do topo */
  lista?: { client: string; clientId: string; title: string; due: string | null }[];
  /** pedidos de roteiro: para escrever (a pessoa) e para revisar (Kim e João) */
  roteiros?: { escrever: number; revisar: number; recebidos: number; atrasados: { who: string; what: string }[]; lista: { client: string; due: string | null }[] };
};

export type ShellFeedbackMensal = { id: string; titulo: string; detalhe: string; created_by_name: string; rodada: number; historico: { resultado: string; nota: string }[] };
export type ShellFeedback = { id: string; message: string; tone: string; sent_by_name: string; created_at: string; ref_month: string } | null;

/** Artes: fila da designer, para conferir (quem pediu) e atrasadas (Kim e João). */
export type ShellDesign = { fila: number; conferir: number; atrasadas: number } | null;

/** Planejamento estratégico: o que precisa da estrategista agora, abertos dela e atrasados (Kim e João). */
export type ShellPlan = { acao: number; abertos: number; atrasados: number } | null;

/** Demandas que a pessoa subiu, mensagens novas (como quem pediu / como quem faz) e alterações no perfil. */
export type ShellExtra = {
  subi: { abertas: number; conferir: number }; msgPediu: number; msgFaz: number; perfilMinhas: number; perfilConferir: number;
  /** relatórios do mês e posts para agendar (Demandas da rotina) */
  rotina?: number;
  /** rascunhos de reunião esperando revisão (Kim e João) */
  reunioes?: number;
} | null;

export function AdminShell({ lembretes = null, reunioes = [], reunioesNav = false, children, queueCount = 0, cobrarCount = 0, tasks = null, team = null, pautas = [], entregas = null, alt = null, feedback = null, design = null, plan = null, extra = null, pontoTutorial = false, numerosNovos = null, feedbacks = [], novidades = null, rankingAviso = null, radar = [], responder = [], organizacao = null, rankingNav = false, premioRanking = null, rankingDica = null, bitrixAviso = false, tour = null, concluidas72 = [], videosProntos = [], fbMensal = [], fbRevisar = [], boletos = null }: {
  lembretes?: { month: string; items: { title: string; theme: string }[] } | null;
  /** reuniões com sugestões de demanda esperando revisão */
  reunioes?: { id: string; titulo: string; n: number }[];
  /** mostra o item Reuniões no menu */
  reunioesNav?: boolean;
  feedback?: ShellFeedback; design?: ShellDesign; plan?: ShellPlan; extra?: ShellExtra; pontoTutorial?: boolean;
  numerosNovos?: { month: string; by: string; clients: string[]; latest: string } | null;
  /** sininho da dona: o que a equipe entregou */
  novidades?: Novidades | null;
  /** ranking do mês: o aviso da pessoa e se o link aparece no menu */
  rankingAviso?: RankingAviso | null; rankingNav?: boolean;
  /** radar: avisos fixos até a pessoa marcar como resolvido */
  radar?: RadarItem[];
  /** mensagens esperando resposta (demandas e bate-papo dos clientes) */
  responder?: import('@/lib/demandas-server').ParaResponder[];
  /** lembrete cordial de organização (quem tem demanda atrasada) */
  organizacao?: { titulo: string; dica: string } | null;
  /** aviso único: lançar as demandas entregues pelo Bitrix */
  bitrixAviso?: boolean;
  /** mini tutorial das novidades (uma vez) */
  tour?: TourInfo | null;
  /** vê a revelação do prêmio do ranking (quem disputa, a dona e o João) */
  premioRanking?: 'dona' | 'ranking' | 'joao' | null;
  /** dica do dia no aviso do fechamento do ranking */
  rankingDica?: RankingDica | null;
  /** Kim e João: concluídas pela equipe nas últimas 72 horas (na página de entrada) */
  concluidas72?: Concluida72[];
  /** vídeos que a editora entregou e esperam esta pessoa (enviar ao cliente ou subir a alteração) */
  videosProntos?: { id: string; titulo: string }[];
  fbMensal?: ShellFeedbackMensal[]; fbRevisar?: { id: string; titulo: string; quem: string }[];
  boletos?: { abertos: number; urgentes: { titulo: string; valor: number | null; vencimento: string }[] } | null;
  feedbacks?: { id: string; client_id: string; cliente: string; author: string; body: string; at: string }[];
  children: ReactNode; queueCount?: number; cobrarCount?: number; tasks?: ShellTasks; team?: TeamOption[] | null; pautas?: ShellPauta[]; entregas?: ShellEntregas; alt?: ShellAlt | null;
}) {
  const me = useMe();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [depth, setDepth] = useState(0);
  const [tutorial, setTutorial] = useState(!!alt?.tutorial);
  const [tutPonto, setTutPonto] = useState(pontoTutorial);
  const [tourOpen, setTourOpen] = useState(!!tour);
  const section = path.startsWith('/dashboard/reunioes') ? 'reunioes'
    : path.startsWith('/dashboard/automaticas') ? 'demandas'
    : path.startsWith('/dashboard/equipe') ? 'equipe'
    : path.startsWith('/dashboard/desempenho') ? 'desempenho'
    : path.startsWith('/dashboard/projetos') ? 'projetos'
    : path.startsWith('/dashboard/roteiros/pedidos') ? 'pedidos'
    // design, planejamento, perfil e "que eu pedi" ficam dentro de Demandas no menu
    : path.startsWith('/dashboard/design') || path.startsWith('/dashboard/planejamento') || path.startsWith('/dashboard/perfil') || path.startsWith('/dashboard/subi') ? 'demandas'
    : path.startsWith('/dashboard/alteracoes') ? 'alteracoes'
    : path.startsWith('/dashboard/demandas') ? 'demandas'
    : path.startsWith('/dashboard/agendamento') ? 'agendamento'
    : path.startsWith('/dashboard/roteiros') ? 'roteiros'
    : path.startsWith('/dashboard/lembretes') ? 'lembretes'
    : path.startsWith('/dashboard/ponto') ? 'ponto'
    : path.startsWith('/dashboard/cobrar') ? 'cobrar'
    : path.startsWith('/dashboard/entregas') ? 'entregas'
    : path.startsWith('/dashboard/relatorios') ? 'relatorios'
    : path.startsWith('/dashboard/ideias') ? 'ideias'
    : path.startsWith('/dashboard/numeros') ? 'numeros'
    : path.startsWith('/dashboard/ranking') ? 'ranking'
    : path.startsWith('/dashboard/radar') ? 'radar'
    : path.startsWith('/dashboard/semana') ? 'semana'
    : path.startsWith('/dashboard/agenda') && !path.startsWith('/dashboard/agendamento') ? 'agenda'
    : path.startsWith('/dashboard/boletos') ? 'boletos'
    : path.startsWith('/dashboard/whatsapp') ? 'whatsapp'
    : path.startsWith('/dashboard/rodadas') ? 'rodadas' : 'clientes';
  const allowed = new Set(me.sections ?? []);
  const can = (k: string) => allowed.has(k);
  const home = links0.find((l) => can(l.key))?.href ?? (alt?.doesChanges ? '/dashboard/demandas' : '/dashboard');
  const fotos = useFotos();
  const badge = (n: number) => (n > 0 ? <span className="nbadge">{n}</span> : null);
  // Demandas: só um sinal vermelho, sem dizer quantas são (o número assusta)
  const alerta = (n: number) => (n > 0 ? <span className="ndot" title="Tem coisa para você" aria-label="Tem demanda para você">!</span> : null);
  // a aba Números só aparece na época de preencher (começo do mês) ou quando alguém abre a página
  const showNumeros = can('numeros') && (!!tasks || section === 'numeros');

  // fecha o menu do celular ao trocar de página
  useEffect(() => { setOpen(false); }, [path]);

  // guarda o caminho percorrido na aba (voltou = tira a última; foi para outra = acrescenta)
  useEffect(() => {
    let stack: string[] = [];
    try { stack = JSON.parse(sessionStorage.getItem(NAV_STACK) || '[]'); } catch { /* noop */ }
    if (!Array.isArray(stack)) stack = [];
    if (stack[stack.length - 1] !== path) {
      if (stack[stack.length - 2] === path) stack.pop(); else stack.push(path);
    }
    stack = stack.slice(-30);
    try { sessionStorage.setItem(NAV_STACK, JSON.stringify(stack)); } catch { /* noop */ }
    setDepth(stack.length);
  }, [path]);

  // setinha de voltar (no celular): aparece se há para onde voltar ou se a página é interna (ex.: um cliente)
  const topLevel = links0.some((l) => l.href === path);
  const showBack = depth > 1 || !topLevel;
  function goBack() {
    if (depth > 1) router.back();
    else router.push(parentOf(path, home));
  }

  /** "Ver como" (só admin): guarda a escolha num cookie e recarrega com a visão da pessoa. */
  function viewAs(id: string) {
    document.cookie = id && id !== me.id
      ? `${VIEW_AS_COOKIE}=${id}; path=/; max-age=43200; samesite=lax`
      : `${VIEW_AS_COOKIE}=; path=/; max-age=0; samesite=lax`;
    // a página atual pode não estar liberada para a pessoa: o servidor redireciona para a primeira aba dela
    window.location.assign(window.location.pathname + window.location.search);
  }

  async function logout() {
    try { sessionStorage.removeItem(NAV_STACK); } catch { /* noop */ }
    await createClient().auth.signOut().catch(() => {});
    window.location.assign('/login');
  }

  const reviewer = can('alteracoes');
  const links = links0.map((l) => ({
    ...l,
    href: l.key === 'numeros' && tasks ? `/dashboard/numeros?mes=${tasks.month}` : l.href,
    extra: l.key === 'agendamento' ? badge(queueCount) : l.key === 'cobrar' ? badge(cobrarCount) : l.key === 'numeros' ? badge(tasks?.numbersMissing ?? 0)
      : l.key === 'alteracoes' ? badge((alt?.encaminhar ?? 0) + (alt?.revisar ?? 0)) : null,
    // Design, Planejamento e Alterações no perfil ficam dentro de Demandas (as permissões continuam valendo para as telas)
    show: l.key === 'numeros' ? showNumeros : ['design', 'planejamento', 'perfil'].includes(l.key) ? false : can(l.key),
  }));
  // Demandas: um item só, no topo, para todo mundo (fazer, pedir, conferir)
  const r = alt?.roteiros;
  const fazer = (alt?.minhas ?? 0) + (r?.escrever ?? 0) + (r?.recebidos ?? 0) + (design?.fila ?? 0) + (design?.conferir ?? 0)
    + (plan?.acao ?? 0) + (extra?.perfilMinhas ?? 0) + (extra?.msgFaz ?? 0) + (extra?.rotina ?? 0);
  const conferirN = reviewer ? (r?.revisar ?? 0) + (extra?.perfilConferir ?? 0) : 0;
  links.unshift({ key: 'demandas', href: '/dashboard/demandas', label: 'Demandas', extra: alerta(fazer + (extra?.msgPediu ?? 0) + conferirN), show: true });
  // reuniões do Meet → rascunhos de demanda para Kim e João revisarem
  links.splice(1, 0, { key: 'ranking', href: '/dashboard/ranking', label: 'Ranking', extra: null, show: rankingNav });
  // sexta: relatório da semana para os clientes (Kim e João)
  links.splice(1, 0, { key: 'semana', href: '/dashboard/semana', label: 'Relatório da semana', extra: null, show: reviewer || !!me.owner });
  // tudo o que o WhatsApp do Aprova mandou, com o texto: só a Kim, na visão dela
  links.splice(1, 0, { key: 'whatsapp', href: '/dashboard/whatsapp', label: 'WhatsApp enviados', extra: null, show: !!me.owner && !me.viewingAs });
  // reuniões mensais e captações (agenda compartilhada do Google): Kim e João
  links.splice(1, 0, { key: 'agenda', href: '/dashboard/agenda', label: 'Agenda dos clientes', extra: null, show: reviewer || !!me.owner });
  // boletos e guias para pagar: só a Kim, na visão dela
  links.splice(1, 0, { key: 'boletos', href: '/dashboard/boletos', label: 'Boletos', extra: badge(boletos?.abertos ?? 0), show: !!me.owner && !me.viewingAs });
  links.splice(1, 0, { key: 'reunioes', href: '/dashboard/reunioes', label: 'Reuniões', extra: badge(extra?.reunioes ?? 0), show: reunioesNav || reviewer || !!me.owner });
  // reuniões com clientes: dias livres de cada um e reunião marcada só nos dias em comum (todo mundo)
  links.splice(1, 0, { key: 'marcar-reuniao', href: '/dashboard/marcar-reuniao', label: 'Marcar reunião', extra: null, show: true });
  // Kim e João: Clientes (a página de entrada) primeiro, depois Demandas, Cobrar hoje, Alterações e Agendamento; o resto segue na ordem de sempre
  if (reviewer || me.owner) {
    const ORDEM = ['clientes', 'demandas', 'cobrar', 'alteracoes', 'agendamento'];
    const pos = (k: string) => { const i = ORDEM.indexOf(k); return i < 0 ? ORDEM.length : i; };
    const antes = new Map(links.map((l, i) => [l.key, i]));
    links.sort((a, b) => pos(a.key) - pos(b.key) || antes.get(a.key)! - antes.get(b.key)!);
  }

  return (
    <div className="shell">
      <header className={`topbar${showBack ? ' has-back' : ''}`}>
        <div className="in">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Abrir menu" aria-expanded={open}>
            <Icon name="menu" />
          </button>
          {showBack && (
            <button className="icon-btn back-btn" onClick={goBack} aria-label="Voltar" title="Voltar">
              <Icon name="left" />
            </button>
          )}
          <Link prefetch={false} className="brand" href={home}>
            <span className="wm">Aguiar<b>&amp;co</b></span>
            <span className="tag">Aprova</span>
          </Link>
          <div className="who">
            {team && team.length > 1 && (
              <label className="viewas" title="Ver o Aprova como outra pessoa da equipe">
                <Icon name="eye" />
                <select value={me.viewingAs?.id ?? me.id} onChange={(e) => viewAs(e.target.value)} aria-label="Ver como">
                  {team.map((t) => (
                    <option key={t.id} value={t.id}>{t.id === me.id ? `Minha visão (${t.name})` : `Ver como ${t.name} · ${ROLE_LABEL[t.role] ?? t.role}`}</option>
                  ))}
                </select>
              </label>
            )}
            <Sino data={novidades} profileId={me.viewingAs?.id ?? me.id} viewing={!!me.viewingAs} />
            <span>{me.name}</span>
            <FotoPerfil id={me.id} name={me.name} temFoto={!!fotos[me.id]} viewing={!!me.viewingAs} pausado={tourOpen || tutPonto || tutorial} />
            <button className="icon-btn" onClick={logout} title="Sair" aria-label="Sair"><Icon name="out" /></button>
          </div>
        </div>
      </header>
      {/* fora do header: o desfoque da barra prenderia um menu fixo dentro dela */}
      <nav className={`sidenav${open ? ' open' : ''}`} aria-label="Menu">
        <div className="nav-head">
          <span className="wm">Aguiar<b>&amp;co</b></span>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Fechar menu"><Icon name="x" /></button>
        </div>
        {links.filter((l) => l.show).map((l) => (
          <Link prefetch={false} key={l.key} href={l.href} className={section === l.key ? 'on' : ''}>{l.label}{l.extra}</Link>
        ))}
      </nav>
      {open && <div className="nav-overlay" onClick={() => setOpen(false)} />}
      <div className="shell-body">
        {me.viewingAs && (
          <div className="viewas-bar">
            <span><Icon name="eye" /> Você está vendo o Aprova como <b>{me.viewingAs.name}</b>. O que você fizer aqui fica registrado no seu nome.</span>
            <button className="btn sm line" onClick={() => viewAs('')}>Voltar para a minha visão</button>
          </div>
        )}
        <VideosProntos items={videosProntos} name={firstName(me.viewingAs?.name ?? me.name)} />
        {section !== 'boletos' && boletos && boletos.urgentes.length > 0 && (
          <div className="task-banner hello-banner" role="alert" style={{ borderLeftColor: '#B3261E' }}>
            <span><b>💳 {boletos.urgentes.length === 1 ? 'Boleto' : `${boletos.urgentes.length} boletos`} para pagar até hoje:</b>{' '}
              {boletos.urgentes.map((b) => `${b.titulo}${b.valor != null ? ` (${b.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})` : ''}${b.vencimento < todayYMD() ? ' · vencido' : ''}`).join(' · ')}</span>
            <Link prefetch={false} className="btn sm" href="/dashboard/boletos">Ver boletos</Link>
          </div>
        )}
        <AnoNovoAviso id={me.viewingAs?.id ?? me.id} />
        <EsperaBanner name={firstName(me.viewingAs?.name ?? me.name)} viewing={!!me.viewingAs} />
        <FeedbackMensalBanner items={fbMensal} name={firstName(me.viewingAs?.name ?? me.name)} viewing={!!me.viewingAs} />
        {section !== 'radar' && <FeedbackRevisarBanner items={fbRevisar} name={firstName(me.name)} />}
        {/* concluídas da equipe (Kim e João, na entrada) primeiro: o aviso de mensagens não pode escondê-las */}
        {path === home && <Concluidas72 items={concluidas72} />}
        {organizacao && <OrganizacaoBanner data={organizacao} name={firstName(me.viewingAs?.name ?? me.name)} />}
        <MensagensBanner items={responder} name={firstName(me.viewingAs?.name ?? me.name)} />
        <FeedbackBanner data={feedback} viewing={!!me.viewingAs} />
        <RadarBanner items={radar} name={firstName(me.viewingAs?.name ?? me.name)} viewing={!!me.viewingAs} />
        {false && bitrixAviso && <BitrixAviso profileId={me.viewingAs?.id ?? me.id} name={firstName(me.viewingAs?.name ?? me.name)} mes="2026-12" viewing={!!me.viewingAs} />}
        {section !== 'ranking' && <RankingBanner data={rankingAviso} name={firstName(me.viewingAs?.name ?? me.name)} profileId={me.viewingAs?.id ?? me.id} viewing={!!me.viewingAs} />}
        {section !== 'entregas' && <EntregasBanner data={entregas} name={firstName(me.viewingAs?.name ?? me.name)} />}
        <RevisarBanner items={novidades?.items.filter((i) => i.revisar) ?? []} name={firstName(me.viewingAs?.name ?? me.name)} />
        <HelloBanner alt={alt} name={firstName(me.viewingAs?.name ?? me.name)} section={section}
          greeted={!!entregas && section !== 'entregas'} />
        <RoteirosBanner data={alt?.roteiros ?? null} name={firstName(me.viewingAs?.name ?? me.name)} section={section} />
        {section !== 'reunioes' && <ReunioesBanner data={reunioes} name={firstName(me.viewingAs?.name ?? me.name)} />}
        {section !== 'lembretes' && <LembretesBanner data={lembretes} name={firstName(me.viewingAs?.name ?? me.name)} />}
        <PautasBanner pautas={pautas} name={firstName(me.viewingAs?.name ?? me.name)} />
        <FeedbackClienteBanner items={feedbacks} viewing={!!me.viewingAs} />
        <ApresentacaoBanner items={novidades?.items.filter((i) => i.minha && i.id.startsWith('sld-')) ?? []} name={firstName(me.viewingAs?.name ?? me.name)} />
        <NumerosBanner data={numerosNovos} name={firstName(me.viewingAs?.name ?? me.name)} viewerId={me.viewingAs?.id ?? me.id} />
        <TaskBanner tasks={tasks} numbers={can('numeros') && (me.role === 'scheduler' || !can('relatorios'))} reports={can('relatorios')} name={firstName(me.viewingAs?.name ?? me.name)} section={section} />
        <main>{children}</main>
        {tutorial && alt && (
          <DemandasTutorial name={firstName(me.name)} days={alt.days ?? [1, 2, 3, 4, 5]} hours={alt.hours ?? ''} profileId={me.id} save
            onClose={() => { setTutorial(false); router.push('/dashboard/demandas'); router.refresh(); }} />
        )}
        {/* novidades: depois dos tutoriais de Demandas e do Ponto; a foto só é pedida depois */}
        {tourOpen && tour && !tutorial && !tutPonto && (
          <NovidadesTour name={firstName(me.name)} profileId={me.id} info={tour} save onClose={() => { setTourOpen(false); router.refresh(); }} />
        )}
        {/* revelação do prêmio do ranking: logo ao abrir o Aprova, uma vez por mês (não aparece no "Ver como") */}
        {!me.viewingAs && <PremioRevelacao profileId={me.id} publico={premioRanking} pausado={tourOpen || tutorial || tutPonto} />}
        {/* depois do tutorial de Demandas (se houver), o do Ponto */}
        {tutPonto && !tutorial && (
          <PontoTutorial name={firstName(me.name)} profileId={me.id} save
            onClose={() => { setTutPonto(false); router.push('/dashboard/ponto'); router.refresh(); }} />
        )}
      </div>
    </div>
  );
}

/** Aviso no topo, só nos dias certos: números da social media (dias 1 a 3) e relatórios (dias 1 a 5). */
function TaskBanner({ tasks, numbers, reports, name, section }: { tasks: ShellTasks; numbers: boolean; reports: boolean; name: string; section: string }) {
  if (!tasks) return null;
  const mes = monthName(tasks.month);
  if ((numbers && tasks.day <= 3 && tasks.numbersMissing > 0) || section === 'numeros') {
    if (section === 'numeros') return null;
    return (
      <div className={`task-banner${tasks.day >= 2 ? ' late' : ''}`}>
        <span><b>{name}, {tasks.day === 1 ? 'hoje é dia de preencher' : 'faltam preencher'} os números do Instagram de {mes}:</b>{' '}
          {tasks.numbersMissing} cliente{tasks.numbersMissing > 1 ? 's' : ''}. A Renata precisa deles para o relatório.</span>
        <Link prefetch={false} className="btn sm" href={`/dashboard/numeros?mes=${tasks.month}`}>Preencher agora</Link>
      </div>
    );
  }
  if (!reports || tasks.day > 5 || tasks.reportsTotal === 0 || tasks.reportsReady >= tasks.reportsTotal || section === 'relatorios') return null;
  return (
    <div className={`task-banner${tasks.day >= 4 ? ' late' : ''}`}>
      <span><b>Relatórios de {mes}: {tasks.reportsReady} de {tasks.reportsTotal} prontos</b> · prazo dia 5
        {tasks.numbersMissing ? ` · números da Duda: faltam ${tasks.numbersMissing}` : ' · números da Duda completos'}.
        {' '}Marque a reunião com cada cliente.</span>
      <Link prefetch={false} className="btn sm" href={`/dashboard/relatorios?mes=${tasks.month}`}>Abrir relatórios</Link>
    </div>
  );
}

/** Segunda a sexta: pautas que chegaram no sábado e ainda não foram revisadas. */
/** Reunião lida no Gmail com próximas etapas: "segue sugestões de demanda após a reunião". Some até chegar outra reunião. */
function ReunioesBanner({ data, name }: { data: { id: string; titulo: string; n: number }[]; name: string }) {
  const key = data.map((g) => g.id).sort().join(',');
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    let ok = '';
    try { ok = localStorage.getItem('reunioes-ok') || ''; } catch { /* sem storage */ }
    // escondido só enquanto não chega reunião nova
    setHidden(!key || data.every((g) => ok.split(',').includes(g.id)));
  }, [key, data]);
  if (!data.length || hidden) return null;
  function depois() {
    try { localStorage.setItem('reunioes-ok', key); } catch { /* sem storage */ }
    setHidden(true);
  }
  const total = data.reduce((a, g) => a + g.n, 0);
  return (
    <div className="task-banner">
      <span>
        <b>{name}, segue sugestões de demanda após {data.length === 1 ? `a reunião “${data[0].titulo}”` : `${data.length} reuniões (${data.map((g) => `“${g.titulo}”`).join(', ')})`}:</b>{' '}
        {total} {total === 1 ? 'sugestão' : 'sugestões'} para revisar e passar para a equipe.
      </span>
      <span className="row" style={{ gap: 6 }}>
        <Link prefetch={false} className="btn sm" href="/dashboard/reunioes">Revisar sugestões</Link>
        <button className="btn sm line" onClick={depois}>Depois</button>
      </span>
    </div>
  );
}

/** Lembretes sazonais do mês que vem (ex.: em dezembro, "prepare os conteúdos de janeiro: verão"). Some por 7 dias ao marcar. */
function LembretesBanner({ data, name }: { data: { month: string; items: { title: string; theme: string }[] } | null; name: string }) {
  const key = data ? `lembretes-ok-${data.month}` : '';
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    if (!key) return;
    let ok = 0;
    try { ok = Number(localStorage.getItem(key) || 0); } catch { /* sem storage */ }
    setHidden(Date.now() - ok < 7 * 86400e3);
  }, [key]);
  if (!data || hidden) return null;
  function ok() {
    try { localStorage.setItem(key, String(Date.now())); } catch { /* sem storage */ }
    setHidden(true);
  }
  return (
    <div className="task-banner lembretes-banner">
      <span>
        <b>{name}, prepare os conteúdos de {monthName(data.month).toLowerCase()}:</b>{' '}
        {data.items.map((l) => l.title).join(', ')}.
      </span>
      <span className="row" style={{ gap: 6 }}>
        <Link prefetch={false} className="btn sm" href="/dashboard/lembretes">Ver lembretes</Link>
        <button className="btn sm line" onClick={ok}><Icon name="check" />Já estou preparando</button>
      </span>
    </div>
  );
}

function PautasBanner({ pautas, name }: { pautas: ShellPauta[]; name: string }) {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  if (!pautas.length || hidden) return null;
  const mes = monthName(pautas[0].ref_month);
  async function reviewed() {
    setBusy(true);
    const { error } = await createClient().from('pautas')
      .update({ reviewed_at: new Date().toISOString(), reviewed_by: me.name })
      .in('id', pautas.map((p) => p.id));
    setBusy(false);
    if (!error) setHidden(true);
  }
  return (
    <div className="task-banner pautas-banner">
      <span>
        <b>{name}, chegaram no sábado as pautas de {mes}:</b>{' '}
        {pautas.map((p, i) => (
          <span key={p.id}>{i > 0 && ', '}{p.doc_url
            ? <a href={p.doc_url} target="_blank" rel="noopener noreferrer">{p.name}</a>
            : p.name}</span>
        ))}
        . Revise e transforme em roteiros e demandas.
      </span>
      <button className="btn sm" disabled={busy} onClick={reviewed}><Icon name="check" />Marcar como revisadas</button>
    </div>
  );
}

/** Termômetro sempre à vista para quem acompanha entregas: urgente quando há cliente atrasado. */
function EntregasBanner({ data, name }: { data: ShellEntregas; name: string }) {
  if (!data) return null;
  const late = data.atrasado.length, warn = data.atencao.length, over = data.acima.length;
  const tone = late ? 'late' : warn ? '' : 'ok';
  const list = (xs: string[]) => xs.slice(0, 4).join(', ') + (xs.length > 4 ? ` e mais ${xs.length - 4}` : '');
  return (
    <div className={`task-banner ent-banner ${tone}`}>
      <span suppressHydrationWarning>
        <b>{greet()}, {name}! </b>
        {late ? <><b>{late} cliente{late > 1 ? 's' : ''} com entrega atrasada</b> ({list(data.atrasado)})</>
          : warn ? <><b>{warn} cliente{warn > 1 ? 's' : ''} em atenção</b> ({list(data.atencao)})</>
          : <>Todas as entregas dos seus {data.total} clientes estão em dia</>}
        {late && warn ? <> e {warn} em atenção ({list(data.atencao)})</> : null}
        {over ? <> · {over} acima do contrato</> : null}
        {late || warn ? '. Acesse agora o termômetro.' : '.'}
      </span>
      <Link prefetch={false} className="btn sm" href="/dashboard/entregas">Abrir termômetro</Link>
    </div>
  );
}

/**
 * "Bom dia, Brenda!": o que a pessoa tem para fazer hoje, sempre à vista.
 * Prazo vencido fica vermelho; prazo hoje, âmbar. Para a Kim e o João, também os pedidos para encaminhar e revisar.
 */
/** Kim e João: cada entrega da equipe esperando conferir ("Brenda entregou a arte de X · revise"). Some quando for concluída. */
function RevisarBanner({ items, name }: { items: Novidades['items']; name: string }) {
  const [mais, setMais] = useState(false);
  if (!items.length) return null;
  const vis = mais ? items : items.slice(0, 3);
  return (
    <div className="task-banner hello-banner rev-banner">
      <span suppressHydrationWarning>
        <b>{greet()}, {name}!</b> {items.length === 1 ? 'Tem 1 entrega para revisar:' : `Tem ${items.length} entregas para revisar:`}
        <ul className="rev-lista">
          {vis.map((i) => <li key={i.id}><Link prefetch={false} href={i.href}>{i.texto}</Link> <small className="muted">{fmtAgo(i.quando)}</small></li>)}
        </ul>
        {items.length > 3 && <button type="button" className="linklike small" onClick={() => setMais(!mais)}>{mais ? 'Ver menos' : `Ver mais ${items.length - 3}`}</button>}
      </span>
      <div className="hello-actions">
        <Link prefetch={false} className="btn sm" href="/dashboard/demandas?aba=conferir">Conferir agora</Link>
      </div>
    </div>
  );
}

/** Vídeo pronto da editora esperando a pessoa: aviso bem visível no topo de todas as telas até ela resolver. */
/** Feedback mensal da Kim: fica no topo até a pessoa marcar que leu. */
function FeedbackMensalBanner({ items, name, viewing }: { items: ShellFeedbackMensal[]; name: string; viewing: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  if (!items.length) return null;
  async function li(id: string) {
    setBusy(id); setErro('');
    const r = await fbCiente(id);
    setBusy(null);
    if (!r.ok) return setErro(r.error);
    router.refresh();
  }
  return (
    <div className="task-banner hello-banner fb-mensal" role="alert">
      <span>
        <b>{name}, {items.length === 1 ? 'um feedback' : `${items.length} feedbacks`} para você:</b> é para melhorar a partir de agora. No mês que vem a gente confere junto.
        <ul className="rev-lista" style={{ display: 'grid', gap: 10 }}>
          {items.map((i) => {
            const ult = i.historico?.[i.historico.length - 1];
            return (
              <li key={i.id}>
                <b>{i.titulo}</b>{i.created_by_name ? <small className="muted"> · {firstName(i.created_by_name)}</small> : null}
                {i.rodada > 1 && <div className="small" style={{ color: '#B4541B' }}>Ainda não melhorou no último mês.{ult?.nota ? ` ${ult.nota}` : ''}</div>}
                {i.detalhe && <div className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={i.detalhe} /></div>}
                <div style={{ marginTop: 6 }}>
                  <button className="btn sm" disabled={viewing || busy === i.id} onClick={() => li(i.id)}><Icon name="check" />Entendi, vou ajustar</button>
                </div>
              </li>
            );
          })}
        </ul>
        {erro && <small style={{ color: '#B4541B' }}>{erro}</small>}
      </span>
    </div>
  );
}

/** Kim: chegou a data de ver se o feedback deu resultado. */
function FeedbackRevisarBanner({ items, name }: { items: { id: string; titulo: string; quem: string }[]; name: string }) {
  if (!items.length) return null;
  return (
    <div className="task-banner hello-banner fb-mensal">
      <span>
        <b>{name}, hora de ver se melhorou:</b>
        <ul className="rev-lista">
          {items.map((i) => <li key={i.id}><b>{i.quem}</b> · {i.titulo}</li>)}
        </ul>
      </span>
      <div className="hello-actions"><Link prefetch={false} className="btn sm" href="/dashboard/radar#feedback">Conferir</Link></div>
    </div>
  );
}

function VideosProntos({ items, name }: { items: { id: string; titulo: string }[]; name: string }) {
  if (!items.length) return null;
  const um = items.length === 1;
  return (
    <div className="task-banner hello-banner videos-prontos" role="alert">
      <span className="mono">🎬</span>
      <span>
        <b>{name}, {um ? 'tem 1 vídeo pronto' : `tem ${items.length} vídeos prontos`} esperando você!</b> A Letícia entregou: confira e mande para o cliente.
        <ul className="rev-lista">
          {items.map((i) => <li key={i.id}><Link prefetch={false} href={`/dashboard/demandas?aba=fazer&abrir=tarefa:${i.id}`}>{i.titulo}</Link></li>)}
        </ul>
      </span>
      <div className="hello-actions">
        <Link prefetch={false} className="btn sm" href={`/dashboard/demandas?aba=fazer&abrir=${items.map((i) => `tarefa:${i.id}`).join(',')}`}>Abrir {um ? 'o vídeo' : 'os vídeos'}</Link>
      </div>
    </div>
  );
}

export type Concluida72 = { key: string; quando: string; quem: string; cliente: string; tipo: string; titulo: string; status: string; conferir: boolean; href: string;
  /** automático: o próximo passo já foi sozinho para outra pessoa */
  auto?: string | null };

/**
 * Kim e João, na entrada: tudo o que a equipe concluiu nas últimas 72 horas, do mais recente para o mais antigo.
 * Cada linha abre a demanda inteira (com o que foi entregue) e diz o próximo passo (conferir, mandar ao cliente…).
 */
function Concluidas72({ items }: { items: Concluida72[] }) {
  const [mais, setMais] = useState(false);
  if (!items.length) return null;
  const vis = mais ? items : items.slice(0, 6);
  const hora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace('.', '');
  return (
    <section className="card c72" aria-label="Concluídas nas últimas 72 horas">
      <div className="c72-top">
        <b><Icon name="check" />Concluídas nas últimas 72 horas <span className="muted">· {items.length}</span></b>
        <Link prefetch={false} className="small" href="/dashboard/demandas?aba=concluidas">Ver mais dias</Link>
      </div>
      <ol className="c72-lista">
        {vis.map((i) => (
          <li key={i.key}>
            <Link prefetch={false} href={i.href} className="c72-item">
              <span className="c72-quando" suppressHydrationWarning>{hora(i.quando)}</span>
              <span className="c72-o-que"><b>{i.quem}</b> concluiu <b>{i.titulo}</b><small className="muted"> · {i.cliente} · {i.tipo}</small>
                {i.auto && <small className="c72-auto">⚙️ Automático: {i.auto}. Não precisa pedir de novo.</small>}</span>
              <span className={`status ${i.conferir ? 'alt-rev' : /falta/i.test(i.status) ? 'atraso' : 'aprovado'}`}>{i.status}</span>
            </Link>
          </li>
        ))}
      </ol>
      {items.length > 6 && <button type="button" className="linklike small" onClick={() => setMais(!mais)}>{mais ? 'Ver menos' : `Ver as outras ${items.length - 6}`}</button>}
    </section>
  );
}

/** Estrategista: apresentação do relatório pronta no Google Slides. Some quando a reunião é marcada no Aprova. */
function ApresentacaoBanner({ items, name }: { items: Novidades['items']; name: string }) {
  if (!items.length) return null;
  return (
    <div className="task-banner hello-banner rev-banner">
      <span suppressHydrationWarning>
        <b>{name}, {items.length === 1 ? 'tem 1 apresentação pronta' : `tem ${items.length} apresentações prontas`} no Google Slides.</b> Edite à vontade e marque a reunião com a cliente:
        <ul className="rev-lista">
          {items.map((i) => <li key={i.id}><a href={i.href} target="_blank" rel="noreferrer">{i.texto.replace(' · edite e marque a reunião', '')}</a> <small className="muted">{fmtAgo(i.quando)}</small></li>)}
        </ul>
      </span>
      <div className="hello-actions">
        <Link prefetch={false} className="btn sm" href="/dashboard/relatorios">Ver relatórios</Link>
      </div>
    </div>
  );
}

function HelloBanner({ alt, name, section, greeted }: { alt: ShellAlt | null; name: string; section: string; greeted: boolean }) {
  if (!alt) return null;
  const today = todayYMD();
  const lista = alt.lista ?? [];
  const late = lista.filter((d) => d.due && d.due < today);
  const hoje = lista.filter((d) => d.due === today);
  const rest = lista.filter((d) => !d.due || d.due > today);
  const fila = alt.encaminhar + alt.revisar;
  const showMine = lista.length > 0 && section !== 'demandas';
  const showFila = fila > 0 && section !== 'alteracoes';
  if (!showMine && !showFila) return null;
  const when = (d: string | null) => (!d ? '' : d === addDays(today, -1) ? 'ontem' : dayLabel(d));
  const nome = (d: { client: string; title: string }) => `${d.client}${d.title ? ` (“${d.title}”)` : ''}`;
  const names = (xs: { client: string }[]) => [...new Set(xs.map((x) => x.client))].join(', ');
  const tone = showMine && late.length ? 'late' : showMine && hoje.length ? '' : 'ok';
  const target = late[0] ?? hoje[0] ?? rest[0];

  let mine: React.ReactNode = null;
  // depois de "Bom dia, Brenda!" começa com maiúscula; depois de "João, " (quando o termômetro já cumprimentou), minúscula
  const V = greeted ? 'você' : 'Você';
  const H = greeted ? 'hoje' : 'Hoje';
  if (showMine) {
    if (late.length === 1) mine = <><b>{V} precisa fazer a alteração de {nome(late[0])}.</b> O prazo era {when(late[0].due)}.</>;
    else if (late.length > 1) mine = <><b>{V} tem alterações atrasadas</b> ({names(late)}).</>;
    else if (hoje.length) mine = <><b>{H} é o prazo de {hoje.length === 1 ? `1 alteração: ${nome(hoje[0])}` : `alterações (${names(hoje)})`}.</b></>;
    else mine = <>{V} tem <b>alteraç{lista.length > 1 ? 'ões' : 'ão'} para fazer</b>. A próxima vence {when(rest[0]?.due ?? null) || 'sem prazo'} ({rest[0]?.client}).</>;
    if (late.length && hoje.length) mine = <>{mine} E também tem prazo hoje.</>;
    if ((late.length || hoje.length) && rest.length) mine = <>{mine} Depois, outras com prazo mais pra frente.</>;
  }
  const filaTxt = showFila ? (
    <>{[alt.encaminhar ? `${alt.encaminhar} pedido${alt.encaminhar > 1 ? 's' : ''} de alteração para encaminhar` : '', alt.revisar ? `${alt.revisar} para revisar` : ''].filter(Boolean).join(' e ')}.</>
  ) : null;

  return (
    <div className={`task-banner hello-banner ${tone}`}>
      <span suppressHydrationWarning>
        {!greeted && <b>{greet()}, {name}! </b>}
        {mine ? <>{greeted ? <b>{name}, </b> : null}{mine}</> : null}
        {mine && filaTxt ? ' ' : null}
        {filaTxt ? <>{mine ? 'Na revisão: ' : 'Tem '}{filaTxt}</> : null}
      </span>
      <div className="hello-actions">
        {showMine && <Link prefetch={false} className="btn sm" href={`/dashboard/demandas${target?.clientId ? `?cliente=${target.clientId}` : ''}`}>{late.length ? 'Fazer agora' : 'Ver minhas demandas'}</Link>}
        {showFila && <Link prefetch={false} className={`btn sm${showMine ? ' line' : ''}`} href="/dashboard/alteracoes">Abrir alterações</Link>}
      </div>
    </div>
  );
}

/**
 * Pedidos de texto (roteiro, copy, legenda): o que a pessoa tem para escrever (prazo vencido em vermelho),
 * o que chegou do que ela pediu e, para a Kim e o João, o que está para revisar e o que atrasou.
 */
function RoteirosBanner({ data, name, section }: { data: ShellAlt['roteiros'] | null; name: string; section: string }) {
  if (!data) return null;
  const today = todayYMD();
  const showMine = data.escrever > 0 && section !== 'demandas';
  const showRec = data.recebidos > 0 && section !== 'demandas';
  const showRev = data.revisar > 0 && section !== 'pedidos';
  const showLate = data.atrasados.length > 0 && section !== 'pedidos';
  if (!showMine && !showRec && !showRev && !showLate) return null;
  const late = data.lista.filter((d) => d.due && d.due < today);
  const hoje = data.lista.filter((d) => d.due === today);
  const next = data.lista.find((d) => d.due && d.due >= today);
  const tone = (showMine && late.length) || showLate ? 'late' : showMine && hoje.length ? '' : 'ok';
  const list = (xs: string[]) => xs.slice(0, 3).join('; ') + (xs.length > 3 ? ` e mais ${xs.length - 3}` : '');
  const parts: React.ReactNode[] = [];
  if (showMine) {
    parts.push(late.length
      ? <><b>Pedido{late.length > 1 ? 's' : ''} para escrever com prazo vencido</b> ({list(late.map((d) => d.client))}).</>
      : hoje.length
        ? <><b>Hoje é o prazo de {list(hoje.map((d) => d.client))}.</b></>
        : <>Você tem <b>pedido{data.escrever > 1 ? 's' : ''} para escrever</b>.{next ? <> O próximo vence {dayLabel(next.due)} ({next.client}).</> : null}</>);
  }
  if (showRec) parts.push(<><b>Chegou {data.recebidos === 1 ? 'o que você pediu' : `${data.recebidos} coisas que você pediu`}</b> para outra pessoa da equipe.</>);
  if (showLate) parts.push(<><b>{data.atrasados.length} pedido{data.atrasados.length > 1 ? 's' : ''} atrasado{data.atrasados.length > 1 ? 's' : ''}:</b> {list(data.atrasados.map((a) => `${a.who} (${a.what})`))}.</>);
  if (showRev) parts.push(<>{data.revisar} pedido{data.revisar > 1 ? 's' : ''} entregue{data.revisar > 1 ? 's' : ''} para revisar.</>);
  return (
    <div className={`task-banner hello-banner ${tone}`}>
      <span><b>{name}, </b>{parts.map((p, i) => <span key={i}>{i > 0 ? ' ' : ''}{p}</span>)}</span>
      <div className="hello-actions">
        {(showMine || showRec) && <Link prefetch={false} className="btn sm" href="/dashboard/demandas">{showMine ? 'Escrever agora' : 'Ver o que chegou'}</Link>}
        {(showRev || showLate) && <Link prefetch={false} className={`btn sm${showMine || showRec ? ' line' : ''}`} href={`/dashboard/roteiros/pedidos?aba=${showRev ? 'revisar' : 'equipe'}`}>{showRev ? 'Revisar' : 'Ver atrasados'}</Link>}
      </div>
    </div>
  );
}

/** Recado do mês (aba Desempenho): fica no topo até a pessoa marcar como lido. */
function FeedbackBanner({ data, viewing }: { data: ShellFeedback; viewing: boolean }) {
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!data || hidden) return null;
  async function seen() {
    setBusy(true);
    const r = await markFeedbackSeen(data!.id);
    setBusy(false);
    if (r.ok) setHidden(true);
  }
  return (
    <div className={`task-banner feedback-banner ${data.tone}`}>
      <span>
        <b>Recado da {firstName(data.sent_by_name) || 'Kim'} · seu mês de {monthName(data.ref_month)}</b>
        <span className="fb-msg">{data.message}</span>
      </span>
      <div className="hello-actions">
        <button className="btn sm" disabled={busy || viewing} onClick={seen} title={viewing ? 'Só a própria pessoa marca como lido' : undefined}><Icon name="check" />Li, obrigada!</button>
      </div>
    </div>
  );
}

/** Estrategista: a social media atualizou os números dos clientes dela. Volta a aparecer a cada atualização nova. */
function NumerosBanner({ data, name, viewerId }: { data: { month: string; by: string; clients: string[]; latest: string } | null; name: string; viewerId: string }) {
  const key = `aprova_numeros_visto_${viewerId}`;
  const [seen, setSeen] = useState<string | null>('');
  useEffect(() => {
    let v: string | null = null;
    try { v = localStorage.getItem(key); } catch { /* sem armazenamento: sempre mostra */ }
    setSeen(v);
  }, [key]);
  // '' = ainda lendo (evita piscar); some quando a pessoa já viu esta atualização
  if (!data || seen === '' || (seen && seen >= data.latest)) return null;
  const n = data.clients.length;
  const lista = n > 4 ? `${data.clients.slice(0, 4).join(', ')} e mais ${n - 4}` : data.clients.join(', ');
  function ok() {
    try { localStorage.setItem(key, data!.latest); } catch { /* noop */ }
    setSeen(data!.latest);
  }
  return (
    <div className="task-banner numeros-banner">
      <span>
        <b>{name}, {firstName(data.by)} já atualizou os números de {monthName(data.month)}. Agora é sua vez!</b>{' '}
        {n} cliente{n > 1 ? 's' : ''}: {lista}.
      </span>
      <Link prefetch={false} className="btn sm ok" href={`/dashboard/relatorios?mes=${data.month}`} onClick={ok}>Fazer os relatórios</Link>
      <button className="btn sm line" onClick={ok}>Ok, já vi</button>
    </div>
  );
}

/** Feedback que o cliente deixou no fim da área de aprovação (sobre calendário e estratégia). Some quando a pessoa marca como lido. */
function FeedbackClienteBanner({ items, viewing }: { items: { id: string; client_id: string; cliente: string; author: string; body: string; at: string }[]; viewing: boolean }) {
  const [lidos, setLidos] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const list = items.filter((f) => !lidos.has(f.id));
  if (!list.length) return null;
  async function lido(id: string) {
    setBusy(id);
    const { error } = await createClient().rpc('feedback_lido', { p_id: id });
    setBusy(null);
    if (!error) setLidos((s) => new Set(s).add(id));
  }
  return (
    <div className="task-banner fb-banner">
      <span className="fb-head"><b>Feedback de cliente sobre o calendário e a estratégia</b> · {list.length === 1 ? '1 recado novo' : `${list.length} recados novos`}</span>
      {list.map((f) => (
        <div key={f.id} className="fb-item">
          <div className="fb-meta"><b>{f.cliente}</b>{f.author ? ` · ${f.author}` : ''} · <span suppressHydrationWarning>{fmtAgo(f.at)}</span></div>
          <p>“{f.body}”</p>
          <div className="fb-act">
            <Link prefetch={false} className="btn sm line" href={`/dashboard/clientes/${f.client_id}`}>Abrir o cliente</Link>
            <button className="btn sm" disabled={viewing || busy === f.id} title={viewing ? 'No “Ver como” não marca como lido' : undefined} onClick={() => lido(f.id)}>Ok, li</button>
          </div>
        </div>
      ))}
    </div>
  );
}

type RadarItem = { id: string; titulo: string; detalhe: string; ciente_n: number; created_by_name: string; feito_label: string; aviso?: boolean | null; repetir_dias?: number | null; repetir_dia?: number | null; repetir_mes_dia?: number | null };

/** Radar: não é demanda. "Tô ciente" esconde por uns dias úteis; volta até marcar como resolvido. */
function RadarBanner({ items, name, viewing }: { items: RadarItem[]; name: string; viewing: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  if (!items.length) return null;
  async function marcar(id: string, resolvido: boolean) {
    setBusy(id); setErro('');
    const r = await radarMarcar(id, resolvido);
    setBusy(null);
    if (!r.ok) return setErro(r.error);
    router.refresh();
  }
  // aviso da Kim: em destaque, com um "OK" só (some quando a pessoa lê)
  const avisos = items.filter((i) => i.aviso);
  const lembretes = items.filter((i) => !i.aviso);
  return (
    <>
    {avisos.map((i) => (
      <div key={i.id} className="aviso-kim" role="alert">
        <b>⚠️ {i.titulo}</b>
        {i.detalhe && <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={i.detalhe} /></div>}
        <small className="muted">Aviso de {i.created_by_name || 'Kim'}</small>
        <div><button className="btn sm" disabled={viewing || busy === i.id} onClick={() => marcar(i.id, true)}><Icon name="check" />OK, li</button></div>
        {erro && <small style={{ color: 'var(--late)' }}>{erro}</small>}
      </div>
    ))}
    {lembretes.length > 0 && <RadarLista items={lembretes} name={name} viewing={viewing} busy={busy} erro={erro} marcar={marcar} />}
    </>
  );
}

function RadarLista({ items, name, viewing, busy, erro, marcar }: { items: RadarItem[]; name: string; viewing: boolean; busy: string | null; erro: string; marcar: (id: string, resolvido: boolean) => void }) {
  return (
    <div className="task-banner hello-banner rev-banner">
      <span>
        <b>{name}, no seu radar{items.length > 1 ? ` (${items.length})` : ''}:</b> não é demanda, é só para não esquecer.
        <ul className="rev-lista" style={{ display: 'grid', gap: 10 }}>
          {items.map((i) => (
            <li key={i.id}>
              <b>{i.titulo}</b>{i.ciente_n > 0 ? <small className="muted"> · voltou para o radar</small> : null}{i.repetir_mes_dia ? <small className="muted"> · todo dia {i.repetir_mes_dia}</small> : null}{!i.repetir_mes_dia && i.repetir_dias ? <small className="muted"> · {i.repetir_dia != null && i.repetir_dias === 7 ? ['todo domingo', 'toda segunda', 'toda terça', 'toda quarta', 'toda quinta', 'toda sexta', 'todo sábado'][i.repetir_dia] : `volta a cada ${i.repetir_dias} dias`}</small> : null}
              {i.detalhe && <div className="small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={i.detalhe} /></div>}
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                <button className="btn sm line" disabled={viewing || busy === i.id} onClick={() => marcar(i.id, false)}><Icon name="eye" />Tô ciente, estou vendo</button>
                <button className="btn sm" disabled={viewing || busy === i.id} onClick={() => marcar(i.id, true)}><Icon name="check" />{i.feito_label || 'Resolvido'}</button>
              </div>
            </li>
          ))}
        </ul>
        {todayYMD() >= RECADO_RADAR_DESDE && <div className="small" style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, background: 'var(--color-late-bg, #FDE3E1)', color: 'var(--color-late, #C62828)' }}>
          <b>⏰ Não deixe o radar parado:</b> cada dia útil em que um aviso fica aqui sem você tocar em &quot;Tô ciente&quot; ou no botão de resolvido tira <b>{-PONTOS.radar} pontos</b> do ranking. <b>5 dias parado = −{-PONTOS.radar * 5} pontos.</b>
        </div>}
        {viewing && <small className="muted">Você está vendo como outra pessoa: só ela marca.</small>}
        {erro && <small style={{ color: 'var(--late)' }}>{erro}</small>}
      </span>
    </div>
  );
}

/** Mensagens esperando resposta: em destaque no topo de todas as páginas até a pessoa abrir a conversa. */
function MensagensBanner({ items, name }: { items: import('@/lib/demandas-server').ParaResponder[]; name: string }) {
  // compacto (uma linha): a lista só abre no "Ver"
  const [aberto, setAberto] = useState(false);
  const [feitas, setFeitas] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  const viewing = !!useMe().viewingAs;
  async function resolver(key: string) {
    setBusy(key);
    const r = await resolverConversa(key);
    setBusy(null);
    if (!r.ok) return alert(r.error);
    setFeitas((f) => [...f, key]);
    router.refresh();
  }
  items = items.filter((i) => !feitas.includes(i.key));
  if (!items.length) return null;
  const total = items.reduce((n, i) => n + i.novas, 0);
  return (
    <div className="msg-banner" role="alert">
      <div className="msg-banner-head"><Icon name="chat" /><b>{name}, {total === 1 ? 'tem 1 mensagem esperando a sua resposta' : `tem ${total} mensagens esperando a sua resposta`}</b>
        <button type="button" className="btn sm line msg-banner-ver" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>{aberto ? 'Fechar' : 'Ver'}</button>
      </div>
      {aberto && <>
      <ul className="msg-banner-lista">
        {items.slice(0, 6).map((i) => (
          <li key={i.key}>
            <span className="msg-banner-txt"><b>{i.autor}</b> · {i.titulo}{i.novas > 1 ? <small> ({i.novas} novas)</small> : null}<span className="small">“{i.texto}”</span></span>
            {/* navegação completa: a página abre do zero já com a conversa certa aberta
                (com Link, clicar estando na mesma página não abria nada e deixava a tela num estado misturado) */}
            <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <a className="btn sm" href={i.href}><Icon name="send" />Responder</a>
              <button type="button" className="btn sm line" disabled={viewing || busy === i.key} title="Não precisa responder: marca como lida e avisa quem perguntou que está concluído" onClick={() => resolver(i.key)}><Icon name="check" />Já resolvido</button>
            </span>
          </li>
        ))}
      </ul>
      {items.length > 6 && <small>E mais {items.length - 6} conversa{items.length - 6 > 1 ? 's' : ''} no sininho (aba Bate-papo).</small>}
      </>}
    </div>
  );
}

/** Lembrete cordial para quem atrasou: quanto tem para entregar hoje e uma dica de organização (sem bronca). */
function OrganizacaoBanner({ data, name }: { data: { titulo: string; dica: string }; name: string }) {
  return (
    <div className="task-banner hello-banner org-banner">
      <span suppressHydrationWarning>
        <b>{name}, {data.titulo.charAt(0).toLowerCase()}{data.titulo.slice(1)}</b> {data.dica}
      </span>
      <div className="hello-actions">
        <Link prefetch={false} className="btn sm" href="/dashboard/demandas">Organizar meu dia</Link>
      </div>
    </div>
  );
}
