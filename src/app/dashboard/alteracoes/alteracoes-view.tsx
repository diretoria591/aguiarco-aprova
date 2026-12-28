'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icon';
import { Modal, useUI } from '@/components/ui';
import { UploadForm } from '@/components/admin/upload-form';
import { AskBox, ClientTabs, MediaModal, MediaStrip, ObsBox, Thumb, Trail } from '@/components/admin/alteracoes-ui';
import { TYPES } from '@/lib/constants';
import { fmtDate } from '@/lib/format';
import { isLooseLink, splitMedia } from '@/lib/media';
import { currentEtapa, dayLabel, etapasOf, type Alteracao, type Doer } from '@/lib/alteracoes';
import type { Client, Post, PostFormat, PostMedia } from '@/lib/types';
import { approveAlteracao, cancelAlteracao, declinarMaterial, encerrarSemUsar, editarRevisao, sendBack, sendInternalToClient, validarReeditado } from './actions';
import { ForwardPicker } from '@/components/admin/forward-picker';
import { baseMaterial } from '@/app/dashboard/demandas/demandas-view';
import { Linkify } from '@/components/linkify';
import { TextoGrifo } from '@/components/texto-grifo';

export type Aba = 'encaminhar' | 'equipe' | 'revisar';
type AltRow = Alteracao & { posts: Post & { publish_at?: string | null }; clients: Client };
type Pedido = { post: Post & { publish_at?: string | null }; client: Client; ask: { content: string; author_name: string; created_at: string } | null; publish: string | null; internal?: boolean; editora?: { nome: string; prazo: string | null; status: string; autoria?: string } | null; editoraNao?: string | null };
type Editora = { id: string; nome: string };

const ABAS: { key: Aba; label: string; hint: string }[] = [
  { key: 'encaminhar', label: 'Para encaminhar', hint: 'Pedidos do cliente (e os da equipe, antes de enviar) esperando você escolher quem faz.' },
  { key: 'equipe', label: 'Com a equipe', hint: 'Alterações que alguém está fazendo agora.' },
  { key: 'revisar', label: 'Para revisar', hint: 'A equipe terminou: confira e envie ao cliente.' },
];

export function AlteracoesView({ aba, cliente, board, doers, editoras = [], today, counts }: {
  aba: Aba; cliente: string | null; today: string; doers: Doer[]; editoras?: Editora[];
  board: { pedidos: Pedido[]; fazendo: AltRow[]; revisao: AltRow[]; error: string | null };
  counts: Record<Aba, number>;
}) {
  // clientes da aba atual (com quantos itens cada um tem)
  const list: { client: Client; key: string }[] = aba === 'encaminhar'
    ? board.pedidos.map((p) => ({ client: p.client, key: p.post.id }))
    : (aba === 'equipe' ? board.fazendo : board.revisao).map((a) => ({ client: a.clients, key: a.id }));
  const clients = useMemo(() => {
    const m = new Map<string, { id: string; name: string; logo_url: string | null; n: number; late: number }>();
    for (const { client } of list) {
      const c = m.get(client.id) ?? { id: client.id, name: client.name, logo_url: client.logo_url, n: 0, late: 0 };
      c.n++;
      m.set(client.id, c);
    }
    if (aba === 'equipe') for (const a of board.fazendo) {
      const e = currentEtapa(a);
      if (e?.due_date && e.due_date < today) m.get(a.client_id)!.late++;
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }, [list, aba, board.fazendo, today]);
  const current = clients.find((c) => c.id === cliente)?.id ?? clients[0]?.id ?? null;
  const href = (a: Aba, c?: string | null) => `/dashboard/alteracoes?aba=${a}${c ? `&cliente=${c}` : ''}`;

  return (
    <>
      <div className="hello">
        <div><p className="eyebrow">Pedidos dos clientes e da equipe</p><h1><b>Alterações</b></h1></div>
      </div>
      {board.error && <div className="card empty" style={{ marginBottom: 16 }}><p style={{ margin: 0 }}>Não foi possível carregar: {board.error}</p></div>}

      <div className="tabs" role="tablist">
        {ABAS.map((t) => (
          <Link prefetch={false} key={t.key} href={href(t.key)} className={`tab${t.key === aba ? ' on' : ''}`} role="tab" aria-selected={t.key === aba}>
            {t.label}<span className={`n${counts[t.key] && t.key !== 'equipe' ? ' hot' : ''}`}>{counts[t.key]}</span>
          </Link>
        ))}
      </div>
      <p className="muted small" style={{ margin: '-8px 0 14px' }}>{ABAS.find((t) => t.key === aba)!.hint}</p>

      <ClientTabs clients={clients} current={current} hrefFor={(id) => href(aba, id)} />

      {!current && (
        <div className="card empty"><p style={{ margin: 0 }}>
          {aba === 'encaminhar' ? 'Nenhum pedido de alteração esperando. Quando um cliente (ou a equipe, ao cadastrar um material) pedir, ele aparece aqui.'
            : aba === 'equipe' ? 'Ninguém está fazendo alteração agora.' : 'Nada para revisar agora.'}
        </p></div>
      )}

      <div className="alt-list">
        {aba === 'encaminhar' && board.pedidos.filter((p) => p.client.id === current).map((p) => (
          <PedidoCard key={p.post.id} p={p} doers={doers} editoras={editoras} today={today} />
        ))}
        {aba === 'equipe' && board.fazendo.filter((a) => a.client_id === current).map((a) => (
          <EquipeCard key={a.id} a={a} today={today} />
        ))}
        {aba === 'revisar' && board.revisao.filter((a) => a.client_id === current).map((a) => (
          <RevisarCard key={a.id} a={a} today={today} />
        ))}
      </div>
    </>
  );
}

const fmtLabel = (f: string) => TYPES[f as PostFormat]?.label ?? f;
const sortedItems = (media: PostMedia[]) => splitMedia([...media].sort((a, b) => a.order_index - b.order_index));

/** Miniatura principal (clicável) + fileira com todos os arquivos para achar o que o cliente pediu. */
function CoverThumb({ post }: { post: Post }) {
  const [open, setOpen] = useState(false);
  const items = sortedItems(post.post_media).items;
  return (
    <>
      <Thumb m={items[0] ?? null} tag={`v${post.version}`} onOpen={() => setOpen(true)} label="Abrir o material" />
      {open && <MediaModal items={items} start={0} title={`“${post.title}” · versão ${post.version}`} onClose={() => setOpen(false)} />}
    </>
  );
}

function Material({ post }: { post: Post }) {
  const items = sortedItems(post.post_media).items;
  if (items.length < 2) return null;
  return (
    <div className="alt-mat">
      <span className="eyebrow">Material da versão {post.version} · clique para abrir</span>
      <MediaStrip items={items} title={`“${post.title}”`} small />
    </div>
  );
}

function PostHead({ post, status }: { post: Post; status: React.ReactNode }) {
  return (
    <div className="alt-head">
      <div style={{ minWidth: 0 }}>
        <div className="alt-title">{fmtLabel(post.format)} “{post.title}”</div>
        <div className="small muted">Versão {post.version}</div>
      </div>
      {status}
    </div>
  );
}

/* ---------- Para encaminhar ---------- */

function PedidoCard({ p, doers, editoras, today }: { p: Pedido; doers: Doer[]; editoras: Editora[]; today: string }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [mine, setMine] = useState(false);
  const [agendar, setAgendar] = useState(false);
  const [recado, setRecado] = useState('');
  const [busy, setBusy] = useState(false);
  async function declinar() {
    if (!(await confirm({
      title: 'Declinar este material?',
      text: `“${p.post.title}” fica como reprovado pelo cliente e sai da fila de alterações. Ninguém da equipe recebe nada para fazer.`,
      okLabel: 'Declinar material', danger: true,
    }))) return;
    const r = await declinarMaterial({ postId: p.post.id });
    if (!r.ok) return toast(r.error, 'err');
    toast('Material declinado: ficou como reprovado');
    router.refresh();
  }
  async function mandarAgendar() {
    setBusy(true);
    const r = await validarReeditado({ postId: p.post.id, note: recado, semAlterar: true });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Aprovado e enviado para agendar, com o pedido do cliente junto');
    if (r.warning) toast(r.warning, 'err');
    setAgendar(false);
    router.refresh();
  }
  async function sendAsIs() {
    if (!(await confirm({ title: 'Enviar ao cliente sem alterar?', text: `“${p.post.title}” vai para aguardando aprovação do jeito que foi cadastrado.`, okLabel: 'Enviar ao cliente' }))) return;
    const r = await sendInternalToClient(p.post.id);
    if (!r.ok) return toast(r.error, 'err');
    toast('Enviado ao cliente');
    router.refresh();
  }
  return (
    <section className="card alt-card">
      <div className="alt-row">
        <CoverThumb post={p.post} />
        <div className="alt-body">
          <PostHead post={p.post} status={p.editora ? <span className="status ajustes">Com a {p.editora.nome.split(' ')[0]} · edição</span> : p.internal ? <span className="status ajustes">Pedido da equipe · o cliente não vê</span> : <span className="status pendente">Escolher quem faz</span>} />
          <div className="small muted">
            {p.ask ? <>Pedido {fmtDate(p.ask.created_at)} por {p.ask.author_name}</> : p.internal ? <>Cadastrado {fmtDate(p.post.created_at)}</> : null}
            {p.publish ? <> · Publicação <b>{dayLabel(p.publish, true)}</b></> : <> · Sem data de publicação</>}
            {' · '}<Link prefetch={false} href={`/dashboard/clientes/${p.client.id}?post=${p.post.id}`}>Ver conteúdo e conversa</Link>
          </div>
          <AskBox text={p.ask?.content ?? ''} by={p.internal ? p.ask?.author_name ?? 'Equipe' : null} />
          <Material post={p.post} />
          {p.internal ? (
            <div className="alt-self">
              <button type="button" className="btn line sm" onClick={sendAsIs}><Icon name="send" />Enviar ao cliente assim mesmo</button>
              <span className="small muted">O cliente ainda não vê este material. Encaminhe para a equipe alterar ou, se mudou de ideia, envie como está.</span>
            </div>
          ) : <>
            <div className="alt-self alt-atalhos">
              <button type="button" className="btn line sm" onClick={() => setAgendar(true)}><Icon name="calendar" />Aprovado: mandar para agendar</button>
              <button type="button" className="btn danger sm" onClick={declinar}><Icon name="x" />Declinar: cliente reprovou</button>
              <span className="small muted">O pedido é para a hora de agendar (música, horário, marcar perfil…)? Mande direto para quem agenda. O cliente não quer este material? Decline.</span>
            </div>
            <div className="alt-self">
              <button type="button" className="btn line sm" onClick={() => setMine(true)}><Icon name="check" />Já reeditei o material</button>
              <span className="small muted">Você mesma fez a alteração? Suba a versão nova e escolha: reenviar para o cliente aprovar ou já validar e mandar para agendar.</span>
            </div>
          </>}
          {p.editora ? (
            <p className="small muted alt-pick">
              <Icon name="play" /> Pedido de alteração no painel de edição da <b>{p.editora.nome.split(' ')[0]}</b>
              {p.editora.prazo ? <> · prazo <b>{dayLabel(p.editora.prazo)}</b></> : null}
              {p.editora.status === 'editando' ? ' · ela já está editando' : ''}{p.editora.autoria === 'pendente' ? ' · esperando ela confirmar que editou este vídeo' : ''}.
              {' '}Quando ela entregar, você recebe a demanda “Subir alteração” com o link do vídeo.
            </p>
          ) : <>
            {p.editoraNao && (
              <p className="small alt-pick" style={{ color: 'var(--late)' }}>
                <Icon name="alert" /> A <b>{p.editoraNao.split(' ')[0]}</b> disse que não editou este vídeo. Escolha outra pessoa da equipe.
              </p>
            )}
            <ForwardPicker postId={p.post.id} publish={p.publish} doers={doers}
              editoras={p.editoraNao ? editoras.filter((e) => e.nome !== p.editoraNao) : editoras} today={today} />
          </>}
        </div>
      </div>
      {agendar && (
        <Modal title={<>Mandar <b>para agendar</b></>} onClose={() => setAgendar(false)}>
          <p className="muted" style={{ margin: '0 0 12px' }}>
            “{p.post.title}” fica <b>aprovado</b> do jeito que está e vai para a fila de agendamento.
            O pedido do cliente vai junto, para quem agendar fazer na hora (por exemplo, a música ou marcar o perfil).
          </p>
          {p.ask?.content && <AskBox text={p.ask.content} by={null} />}
          <label className="small" style={{ display: 'block', margin: '12px 0 6px', fontWeight: 600 }}>Recado para quem agenda (opcional)</label>
          <textarea className="textarea" rows={3} value={recado} onChange={(e) => setRecado(e.target.value)} placeholder="Ex.: usar a música que ela mandou no WhatsApp" />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn ghost" onClick={() => setAgendar(false)}>Voltar</button>
            <button type="button" className="btn" disabled={busy} onClick={mandarAgendar}><Icon name="calendar" />Aprovar e mandar para agendar</button>
          </div>
        </Modal>
      )}
      {mine && (
        <UploadForm
          client={p.client}
          material={p.post}
          onClose={() => setMine(false)}
          direct={{
            onValidate: async (note) => {
              const r = await validarReeditado({ postId: p.post.id, note });
              if (!r.ok) { toast(r.error, 'err'); return false; }
              toast('Validado e enviado para a fila de agendamento');
              if (r.warning) toast(r.warning, 'err');
              return true;
            },
          }}
        />
      )}
    </section>
  );
}

/** Quem da equipe pediu (pedido feito antes de enviar ao cliente). */
const askBy = (a: AltRow) => (a.origem === 'equipe' ? a.posts.internal_request_by || a.created_by_name : null);

/* ---------- Com a equipe ---------- */

function EquipeCard({ a, today }: { a: AltRow; today: string }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const e = currentEtapa(a);
  const late = !!e?.due_date && e.due_date < today;
  async function cancel() {
    if (!(await confirm({ title: 'Cancelar este encaminhamento?', text: 'O que a equipe já fez é descartado e o pedido volta para “Para encaminhar”.', okLabel: 'Cancelar encaminhamento', danger: true }))) return;
    const r = await cancelAlteracao(a.id);
    if (!r.ok) return toast(r.error, 'err');
    toast('Encaminhamento cancelado');
    router.refresh();
  }
  return (
    <section className="card alt-card">
      <div className="alt-row">
        <CoverThumb post={a.posts} />
        <div className="alt-body">
          <PostHead post={a.posts} status={late ? <span className="status atraso">Atrasada</span> : <span className="status ajustes">Com {e?.name ?? 'a equipe'}</span>} />
          <div className="small muted">Encaminhado por {a.created_by_name} {fmtDate(a.created_at)}{a.publish_date ? <> · Publicação <b>{dayLabel(a.publish_date, true)}</b></> : null}</div>
          <Trail etapas={a.alteracao_etapas} review={false} today={today} />
          <AskBox text={a.request_text} by={askBy(a)} />
          <Material post={a.posts} />
          <ObsBox text={a.forward_note} by={a.created_by_name} />
          {a.review_note && <div className="alt-back"><b>Recado da revisão:</b> <Linkify text={a.review_note} /></div>}
          <div className="row">
            <Link prefetch={false} className="btn line sm" href={`/dashboard/clientes/${a.client_id}?post=${a.post_id}`}><Icon name="eye" />Ver conteúdo e conversa</Link>
            <button type="button" className="btn line sm" onClick={cancel}><Icon name="x" />Cancelar encaminhamento</button>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Para revisar ---------- */

/** Como fica a versão montada (antes de ir para o cliente). */
function planMedia(a: AltRow): PostMedia[] {
  const live = new Map(a.posts.post_media.map((m) => [m.id, m]));
  const staged = new Map((a.alteracao_media ?? []).map((m) => [m.id, m]));
  return (a.plan?.items ?? []).flatMap((r) => {
    const m = r.src === 'live' ? live.get(r.id) : staged.get(r.id);
    return m ? [m as PostMedia] : [];
  });
}

function RevisarCard({ a, today }: { a: AltRow; today: string }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [msg, setMsg] = useState('');
  const [back, setBack] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const before = sortedItems(a.posts.post_media).items;
  const after = planMedia(a);
  const live = new Set(a.posts.post_media.map((m) => m.id));
  const captionChanged = !!a.plan && a.plan.caption !== a.posts.caption;
  const etapas = etapasOf(a);
  const internal = a.origem === 'equipe';
  const beforeLabel = internal ? 'Como foi cadastrado' : `Antes · v${a.posts.version}`;
  const afterLabel = internal ? 'Como vai para o cliente' : `Depois · v${a.posts.version + 1}`;

  const soltos = after.filter((m) => isLooseLink(m));
  const [editar, setEditar] = useState(false);
  const material = useMemo(() => baseMaterial(a), [a]);
  async function approve() {
    if (soltos.length && !(await confirm({
      title: 'ATENÇÃO: tem link no material',
      text: `${soltos.length === 1 ? 'Um item do material é um link' : `${soltos.length} itens do material são links`} (documento, planilha ou pasta), não imagem nem vídeo. Se você enviar assim, a cliente recebe esse link como se fosse um slide. O certo é voltar para quem fez e pedir para tirar.`,
      okLabel: 'Enviar mesmo assim', danger: true,
    }))) return;
    setBusy(true);
    const r = await approveAlteracao({ alteracaoId: a.id, message: msg });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(internal ? 'Enviado ao cliente para aprovação' : 'Nova versão enviada ao cliente');
    router.refresh();
  }
  // já resolvido com o cliente fora do Aprova (WhatsApp): só marca como feito
  async function feitoSemEnviar() {
    const ok = await confirm({
      title: 'Marcar como feito, sem enviar ao cliente?',
      text: 'Use quando já foi resolvido com o cliente pelo WhatsApp (ele pediu ou aprovou por lá). A versão nova entra no conteúdo, ele fica aprovado e vai para a fila de agendamento. O cliente não recebe nada pelo Aprova.',
      okLabel: 'Marcar como feito',
    });
    if (!ok) return;
    setBusy(true);
    const r = await approveAlteracao({ alteracaoId: a.id, message: msg, semEnviar: true });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Marcado como feito. Foi para a fila de agendamento.');
    if (r.warning) toast(r.warning, 'err');
    router.refresh();
  }
  async function semUsar(motivo: 'reprovou' | 'postou_outro') {
    const ok = await confirm(motivo === 'reprovou'
      ? { title: 'O cliente reprovou pelo WhatsApp?', text: 'A alteração é encerrada e o conteúdo fica como reprovado. Ele não vai para o cliente nem para o agendamento.', okLabel: 'Marcar como reprovado', danger: true }
      : { title: 'O cliente postou outro do jeito dele?', text: 'A alteração é encerrada e este conteúdo fica como reprovado (não vai ser usado). Ele não vai para o cliente nem para o agendamento.', okLabel: 'Encerrar este conteúdo', danger: true });
    if (!ok) return;
    setBusy(true);
    const r = await encerrarSemUsar({ alteracaoId: a.id, motivo });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Encerrado. O conteúdo ficou como reprovado.');
    router.refresh();
  }
  async function sendBackTo() {
    if (!back) return;
    setBusy(true);
    const r = await sendBack({ alteracaoId: a.id, etapaId: back, note });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Voltou para ${etapas.find((e) => e.id === back)?.name ?? 'a pessoa'}`);
    if (r.warning) toast(r.warning, 'err');
    router.refresh();
  }

  return (
    <section className="card alt-card">
      <div className="alt-body">
        <PostHead post={a.posts} status={<span className="status alt-rev">{internal ? 'Para revisar · o cliente ainda não viu' : 'Para revisar'}</span>} />
        <div className="small muted">{a.publish_date ? <>Publicação <b>{dayLabel(a.publish_date, true)}</b> · </> : null}<Link prefetch={false} href={`/dashboard/clientes/${a.client_id}?post=${a.post_id}`}>Ver conteúdo e conversa</Link></div>
        <Trail etapas={a.alteracao_etapas} review today={today} />
        <AskBox text={a.request_text} by={askBy(a)} />
        <ObsBox text={a.forward_note} by={a.created_by_name} />

        <div className="alt-compare">
          <div>
            <span className="eyebrow">{beforeLabel}</span>
            <MediaStrip items={before} title={beforeLabel} small />
          </div>
          <span className="arrow" aria-hidden>→</span>
          <div>
            <span className="eyebrow">{afterLabel}</span>
            <MediaStrip items={after} title={afterLabel} small
              tagFor={(m, i) => (live.has(m.id) ? (after.length > 1 ? String(i + 1) : undefined) : `${after.length > 1 ? `${i + 1} · ` : ''}novo`)} />
          </div>
        </div>
        {soltos.length > 0 && (
          <div className="alerta-link" role="alert">
            <b>⚠ ATENÇÃO: tem {soltos.length === 1 ? 'um link' : `${soltos.length} links`} no meio do material.</b>
            {' '}Não é imagem nem vídeo: se enviar assim, a cliente recebe como um slide. Abra, use o conteúdo (ex.: copy nova na legenda) e devolva para quem fez tirar o link.
            <ul>
              {soltos.map((m) => {
                const u = m.file_name?.startsWith('http') ? m.file_name : m.file_url;
                return <li key={m.id}><a href={u} target="_blank" rel="noopener noreferrer">{u.length > 80 ? `${u.slice(0, 80)}…` : u}</a></li>;
              })}
            </ul>
          </div>
        )}
        {captionChanged && (
          <div className="alt-caption">
            <span className="eyebrow">Legenda nova</span>
            <p>{a.plan!.caption || <i className="muted">(sem legenda)</i>}</p>
          </div>
        )}
        <div className="alt-notes">
          {etapas.map((e) => (
            <p key={e.id}><b>{e.name}:</b> {e.note || <span className="muted">sem recado</span>}{e.summary ? <span className="muted"> · {e.summary}</span> : null}</p>
          ))}
        </div>

        <div className="field" style={{ margin: '4px 0 10px' }}>
          <label htmlFor={`msg-${a.id}`}>Recado para o cliente <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <input id={`msg-${a.id}`} className="input" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={internal ? 'Ex.: Segue o carrossel de dezembro para você aprovar.' : 'Ex.: Fizemos a alteração que você pediu.'} />
        </div>
        <div className="row">
          <button type="button" className="btn line" disabled={busy} onClick={() => setEditar(true)}><Icon name="edit" />Editar antes de enviar</button>
        </div>
        <div className="row">
          <button type="button" className="btn ok2" disabled={busy} onClick={approve}><Icon name="check" />Tudo certo, enviar ao cliente</button>
          <button type="button" className="btn line" disabled={busy} onClick={feitoSemEnviar} title="Já resolvido com o cliente pelo WhatsApp"><Icon name="check" />Tudo certo, não enviar (já feito)</button>
          <button type="button" className="btn line" disabled={busy} onClick={() => semUsar('reprovou')}>Cliente reprovou (WhatsApp)</button>
          <button type="button" className="btn line" disabled={busy} onClick={() => semUsar('postou_outro')}>Cliente postou outro do jeito dele</button>
          {etapas.map((e) => (
            <button key={e.id} type="button" className={`btn line${back === e.id ? ' on' : ''}`} disabled={busy} onClick={() => setBack(back === e.id ? null : e.id)}>
              Voltar para {e.name}
            </button>
          ))}
        </div>
        {editar && (
          <UploadForm
            client={a.clients}
            material={material}
            onClose={() => setEditar(false)}
            stage={{
              alteracaoId: a.id,
              submitLabel: 'Salvar edição',
              goesTo: 'de volta para esta revisão (depois é só clicar em “Tudo certo, enviar ao cliente”)',
              onFinish: async (plan, _note, summary) => {
                const r = await editarRevisao({ alteracaoId: a.id, plan, summary });
                if (!r.ok) { toast(r.error, 'err'); return false; }
                toast('Edição salva. Confira e envie ao cliente.');
                router.refresh();
                return true;
              },
            }}
          />
        )}
        {back && (
          <div className="alt-backform">
            <label htmlFor={`back-${a.id}`}>O que falta ajustar? <span className="muted">({etapas.find((e) => e.id === back)?.name} recebe por e-mail)</span></label>
            <TextoGrifo id={`back-${a.id}`} value={note} onChange={setNote} placeholder="Ex.: A foto 3 ficou escura, pode clarear?" />
            <div className="row">
              <button type="button" className="btn" disabled={busy || !note.trim()} onClick={sendBackTo}><Icon name="send" />Devolver</button>
              <button type="button" className="btn line" onClick={() => setBack(null)}>Cancelar</button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
