'use client';

import { todayYMD } from '@/lib/format';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import type { Rascunho } from '@/lib/reunioes';
import { CargaAviso, useCarga } from '@/components/admin/carga';
import { diaCheio } from '@/lib/carga';
import { aprovarRascunho, descartarRascunho, desconectar, lerAgora, voltarRascunho } from './actions';

export type Conexao = { profile_id: string; account_email: string; connected_at: string; last_sync_at: string | null; last_error: string };
type Pessoa = { id: string; name: string; nickname: string | null };
type C = { id: string; name: string };

const AVISOS: Record<string, [string, boolean]> = {
  ok: ['Gmail conectado! O Aprova passa a ler as anotações das suas reuniões a cada 10 minutos.', false],
  erro: ['Não deu para conectar o Gmail. Tente de novo.', true],
  'sem-refresh': ['O Google não liberou o acesso contínuo. Desconecte o Aprova em myaccount.google.com → Segurança → Apps com acesso e conecte de novo.', true],
  'sem-config': ['O login com o Google ainda não está configurado no servidor.', true],
};

export function ReunioesView({ meId, revisor, aviso, configurado, minha, conexoes, rascunhos, equipe, clientes }: {
  meId: string; revisor: boolean; aviso: string | null; configurado: boolean; minha: Conexao | null; conexoes: Conexao[];
  rascunhos: Rascunho[]; equipe: Pessoa[]; clientes: C[];
}) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!aviso || !AVISOS[aviso]) return;
    toast(AVISOS[aviso][0], AVISOS[aviso][1] ? 'err' : undefined);
    router.replace('/dashboard/reunioes');
  }, [aviso, toast, router]);

  async function ler() {
    setBusy(true);
    const r = await lerAgora();
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(r.info ?? 'Pronto.');
    router.refresh();
  }
  async function sair() {
    if (!(await confirm({ title: <>Desconectar <b>seu Gmail</b>?</>, text: 'O Aprova para de ler as anotações das suas reuniões. Os rascunhos já criados continuam.', okLabel: 'Desconectar', danger: true }))) return;
    const r = await desconectar();
    if (!r.ok) return toast(r.error, 'err');
    toast('Gmail desconectado.');
    router.refresh();
  }

  // rascunhos agrupados por reunião (mais recente primeiro)
  const [verRevisados, setVerRevisados] = useState(false);
  const lista = rascunhos.filter((r) => (verRevisados ? r.status !== 'pendente' : r.status === 'pendente'));
  const grupos = useMemo(() => {
    const m = new Map<string, Rascunho[]>();
    for (const r of lista) m.set(r.nota_id, [...(m.get(r.nota_id) ?? []), r]);
    return [...m.values()].map((g) => g.sort((a, b) => a.ordem - b.ordem));
  }, [lista]);
  const pendentes = rascunhos.filter((r) => r.status === 'pendente').length;
  const nomeDe = (id: string) => equipe.find((p) => p.id === id)?.name ?? 'Alguém da equipe';

  return (
    <>
      <div className="hello">
        <div><p className="eyebrow">Google Meet → demandas</p><h1><b>Reuniões</b></h1></div>
      </div>

      <section className="card rt-pad" style={{ marginBottom: 20, maxWidth: 820 }}>
        <h2 style={{ margin: '0 0 6px', fontSize: 17 }}><Icon name="mail" /> Meu Gmail</h2>
        {minha ? (
          <>
            <p className="small" style={{ margin: '0 0 6px' }}>Conectado: <b>{minha.account_email}</b>. O Aprova lê as <b>Anotações do Gemini</b> das suas reuniões a cada 10 minutos (só leitura, nada é apagado nem enviado).</p>
            <p className="small muted" style={{ margin: '0 0 10px' }} suppressHydrationWarning>
              {minha.last_sync_at ? `Última leitura: ${fmtDate(minha.last_sync_at)}.` : 'Ainda não leu.'}
              {minha.last_error && <span style={{ color: 'var(--late)' }}> Erro na última leitura: {minha.last_error}</span>}
            </p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn sm" disabled={busy} onClick={ler}><Icon name="refresh" />{busy ? 'Lendo…' : 'Ler agora'}</button>
              <a className="btn sm line" href="/api/reunioes/gmail/connect">Conectar outra conta</a>
              <button className="btn sm ghost" onClick={sair}>Desconectar</button>
            </div>
          </>
        ) : (
          <>
            <p className="small" style={{ margin: '0 0 10px' }}>
              Conecte o Gmail em que chegam as <b>Anotações do Gemini</b> das suas reuniões no Google Meet. O Aprova lê só esses e-mails, a cada 10 minutos,
              e transforma as <b>próximas etapas</b> em sugestões de demanda: aparece um aviso no topo do Aprova e chega um e-mail para você (e para a Kim e o João) revisar. É só leitura: nada é apagado nem enviado.
            </p>
            {configurado
              ? <a className="btn" href="/api/reunioes/gmail/connect"><Icon name="mail" />Conectar meu Gmail</a>
              : <p className="small" style={{ color: 'var(--late)', margin: 0 }}>O login com o Google ainda não está configurado no servidor.</p>}
          </>
        )}
        {revisor && (
          <p className="small muted" style={{ margin: '12px 0 0' }}>
            Conectados: {conexoes.length ? conexoes.map((c) => `${nomeDe(c.profile_id).split(' ')[0]} (${c.account_email})`).join(' · ') : 'ninguém ainda'}.
            {' '}Para a equipe conectar, mande o link desta página: <b>/dashboard/reunioes</b>.
          </p>
        )}
      </section>

      {revisor && (
        <>
          <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Rascunhos">
            <button type="button" className={`chip-opt${!verRevisados ? ' on' : ''}`} onClick={() => setVerRevisados(false)}>Para revisar <span className="n">{pendentes}</span></button>
            <button type="button" className={`chip-opt${verRevisados ? ' on' : ''}`} onClick={() => setVerRevisados(true)}>Revisados (14 dias)</button>
          </div>
          {!grupos.length && (
            <div className="card empty"><p style={{ margin: 0 }}>
              {verRevisados ? 'Nada revisado nos últimos 14 dias.' : 'Nenhum rascunho para revisar. Quando uma reunião com Anotações do Gemini terminar, as próximas etapas aparecem aqui em até 10 minutos.'}
            </p></div>
          )}
          <div className="rt-stack">
            {grupos.map((g) => (
              <section key={g[0].nota_id} className="card rt-pad">
                <h3 style={{ margin: '0 0 2px' }}>{g[0].reuniao_notas?.titulo || 'Reunião'}</h3>
                <p className="small muted" style={{ margin: '0 0 12px' }} suppressHydrationWarning>{g[0].reuniao_notas?.recebido_em ? fmtDate(g[0].reuniao_notas.recebido_em) : ''} · {g.length} {g.length === 1 ? 'etapa' : 'etapas'}</p>
                <div style={{ display: 'grid', gap: 12 }}>
                  {g.map((r) => <RascunhoCard key={r.id} r={r} meId={meId} equipe={equipe} clientes={clientes} />)}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function RascunhoCard({ r, meId, equipe, clientes }: { r: Rascunho; meId: string; equipe: Pessoa[]; clientes: C[] }) {
  const router = useRouter();
  const { toast } = useUI();
  const [titulo, setTitulo] = useState(r.titulo);
  const [descricao, setDescricao] = useState(r.descricao);
  const [quem, setQuem] = useState(r.profile_id ?? '');
  const [cliente, setCliente] = useState(r.client_id ?? '');
  const [due, setDue] = useState(r.due_date ?? '');
  const [lembrar, setLembrar] = useState(!r.profile_id);
  const [busy, setBusy] = useState(false);
  // "Concluído": escolher o dia (vem hoje)
  const [quando, setQuando] = useState<string | null>(null);
  const pendente = r.status === 'pendente';
  // limite de demandas por dia de quem vai fazer
  const carga = useCarga(equipe.map((p) => p.id));
  const [urgente, setUrgente] = useState(false);
  const cheio = !!quem && !!due && diaCheio(carga, quem, due);

  async function aprovar() {
    setBusy(true);
    const res = await aprovarRascunho({ id: r.id, titulo, descricao, profileId: quem, clientId: cliente, due, lembrar: lembrar && !!quem, urgente });
    setBusy(false);
    if (!res.ok) return toast(res.error, 'err');
    toast(`Tarefa criada para ${equipe.find((p) => p.id === quem)?.name.split(' ')[0] ?? 'a pessoa'}.`);
    if (res.info) toast(res.info, 'err');
    router.refresh();
  }
  async function descartar(concluido = false) {
    setBusy(true);
    const res = await descartarRascunho(r.id, concluido, quando ?? '');
    setBusy(false);
    if (!res.ok) return toast(res.error, 'err');
    if (concluido) { toast('Marcado como concluído.'); setQuando(null); }
    router.refresh();
  }
  async function voltar() {
    const res = await voltarRascunho(r.id);
    if (!res.ok) return toast(res.error, 'err');
    router.refresh();
  }

  if (!pendente) {
    return (
      <div className="ed-item" style={{ borderBottom: 0, padding: 0 }}>
        <div className="ed-info"><b>{r.titulo}</b><div className="small muted">[{r.nome_google}] · {r.status === 'aprovado' ? `virou tarefa · ${r.revisado_por}` : r.status === 'concluido' ? `✅ concluído${r.concluido_em ? ` em ${r.concluido_em.slice(8, 10)}/${r.concluido_em.slice(5, 7)}` : ''} · ${r.revisado_por}` : `descartado · ${r.revisado_por}`}</div></div>
        {(r.status === 'descartado' || r.status === 'concluido') && <button className="btn sm ghost" onClick={voltar}>Voltar para revisar</button>}
      </div>
    );
  }
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 14 }}>
      <div className="small muted" style={{ marginBottom: 6 }}>No Gemini: <b>[{r.nome_google}]</b>{!r.profile_id && ' · não reconheci quem é: escolha abaixo'}</div>
      <div className="field"><label htmlFor={`t-${r.id}`}>Tarefa</label>
        <input id={`t-${r.id}`} className="input" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} />
      </div>
      <div className="field"><label htmlFor={`d-${r.id}`}>Detalhes</label>
        <textarea id={`d-${r.id}`} className="input" rows={3} value={descricao} maxLength={3500} onChange={(e) => setDescricao(e.target.value)} />
      </div>
      <div className="row2">
        <div className="field"><label htmlFor={`q-${r.id}`}>Quem faz</label>
          <select id={`q-${r.id}`} className="input" value={quem} onChange={(e) => setQuem(e.target.value)}>
            <option value="">Escolha…</option>
            {equipe.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === meId ? ' (você)' : ''}</option>)}
          </select>
          {quem && quem !== r.profile_id && (
            <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
              <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} /> Lembrar: “{r.nome_google}” é {equipe.find((p) => p.id === quem)?.name.split(' ')[0]}
            </label>
          )}
        </div>
        <div className="field"><label htmlFor={`p-${r.id}`}>Prazo <span className="muted small">(opcional)</span></label>
          <input id={`p-${r.id}`} className="input" type="date" value={due} onChange={(e) => { setDue(e.target.value); setUrgente(false); }} />
          {quem && <CargaAviso who={equipe.find((p) => p.id === quem)?.name ?? 'A pessoa'} id={quem} due={due} carga={carga} urgente={urgente} setUrgente={setUrgente} />}
        </div>
      </div>
      <div className="field"><label htmlFor={`c-${r.id}`}>Cliente <span className="muted small">(opcional)</span></label>
        <select id={`c-${r.id}`} className="input" value={cliente} onChange={(e) => setCliente(e.target.value)}>
          <option value="">Interno (sem cliente)</option>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn sm" disabled={busy || (cheio && !urgente)} onClick={aprovar}><Icon name="check" />Aprovar e criar tarefa</button>
        {quando == null ? (
          <>
            <button className="btn sm line" disabled={busy} onClick={() => setQuando(todayYMD())}><Icon name="check" />Concluído</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => descartar()}><Icon name="x" />Descartar</button>
          </>
        ) : (
          <span className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="small" htmlFor={`cq-${r.id}`}>Concluído em</label>
            <input id={`cq-${r.id}`} className="input" type="date" style={{ width: 'auto' }} max={todayYMD()} value={quando} onChange={(e) => setQuando(e.target.value)} />
            <button className="btn sm" disabled={busy || !quando} onClick={() => descartar(true)}><Icon name="check" />Confirmar</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => setQuando(null)}>Voltar</button>
          </span>
        )}
      </div>
    </div>
  );
}
