'use client';

import { EdicaoChat } from './edicao-chat';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { Linkify } from '@/components/linkify';
import { copyText, useUI } from '@/components/ui';
import { firstName, fmtDate, monthLabel } from '@/lib/format';
import { dayLabel } from '@/lib/alteracoes';
import { EDICAO_STATUS, type EdicaoPedido } from '@/lib/edicoes';
import { apagarPedidoEdicao, pedirAlteracaoEdicao, pedirEdicao, validarEdicao } from '@/app/dashboard/demandas/edicoes-actions';
import { addDays } from '@/lib/alteracoes';
import { useMe } from './me';

export type Editora = { id: string; nome: string; token: string };

function linkDaEditora(e: Editora) {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
  return `${base}/edicoes/${e.token}`;
}

/** Botão para copiar o link da página da editora (é onde ela vê os pedidos). */
export function CopiarLinkEditora({ editora }: { editora: Editora }) {
  const { toast } = useUI();
  return (
    <button type="button" className="btn sm ghost" onClick={async () => {
      const ok = await copyText(linkDaEditora(editora));
      toast(ok ? `Link da ${firstName(editora.nome)} copiado.` : 'Não deu para copiar.', ok ? undefined : 'err');
    }}><Icon name="copy" />Copiar link da {firstName(editora.nome)}</button>
  );
}

/** Nova demanda → Pedir edição de vídeo. */
export function PedirEdicao({ editora, clients, today, onDone, preset }: {
  editora: Editora; clients: { id: string; name: string }[]; today: string; onDone?: () => void;
  /** já vem preenchido (ex.: da demanda de direcionar os sazonais) */
  preset?: { cliente: string; material: string; briefing?: string } | null;
}) {
  const router = useRouter();
  const { toast } = useUI();
  const OUTRO = '__outro__';
  const [cliente, setCliente] = useState(preset?.cliente ?? '');
  const [outro, setOutro] = useState('');
  const [titulo, setTitulo] = useState('');
  const [briefing, setBriefing] = useState(preset?.briefing ?? '');
  const [material, setMaterial] = useState(preset?.material ?? '');
  const [prazo, setPrazo] = useState('');
  const [busy, setBusy] = useState(false);
  const nome = firstName(editora.nome);

  async function submit() {
    const cli = cliente === OUTRO ? outro.trim() : cliente;
    if (!cli) return toast(cliente === OUTRO ? 'Escreva o nome do cliente.' : 'Escolha o cliente.', 'err');
    if (!titulo.trim()) return toast('Dê um nome para o vídeo.', 'err');
    if (!prazo) return toast('Escolha o prazo de entrega.', 'err');
    setBusy(true);
    const r = await pedirEdicao({ editoraId: editora.id, cliente: cli, clientId: clients.find((c) => c.name === cli)?.id ?? null, titulo, briefing, material, prazo });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Pedido enviado para a ${nome} · entrega até ${dayLabel(prazo)}`);
    router.refresh();
    onDone?.();
  }

  return (
    <div className="card rt-pad">
      <div className="row2">
        <div className="field"><label htmlFor="pe-cli">Cliente</label>
          <select id="pe-cli" className="input" value={cliente} onChange={(e) => setCliente(e.target.value)}>
            <option value="">Escolha…</option>
            {clients.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            <option value={OUTRO}>Outro (escrever o nome)</option>
          </select>
          {cliente === OUTRO && <input className="input" value={outro} maxLength={120} autoFocus aria-label="Nome do cliente" onChange={(e) => setOutro(e.target.value)} placeholder="Nome do cliente" />}
        </div>
        <div className="field"><label htmlFor="pe-prazo">Prazo de entrega</label>
          <input id="pe-prazo" className="input" type="date" min={today} value={prazo} onChange={(e) => setPrazo(e.target.value)} />
        </div>
      </div>
      <div className="field"><label htmlFor="pe-tit">Qual vídeo?</label>
        <input id="pe-tit" className="input" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Reels skincare · gravação 05/12" />
      </div>
      <div className="field"><label htmlFor="pe-brief">Como editar <span className="muted small">(opcional)</span></label>
        <textarea id="pe-brief" className="input" rows={4} value={briefing} maxLength={4000} onChange={(e) => setBriefing(e.target.value)} placeholder="Cortes, legenda, música, referência, duração…" />
      </div>
      <div className="field"><label htmlFor="pe-mat">Link do material bruto <span className="muted small">(Drive)</span></label>
        <input id="pe-mat" className="input" type="url" inputMode="url" value={material} maxLength={1000} onChange={(e) => setMaterial(e.target.value)} placeholder="https://drive.google.com/…" />
        <span className="hint">A {nome} vê o pedido na página dela, marca “Editando” e entrega colando o link do vídeo pronto.</span>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <CopiarLinkEditora editora={editora} />
        <button className="btn" disabled={busy} onClick={submit}><Icon name="send" />{busy ? 'Enviando…' : `Pedir para a ${nome}`}</button>
      </div>
    </div>
  );
}

/** Que eu pedi → pedidos de edição com o status (Na fila · Editando · Entregue). */
export function EdicoesPedidas({ editora, pedidos, today }: { editora: Editora; pedidos: EdicaoPedido[]; today: string }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const nome = firstName(editora.nome);
  const [verEntregues, setVerEntregues] = useState(false);
  // veio do aviso de mensagem (?conversa=edicao:<id>) de um vídeo já entregue: abre a aba Entregues
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('conversa') ?? '';
    if (c.startsWith('edicao:') && pedidos.some((p) => p.id === c.slice(7) && p.status === 'entregue')) setVerEntregues(true);
  }, [pedidos]);
  // para fazer: por urgência (prazo mais próximo primeiro; atrasados no topo; sem prazo no fim)
  const abertos = pedidos.filter((p) => p.status !== 'entregue')
    .sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || a.created_at.localeCompare(b.created_at));
  // entregues: o mais recente primeiro
  const entregues = pedidos.filter((p) => p.status === 'entregue').sort((a, b) => (b.entregue_em ?? '').localeCompare(a.entregue_em ?? ''));
  const lista = verEntregues ? entregues : abertos;
  const n = (s: EdicaoPedido['status']) => pedidos.filter((p) => p.status === s).length;

  // pedir alteração num vídeo entregue: volta para ela com a tarja
  const [alt, setAlt] = useState<string | null>(null);
  const [altTexto, setAltTexto] = useState('');
  const [altPrazo, setAltPrazo] = useState(addDays(today, 1));
  const [altBusy, setAltBusy] = useState(false);
  async function enviarAlteracao(p: EdicaoPedido) {
    setAltBusy(true);
    const r = await pedirAlteracaoEdicao(p.id, altTexto, altPrazo);
    setAltBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Alteração pedida. Voltou para a ${nome} editar.`);
    setAlt(null); setAltTexto('');
    router.refresh();
  }

  const dona = !!useMe().owner && !useMe().viewingAs;
  async function validar(p: EdicaoPedido) {
    const r = await validarEdicao(p.id);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Validado. Foi para a fila da ${nome}.`);
    router.refresh();
  }

  async function apagar(p: EdicaoPedido) {
    const ok = await confirm({ title: <>Apagar <b>este pedido</b>?</>, text: `${p.cliente} · ${p.titulo}`, okLabel: 'Apagar', danger: true });
    if (!ok) return;
    const r = await apagarPedidoEdicao(p.id);
    if (!r.ok) return toast(r.error, 'err');
    toast('Pedido apagado.');
    router.refresh();
  }

  return (
    <section className="card rt-pad" style={{ marginBottom: 18 }}>
      <div className="rp-head" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 16, color: 'var(--ink)' }}><Icon name="video" /> Edições com a {nome}</h2>
        <div className="row" style={{ gap: 6 }}>
          <CopiarLinkEditora editora={editora} />
          <a className="btn sm" href="/dashboard/demandas?aba=nova&novo=edicao"><Icon name="plus" />Pedir edição</a>
        </div>
      </div>
      <div className="chips" style={{ marginBottom: 10 }} role="group" aria-label="Status das edições">
        <button type="button" className={`chip-opt${!verEntregues ? ' on' : ''}`} onClick={() => setVerEntregues(false)}>
          {n('validar') > 0 && <>Validar <span className="n">{n('validar')}</span> · </>}Na fila <span className="n">{n('pedido')}</span> · Editando <span className="n">{n('editando')}</span>
        </button>
        <button type="button" className={`chip-opt${verEntregues ? ' on' : ''}`} onClick={() => setVerEntregues(true)}>
          Entregues <span className="n">{entregues.length}</span>
        </button>
      </div>
      {!lista.length && <p className="muted small" style={{ margin: 0 }}>{verEntregues ? 'Nenhuma edição entregue nos últimos 60 dias.' : `Nada com a ${nome} agora.`}</p>}
      <div className="ed-lista" style={{ padding: 0 }}>
        {lista.map((p) => {
          const late = p.status !== 'entregue' && !!p.prazo && p.prazo < today;
          const st = EDICAO_STATUS[p.status];
          return (
            <div key={p.id} className="ed-item" style={{ alignItems: 'flex-start' }}>
              <div className="ed-info">
                <b>{p.cliente}</b> · {p.titulo}
                <div className="muted small" suppressHydrationWarning>
                  {p.prazo && <>Prazo <b style={late ? { color: 'var(--late)' } : undefined}>{dayLabel(p.prazo)}</b> · </>}
                  {p.status === 'entregue' && p.entregue_em ? <>Entregue {fmtDate(p.entregue_em)}</> : <>Pedido {fmtDate(p.created_at)}</>}
                  {p.material_link && <> · <a className="rt-link" href={p.material_link} target="_blank" rel="noreferrer">material</a></>}
                </div>
                {p.status !== 'entregue' && p.alteracao_em && (
                  <div className="ed-alt"><b>Foi pedida alteração{(p.alteracao_n ?? 0) > 1 ? ` (${p.alteracao_n}ª vez)` : ''}:</b> <Linkify text={p.alteracao_pedido ?? ''} />
                    {p.entrega_link && <> · <a className="rt-link" href={p.entrega_link} target="_blank" rel="noreferrer">versão anterior</a></>}</div>
                )}
                {p.pergunta && (
                  <div className={`ed-perg${p.resposta ? ' ok' : ''}`} style={{ marginTop: 8 }}>
                    <b>{p.pergunta}</b>{' '}
                    {p.resposta
                      ? <>· {nome} respondeu: <b>{p.pergunta_mes && /^\d{4}-\d{2}$/.test(p.resposta) ? monthLabel(p.resposta) : p.resposta}</b></>
                      : <>· aguardando a resposta da {nome}</>}
                  </div>
                )}
                {p.briefing && <div className="small" style={{ marginTop: 4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={p.briefing} /></div>}
                {p.status === 'validar'
                  ? <div className="small muted" style={{ marginTop: 6 }}>Pedido por {p.criado_por_nome}. A {nome} só recebe depois que a Kim validar.</div>
                  : <EdicaoChat pedidoId={p.id} editora={editora.nome} />}
                {alt === p.id && (
                  <div className="field" style={{ marginTop: 10, marginBottom: 0 }}>
                    <label htmlFor={`alt-${p.id}`}>O que precisa alterar</label>
                    <textarea id={`alt-${p.id}`} className="textarea" rows={3} autoFocus value={altTexto} onChange={(e) => setAltTexto(e.target.value)}
                      placeholder="Ex.: Tirar a música, cortar os 3 primeiros segundos e trocar a foto do final." />
                    <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <label className="small" htmlFor={`altp-${p.id}`}>Prazo</label>
                      <input id={`altp-${p.id}`} className="input" type="date" min={today} value={altPrazo} onChange={(e) => setAltPrazo(e.target.value)} style={{ maxWidth: 180 }} />
                      <button className="btn sm" disabled={altBusy || !altTexto.trim()} onClick={() => enviarAlteracao(p)}><Icon name="send" />{altBusy ? 'Enviando…' : `Mandar para a ${nome}`}</button>
                      <button className="btn sm ghost" onClick={() => setAlt(null)}>Cancelar</button>
                    </div>
                    <span className="hint">Volta para a fila dela com a tarja “Foi pedida alteração”. Não conta como edição nova.</span>
                  </div>
                )}
              </div>
              <div className="ed-acoes">
                <span className={`status ${late ? 'atraso' : st.cls}`}>{late ? 'Atrasada' : st.label}</span>
                {p.status === 'entregue' && p.entrega_link && <a className="btn sm" href={p.entrega_link} target="_blank" rel="noreferrer"><Icon name="play" />Ver vídeo</a>}
                {p.status === 'entregue' && alt !== p.id && <button className="btn sm line" onClick={() => { setAlt(p.id); setAltTexto(''); setAltPrazo(addDays(today, 1)); }}><Icon name="edit" />Pedir alteração</button>}
                {p.status === 'validar' && dona && <button className="btn sm" onClick={() => validar(p)}><Icon name="check" />Validar e mandar para a {nome}</button>}
                {p.status !== 'entregue' && <button className="btn line sm" aria-label="Apagar pedido" title="Apagar pedido" onClick={() => apagar(p)}><Icon name="trash" /></button>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
