'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/icon';
import { Conversa } from '@/components/admin/conversa';
import { EditarBtn } from '@/components/admin/editar-demanda';
import { useRouter } from 'next/navigation';
import { useMe } from '@/components/admin/me';
import { useUI } from '@/components/ui';
import { cancelarDemanda } from './actions';
import { fmtDate } from '@/lib/format';
import { dayLabel } from '@/lib/alteracoes';
import type { DemandaRow } from '@/lib/demandas';
import { cardCor, ehEuropa, normNome, type CoresClientes } from '@/lib/cliente-cor';
import { ClienteChips, ClientePill, MesNav, type ClienteOpcao } from '@/components/admin/filtros-demanda';

type Filtro = 'andamento' | 'conferir' | 'concluidas' | 'todas';

/** Onde a demanda é conferida/acompanhada (dentro de Demandas sempre que dá). */
function hrefFor(r: DemandaRow, reviewer: boolean) {
  // Kim e João: alteração de post se confere em Alterações; o resto abre a própria demanda, inteira (com o que foi entregue)
  if (reviewer && r.kind === 'alteracao') return '/dashboard/alteracoes';
  return `/dashboard/demandas?aba=fazer&abrir=${r.kind}:${r.id}`;
}

/** Sem acento e minúsculo, para a busca achar "Valeria" em "Valéria". */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Pessoas de uma demanda ("Duda → Brenda" vira as duas). */
const pessoasDe = (r: DemandaRow) => r.para.split('→').map((x) => x.trim()).filter(Boolean);

/** Mês da demanda: o do prazo (ou o do pedido, se não tiver prazo). */
const mesDe = (r: DemandaRow) => (r.due ?? r.criado).slice(0, 7);

export function SubiView({ rows: todas0, error, today, reviewer, bare = false, cores }: { rows: DemandaRow[]; error: string | null; today: string; reviewer: boolean; bare?: boolean; cores?: CoresClientes }) {
  // mês (pelo prazo) e cliente; atrasadas de meses anteriores continuam aparecendo para não se perder
  const atual = today.slice(0, 7);
  const [mes, setMes] = useState(atual);
  const [cli, setCli] = useState('');
  const doMes = todas0.filter((r) => !mes || mesDe(r) === mes || (mes === atual && r.late));
  const opcoes = useMemo(() => {
    const m = new Map<string, ClienteOpcao>();
    for (const r of doMes) {
      const k = normNome(r.cliente);
      const c = m.get(k) ?? { chave: k, nome: r.cliente, n: 0, late: 0 };
      c.n++; if (r.late) c.late = (c.late ?? 0) + 1;
      m.set(k, c);
    }
    return [...m.values()].sort((a, b) => (b.late ?? 0) - (a.late ?? 0) || b.n - a.n || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [doMes]);
  const todas = doMes.filter((r) => !cli || normNome(r.cliente) === cli);
  // filtro por pessoa e busca (os números dos quadrados seguem o filtro)
  const [pessoa, setPessoa] = useState('');
  const [busca, setBusca] = useState('');
  const pessoas = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of todas) for (const p of pessoasDe(r)) n.set(p, (n.get(p) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).map(([p]) => p);
  }, [todas]);
  const termos = norm(busca).split(/\s+/).filter(Boolean);
  const rows = todas
    .filter((r) => !pessoa || pessoasDe(r).includes(pessoa))
    .filter((r) => !termos.length || termos.every((t) => norm([r.title, r.cliente, r.tipo, r.para, r.status].join(' ')).includes(t)));
  const andamento = rows.filter((r) => r.estado === 'aberta');
  const conferir = rows.filter((r) => r.estado === 'conferir');
  const concluidas = rows.filter((r) => r.estado === 'concluida');
  const late = andamento.filter((r) => r.late).length;
  const [filtro, setFiltro] = useState<Filtro>(conferir.length ? 'conferir' : 'andamento');
  // veio do Bate-papo do sininho (?conversa=tarefa:id): mostra o mês e o filtro dessa demanda para a conversa aparecer
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('conversa');
    const r = k ? todas0.find((x) => `${x.kind}:${x.id}` === k) : null;
    if (!r) return;
    if (!(mesDe(r) === atual || (r.late && r.estado === 'aberta'))) setMes(mesDe(r));
    setCli(''); setPessoa(''); setBusca('');
    setFiltro(r.estado === 'aberta' ? 'andamento' : r.estado === 'conferir' ? 'conferir' : r.estado === 'concluida' ? 'concluidas' : 'todas');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const list = (filtro === 'andamento' ? andamento : filtro === 'conferir' ? conferir : filtro === 'concluidas' ? concluidas : rows)
    // em andamento: atrasadas primeiro, depois pelo prazo
    .slice().sort((a, b) => (filtro === 'andamento' ? Number(b.late) - Number(a.late) || (a.due ?? '9').localeCompare(b.due ?? '9') : 0));

  return (
    <>
      {!bare && (
        <div className="hello">
          <div><p className="eyebrow">O que eu pedi</p><h1>Demandas que eu <b>subi</b></h1></div>
        </div>
      )}
      {error && <div className="card empty" style={{ marginBottom: 16 }}><p style={{ margin: 0 }}>Algumas demandas não carregaram: {error}</p></div>}
      <p className="muted small" style={{ margin: bare ? '-8px 0 16px' : '-14px 0 16px' }}>Tudo o que você pediu para a equipe nos últimos 6 meses. Dá para editar enquanto não fechou e conversar com quem está fazendo.</p>

      <MesNav valor={mes} atual={atual} on={setMes} dica={mes === atual ? 'pelo prazo · atrasadas de antes também aparecem' : 'pelo prazo de cada demanda'} />
      <ClienteChips itens={opcoes} valor={cli} cores={cores} on={setCli} />
      <div className="subi-busca">
        <Icon name="search" />
        <input className="input" type="text" inputMode="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar: cliente, título, tipo…" aria-label="Pesquisar nas demandas que eu pedi" />
        {busca && <button type="button" className="btn sm ghost" onClick={() => setBusca('')} aria-label="Limpar a busca"><Icon name="x" /></button>}
      </div>
      {pessoas.length > 1 && (
        <div className="chips" style={{ marginBottom: 14 }} role="group" aria-label="Filtrar por pessoa">
          <button type="button" className={`chip-opt${!pessoa ? ' on' : ''}`} onClick={() => setPessoa('')}>Todas as pessoas</button>
          {pessoas.map((p) => <button key={p} type="button" className={`chip-opt${pessoa === p ? ' on' : ''}`} onClick={() => setPessoa(pessoa === p ? '' : p)}>{p}</button>)}
        </div>
      )}

      <div className="subi-sum">
        <button type="button" className={`${late ? 'late' : ''}${filtro === 'andamento' ? ' on' : ''}`} onClick={() => setFiltro('andamento')}>
          <b>{andamento.length}</b><span>Em andamento{late ? ` · ${late} atrasada${late > 1 ? 's' : ''}` : ''}</span>
        </button>
        <button type="button" className={`conf${filtro === 'conferir' ? ' on' : ''}`} onClick={() => setFiltro('conferir')}>
          <b>{conferir.length}</b><span>Entregues · falta conferir</span>
        </button>
        <button type="button" className={`ok${filtro === 'concluidas' ? ' on' : ''}`} onClick={() => setFiltro('concluidas')}>
          <b>{concluidas.length}</b><span>Concluídas</span>
        </button>
        <button type="button" className={filtro === 'todas' ? 'on' : ''} onClick={() => setFiltro('todas')}>
          <b>{rows.length}</b><span>Todas</span>
        </button>
      </div>

      {!list.length && (
        <div className="card empty"><p style={{ margin: 0 }}>
          {pessoa || termos.length ? <>Nada encontrado{pessoa ? ` para ${pessoa}` : ''}{termos.length ? ` com “${busca.trim()}”` : ''}. <button type="button" className="btn sm ghost" onClick={() => { setPessoa(''); setBusca(''); }}>Limpar filtros</button></>
            : todas.length ? 'Nada aqui agora.' : 'Quando você pedir alguma coisa para a equipe, ela aparece aqui.'}
        </p></div>
      )}
      <div className="alt-list">
        {list.map((r) => <DemandaRowCard key={`${r.kind}:${r.id}`} r={r} today={today} reviewer={reviewer} cores={cores} />)}
      </div>
    </>
  );
}

/** Kim e João: cancelar a demanda (sai da lista de quem faz e do quadro). */
function CancelarBtn({ r, onDone }: { r: DemandaRow; onDone?: () => void }) {
  const me = useMe();
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [busy, setBusy] = useState(false);
  if (me.viewingAs || !(me.owner || (me.sections ?? []).includes('alteracoes'))) return null;
  async function cancelar() {
    const titulo = r.title.startsWith(r.cliente) ? r.title.slice(r.cliente.length).replace(/^ · /, '') || r.title : r.title;
    if (!(await confirm({ title: 'Cancelar demanda?', text: `“${titulo}” (${r.cliente}) sai da lista de ${r.para}. Não dá para desfazer por aqui.`, okLabel: 'Cancelar demanda', danger: true }))) return;
    setBusy(true);
    const x = await cancelarDemanda(r.kind, r.id);
    setBusy(false);
    if (!x.ok) return toast(x.error, 'err');
    toast('Demanda cancelada.');
    onDone?.();
    router.refresh();
  }
  return <button type="button" className="btn sm ghost" disabled={busy} onClick={cancelar}><Icon name="x" />Cancelar demanda</button>;
}

/** Uma demanda na lista: tipo, título, para quem, prazo, entrega, editar, abrir e mensagens. */
export function DemandaRowCard({ r, today, reviewer, showPedidoPor = false, cores, onDone }: { r: DemandaRow; today: string; reviewer: boolean; showPedidoPor?: boolean; cores?: CoresClientes; onDone?: () => void }) {
  return (
      <section className={`card alt-card subi-row cli-cor${r.estado === 'concluida' || r.estado === 'cancelada' ? ' quiet' : ''}${ehEuropa(r.cliente, cores) ? ' europa' : ''}`} style={cardCor(r.cliente, cores)}>
        <div className="alt-body">
          <div className="alt-head">
            <div style={{ minWidth: 0 }}>
              <div className="dem-mini-top" style={{ marginBottom: 4 }}><ClientePill nome={r.cliente} cores={cores} />{ehEuropa(r.cliente, cores) && <span className="eu-selo">⭐ Europa · prioridade</span>}<span className="subi-tag">{r.tipo}</span></div>
              <div className="alt-title">{r.title.startsWith(r.cliente) ? r.title.slice(r.cliente.length).replace(/^ · /, '') || r.title : r.title}</div>
            </div>
            <span className={`status ${r.late ? 'atraso' : r.estado === 'conferir' ? 'alt-rev' : r.estado === 'concluida' ? 'aprovado' : r.estado === 'cancelada' ? '' : 'ajustes'}`}>
              {r.late ? `Atrasada · era ${dayLabel(r.due)}` : r.status}
            </span>
          </div>
          {r.auto && <div className="alt-hand">⚙️ <b>Automático:</b> {r.auto}. Não precisa pedir de novo.</div>}
          <div className="subi-meta">
            <span>Para: <b>{r.para}</b></span>
            {r.due && <span>Prazo: <b style={r.late ? { color: 'var(--late)' } : undefined}>{dayLabel(r.due, true)}</b>{r.due === today && r.estado === 'aberta' ? ' (hoje)' : ''}</span>}
            {r.entregue && <span>Entregue: <b>{fmtDate(r.entregue)}</b></span>}
            <span>Pedido{showPedidoPor && r.pedidoPor ? ` por ${r.pedidoPor}` : ''} em {fmtDate(r.criado)}</span>
          </div>
          <div className="row">
            {(r.estado === 'aberta' || r.estado === 'conferir') && r.kind !== 'tarefa' && <EditarBtn kind={r.kind} id={r.id} />}
            <Link prefetch={false} className={`btn sm ${r.estado === 'conferir' ? '' : 'ghost'}`} href={hrefFor(r, reviewer)}>
              <Icon name={r.estado === 'conferir' ? 'check' : 'eye'} />{r.estado === 'conferir' ? 'Conferir' : 'Abrir'}
            </Link>
            {(r.estado === 'aberta' || r.estado === 'conferir') && <CancelarBtn r={r} onDone={onDone} />}
          </div>
          <Conversa kind={r.kind} id={r.id} />
        </div>
      </section>
  );
}
