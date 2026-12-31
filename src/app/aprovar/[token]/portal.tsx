'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchPortal, portalSupabase, rpcError, type PortalData } from '@/lib/portal';
import { STATUS_CLASS, TYPES, countStatuses } from '@/lib/constants';
import { currentMonth, fmtDate, fmtDay, monthLabel, monthName, planMonth, sentMonth } from '@/lib/format';
import { isVideoLike, materialsOf, splitMedia, type Material } from '@/lib/media';
import type { Post, PostStatus } from '@/lib/types';
import { Icon } from '@/components/icon';
import { Modal, Viewer, Wordmark, useUI } from '@/components/ui';
import { Thread } from '@/components/thread';
import { DatasImportantes } from './datas-importantes';
import { CalendarioPosts } from './calendario';
import { AgendaEventos } from './agenda-eventos';
import { PedidoCalendario } from './pedido-calendario';
import { BotaoAndamento, EmAndamento, useAndamento } from './em-andamento';
import { roundsUsed } from '@/lib/rounds';

type Tab = 'todos' | PostStatus;
/** Destaques e stories (vão para o perfil, não para o feed) ficam numa aba à parte; o resto vai para o feed. */
type Kind = 'feed' | 'destaque';
const kindOf = (m: Post): Kind => (m.format === 'destaque' || m.format === 'stories' ? 'destaque' : 'feed');
const firstTab = (ps: Post[]): Tab => {
  const c = countStatuses(ps);
  return c.pendente ? 'pending' : c.ajustes ? 'adjustment_requested' : 'todos';
};
/**
 * Stories e destaques esperando aprovação vêm na frente: o cliente costuma olhar só o feed e não via o que estava
 * na outra aba. Sem nada esperando lá, abre no feed.
 */
const firstKind = (ps: Post[]): Kind => {
  const wait = (k: Kind) => ps.some((m) => kindOf(m) === k && m.status === 'pending');
  return wait('destaque') ? 'destaque' : 'feed';
};

const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* noop */ } },
};

export function Portal({ token, initial }: { token: string; initial: PortalData }) {
  const supabase = useMemo(() => portalSupabase(token), [token]);
  const { toast } = useUI();
  const [data, setData] = useState(initial);
  const [kind, setKind] = useState<Kind>(() => firstKind(monthPosts(initial.posts)));
  const [tab, setTab] = useState<Tab>(() => {
    const all = monthPosts(initial.posts);
    const both = all.some((m) => kindOf(m) === 'destaque') && all.some((m) => kindOf(m) === 'feed');
    const k = firstKind(all);
    return firstTab(both ? all.filter((m) => kindOf(m) === k) : all);
  });
  /** abas de tipo que o cliente já abriu (o número para de piscar) */
  const [opened, setOpened] = useState<Set<Kind>>(() => new Set([firstKind(monthPosts(initial.posts))]));
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null);
  // "Em andamento": o que a equipe está preparando (prazo interno + 3 dias úteis)
  const andamento = useAndamento(token, supabase, initial.client.name, !!initial.client.calendarios);
  const [askingName, setAskingName] = useState<((v: string | null) => void) | null>(null);
  const myName = useRef('');
  const seen = useRef(new Set<string>());
  const feed = useRef<HTMLDivElement>(null);

  useEffect(() => { myName.current = store.get('ac_name_' + token) || ''; }, [token]);

  const load = useCallback(async () => {
    try {
      const d = await fetchPortal(supabase);
      if (d) setData(d);
    } catch (e) {
      toast(rpcError(e), 'err');
    }
  }, [supabase, toast]);

  const askName = useCallback((): Promise<string | null> => {
    if (myName.current) return Promise.resolve(myName.current);
    return new Promise((resolve) => setAskingName(() => resolve));
  }, []);

  // o cliente só vê o mês atual (+ o que ainda estiver pendente de meses anteriores)
  // abas por mês de publicação (ex.: Dezembro / Janeiro) quando há conteúdo de mais de um mês
  const base = monthPosts(data.posts);
  const meses = Array.from(new Set(base.map(planMonth))).sort();
  const mesPadrao = meses.find((k) => base.some((m) => planMonth(m) === k && m.status === 'pending')) ?? meses.find((k) => k >= currentMonth()) ?? meses[0] ?? currentMonth();
  const month = mesEscolhido && meses.includes(mesEscolhido) ? mesEscolhido : mesPadrao;
  const allPosts = meses.length > 1 ? base.filter((m) => planMonth(m) === month) : base;
  // feed e destaques separados só quando o mês tem os dois
  const hasBoth = allPosts.some((m) => kindOf(m) === 'destaque') && allPosts.some((m) => kindOf(m) === 'feed');
  const posts = hasBoth ? allPosts.filter((m) => kindOf(m) === kind) : allPosts;
  const c = countStatuses(posts);
  const cAll = countStatuses(allPosts);
  // nome da 2ª aba conforme o que tem: destaques, stories ou os dois
  const hasHl = allPosts.some((m) => m.format === 'destaque' || /destaque/i.test(m.title));
  const hasStories = allPosts.some((m) => m.format === 'stories' && !/destaque/i.test(m.title));
  const storyLabel = hasHl && hasStories ? 'Destaques e stories' : hasStories ? 'Stories' : 'Destaques';
  const storySub = storyLabel === 'Stories' ? 'Aparecem no perfil por 24h' : 'Stories fixos no perfil';
  const waiting = (k: Kind) => allPosts.filter((m) => kindOf(m) === k && m.status === 'pending').length;
  function pickMes(k: string) {
    if (k === month) return;
    const doMes = base.filter((m) => planMonth(m) === k);
    const fk = firstKind(doMes);
    const both = doMes.some((m) => kindOf(m) === 'destaque') && doMes.some((m) => kindOf(m) === 'feed');
    setMesEscolhido(k); setKind(fk); setOpened((o) => new Set(o).add(fk));
    setTab(firstTab(both ? doMes.filter((m) => kindOf(m) === fk) : doMes));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function pickKind(k: Kind) {
    if (k === kind) return;
    setKind(k);
    setOpened((o) => new Set(o).add(k));
    setTab(firstTab(allPosts.filter((m) => kindOf(m) === k)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  /** calendário: abre o post (mês, aba e filtro certos) e rola até ele */
  function verPost(m: Post) {
    const k = kindOf(m);
    setMesEscolhido(planMonth(m)); setKind(k); setOpened((o) => new Set(o).add(k)); setTab('todos');
    setTimeout(() => document.querySelector(`.post[data-id="${m.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  }
  const name = data.client.contact_name ? data.client.contact_name.split(/\s+/)[0] : data.client.name;
  const list = posts.filter((m) => tab === 'todos' || m.status === tab);
  const fresh = useRef<Set<string> | null>(null);
  if (fresh.current === null) fresh.current = new Set(allPosts.filter(isNew).map((m) => m.id));
  allPosts.forEach((m) => { if (isNew(m)) fresh.current!.add(m.id); });
  const newCount = allPosts.filter((m) => m.status === 'pending' && fresh.current!.has(m.id)).length;
  const tabs: [Tab, string, number][] = [
    ['pending', 'Para aprovar', c.pendente],
    ['adjustment_requested', 'Em ajuste', c.ajustes],
    ['approved', 'Aprovados', c.aprovado],
    ...(c.reprovado ? [['rejected', 'Reprovados', c.reprovado] as [Tab, string, number]] : []),
    ['todos', 'Todos', posts.length],
  ];
  const toPublish = allPosts.length - cAll.reprovado; // reprovados não entram na conta

  // marca como "visto" quando a peça aparece na tela
  useEffect(() => {
    if (!('IntersectionObserver' in window) || !feed.current) return;
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const id = (en.target as HTMLElement).dataset.id!;
      io.unobserve(en.target);
      const m = data.posts.find((x) => x.id === id);
      if (m && !m.first_viewed_at && !seen.current.has(id)) {
        seen.current.add(id);
        supabase.rpc('portal_mark_viewed', { p_token: token, p_post_id: id, p_name: myName.current || null }).then(() => {}, () => {});
      }
    }), { threshold: 0.45 });
    feed.current.querySelectorAll<HTMLElement>('.post').forEach((p) => io.observe(p));
    return () => io.disconnect();
  }, [data, tab, kind, supabase, token]);

  return (
    <>
      <PortalTopo client={data.client} />
      <main className="pmain">
        <section className="phero">
          <p className="eyebrow">Seus conteúdos</p>
          <h1>Olá, <b>{name}</b></h1>
          {meses.length > 1 ? (
            <div className="pmeses" role="tablist" aria-label="Mês">
              {meses.map((k) => {
                const n = base.filter((m) => planMonth(m) === k && m.status === 'pending').length;
                return (
                  <button key={k} type="button" role="tab" aria-selected={month === k} className={`pmonth pmes${month === k ? ' on' : n > 0 ? ' alerta' : ''}`} onClick={() => pickMes(k)}>
                    {monthLabel(k)}{n > 0 && <span className={`n${month !== k ? ' alerta' : ''}`}>{n}</span>}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="pmonth" suppressHydrationWarning>{monthLabel(month)}</span>
          )}
        </section>
        {toPublish > 0 && (
          <section className="card pprog" suppressHydrationWarning>
            <p>
              {cAll.pendente
                ? <>Você já aprovou <b>{cAll.aprovado} de {toPublish}</b> conteúdo{toPublish > 1 ? 's' : ''} de {monthName(month)}. Falta{cAll.pendente > 1 ? 'm' : ''} <b>{cAll.pendente}</b>.</>
                : <>Você já aprovou <b>{cAll.aprovado} de {toPublish}</b> conteúdo{toPublish > 1 ? 's' : ''} de {monthName(month)}. {cAll.ajustes ? 'Estamos ajustando o restante.' : 'Tudo em dia, obrigada pela parceria!'}</>}
            </p>
            <div className="bar"><i style={{ width: `${(cAll.aprovado / toPublish) * 100}%` }} /></div>
          </section>
        )}
        <BotaoAndamento itens={andamento} />
        {/* recesso da equipe (01 a 11/01): o que for aprovado nesse período não é agendado (exceto clientes com plantão) */}
        {data.client.avisoRecesso && new Date().toISOString().slice(0, 10) <= '2027-01-11' && (
          <div className="precado"><Icon name="alert" /><span><b>Recesso da equipe (01/01 a 11/01):</b> conteúdos aprovados a partir de 01/01 até 11/01 <b>não serão agendados</b> pela nossa equipe, porque estaremos em recesso. Para garantir a publicação, aprove até <b>31/12</b>.</span></div>
        )}
        {/* estratégia por trás do calendário (texto da equipe, por cliente) */}
        {data.client.estrategia && (
          <details className="card pestrategia">
            <summary><span className="ic"><Icon name="sparkle" /></span><b>Estratégia por trás do calendário de conteúdo</b><span className="ver">Ler</span></summary>
            <div className="txt">{data.client.estrategia}</div>
          </details>
        )}
        {/* agenda de eventos que a equipe está trabalhando (texto da equipe, por cliente) */}
        {data.client.agenda
          ? <AgendaEventos texto={data.client.agenda} token={token} supabase={supabase} askName={askName} />
          : <PedidoCalendario token={token} supabase={supabase} askName={askName} />}
        {/* datas importantes do cliente: só a partir de janeiro (volta do recesso) */}
        {new Date().toISOString().slice(0, 10) >= '2027-01-01' && <DatasImportantes token={token} supabase={supabase} askName={askName} />}
        {data.client.collab_ig && (
          <div className="precado"><Icon name="at" /><span><b>Collab com a sua marca:</b> todos os conteúdos serão publicados com convite de colaboração para <b>{data.client.collab_ig}</b>. No Instagram, você escolhe quais convites aceitar.</span></div>
        )}
        {newCount > 0 && (
          <div className="pnew"><Icon name="bell" /><span>Chegaram <b>{newCount} novo{newCount > 1 ? 's' : ''} conteúdo{newCount > 1 ? 's' : ''}</b> para você aprovar.</span></div>
        )}
        {hasBoth && (
          <>
            <div className="pkinds" role="tablist" aria-label="Tipo de conteúdo">
              {/* com story/destaque esperando aprovação, essa aba vem primeiro */}
              {(waiting('destaque') ? [['destaque', storyLabel, storySub, 'sparkle'], ['feed', 'Posts do feed', 'Reels, carrosséis e fotos', 'layers']] as const
                : [['feed', 'Posts do feed', 'Reels, carrosséis e fotos', 'layers'], ['destaque', storyLabel, storySub, 'sparkle']] as const).map(([k, label, sub, icon]) => {
                const n = waiting(k);
                return (
                  <button key={k} type="button" role="tab" aria-selected={kind === k} className={`pkind${kind === k ? ' on' : ''}`} onClick={() => pickKind(k)}>
                    <span className="ic"><Icon name={icon} /></span>
                    <b>{label}</b><span className="sub">{sub}</span>
                    <span className={`cnt${n ? '' : ' zero'}${n && !opened.has(k) && kind !== k ? ' pulse' : ''}`} aria-label={`${n} para aprovar`}>{n}</span>
                  </button>
                );
              })}
            </div>
            {kind === 'feed' && waiting('destaque') > 0 && (
              <button type="button" className="pstories-alerta" onClick={() => pickKind('destaque')}>
                <Icon name="alert" /><span>Você também tem <b>{waiting('destaque')} {storyLabel === 'Destaques' ? (waiting('destaque') > 1 ? 'destaques' : 'destaque') : (waiting('destaque') > 1 ? 'stories' : 'story')}</b> esperando aprovação. <u>Ver agora</u></span>
              </button>
            )}
            <p className="pwhere">
              {kind === 'feed'
                ? <>Estes vão para o <b>feed</b> do seu Instagram.</>
                : storyLabel === 'Stories'
                  ? <>Stories aparecem no seu <b>perfil</b> por 24 horas. <b>Não aparecem no feed.</b></>
                  : <>Destaques ficam no seu <b>perfil</b>, nas bolinhas abaixo da bio. <b>Não aparecem no feed.</b></>}
            </p>
          </>
        )}
        <nav className="ptabs">
          {tabs.map(([k, l, n]) => (
            <button key={k} className={`ptab ${tab === k ? 'on' : ''}`}
              onClick={() => { setTab(k); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              {l}<span className="n">{n}</span>
            </button>
          ))}
        </nav>
        <div className="feed" ref={feed}>
          {list.length ? list.map((m) => (
            <PostCard key={`${m.id}-${m.version}-${m.status}`} m={m} isNew={m.status === 'pending' && fresh.current!.has(m.id)}
              token={token} supabase={supabase} askName={askName} reload={load} limit={data.client.revision_limit} />
          )) : tab === 'pending' ? (
            <div className="card celebrate">
              <div className="ring"><Icon name="check" /></div>
              <h3>Tudo <b>aprovado</b></h3>
              <p className="muted" style={{ margin: 0 }}>Nenhum conteúdo aguardando você agora. Avisaremos quando chegarem os próximos.</p>
            </div>
          ) : (
            <div className="card empty"><p style={{ margin: 0 }}>Nenhum conteúdo aqui.</p></div>
          )}
        </div>
        {/* sempre no fim da página: recado para a equipe sobre o calendário e a estratégia */}
        {allPosts.length > 0 && (
          <FeedbackBox token={token} supabase={supabase} askName={askName} />
        )}
        <EmAndamento itens={andamento} />
        {/* calendário do mês com os dias de post (pedido da Kim): sempre no fim da página */}
        {data.client.calendarios && <CalendarioPosts posts={data.posts} mesInicial={month} podeVer={(m) => base.some((x) => x.id === m.id)} onVer={verPost} />}
        <footer className="pfoot">
          <Wordmark />
          <div>Inovação através da criatividade.</div>
        </footer>
      </main>

      {askingName && (
        <NameModal
          onDone={(v) => {
            if (v) { myName.current = v; store.set('ac_name_' + token, v); }
            askingName(v);
            setAskingName(null);
          }}
        />
      )}
    </>
  );
}

/**
 * Link avulso de um conteúdo (?post=id): o cliente vê e aprova só ele. Embaixo, quantos outros esperam
 * aprovação, com o botão para abrir a área completa.
 */
export function PortalUnico({ token, initial, postId, preview = false }: { token: string; initial: PortalData; postId: string; /** prévia da equipe: não marca como visto */ preview?: boolean }) {
  const supabase = useMemo(() => portalSupabase(token), [token]);
  const { toast } = useUI();
  const [data, setData] = useState(initial);
  const [askingName, setAskingName] = useState<((v: string | null) => void) | null>(null);
  const myName = useRef('');
  const seen = useRef(false);
  useEffect(() => { myName.current = store.get('ac_name_' + token) || ''; }, [token]);
  const load = useCallback(async () => {
    try { const d = await fetchPortal(supabase); if (d) setData(d); } catch (e) { toast(rpcError(e), 'err'); }
  }, [supabase, toast]);
  const askName = useCallback((): Promise<string | null> => {
    if (myName.current) return Promise.resolve(myName.current);
    return new Promise((resolve) => setAskingName(() => resolve));
  }, []);
  const m = data.posts.find((x) => x.id === postId) ?? null;
  // abriu o link: conta como visto
  useEffect(() => {
    if (preview || !m || m.first_viewed_at || seen.current) return;
    seen.current = true;
    supabase.rpc('portal_mark_viewed', { p_token: token, p_post_id: m.id, p_name: myName.current || null }).then(() => {}, () => {});
  }, [m, supabase, token, preview]);
  const name = data.client.contact_name ? data.client.contact_name.split(/\s+/)[0] : data.client.name;
  const outros = monthPosts(data.posts).filter((x) => x.id !== postId && x.status === 'pending').length;
  return (
    <>
      <PortalTopo client={data.client} />
      <main className="pmain">
        <section className="phero">
          <p className="eyebrow">Conteúdo para você</p>
          <h1>Olá, <b>{name}</b></h1>
        </section>
        <div className="feed">
          {m ? (
            <PostCard key={`${m.id}-${m.version}-${m.status}`} m={m} isNew={m.status === 'pending' && !m.first_viewed_at}
              token={token} supabase={supabase} askName={askName} reload={load} limit={data.client.revision_limit} />
          ) : <div className="card empty"><p style={{ margin: 0 }}>Este conteúdo não está mais disponível.</p></div>}
        </div>
        <section className={`card punico-mais${outros ? ' tem' : ''}`}>
          {outros > 0
            ? <p><Icon name="bell" /><span>Você tem mais <b>{outros} conteúdo{outros > 1 ? 's' : ''}</b> para aprovar.</span></p>
            : <p><Icon name="check" /><span>Não tem mais nenhum conteúdo esperando você.</span></p>}
          <a className={`btn${outros ? '' : ' line'}`} href={`/aprovar/${token}${preview ? '?preview=1' : ''}`}>{outros ? 'Aprovar agora' : 'Ver todos os meus conteúdos'}</a>
        </section>
        <footer className="pfoot">
          <Wordmark />
          <div>Inovação através da criatividade.</div>
        </footer>
      </main>
      {askingName && (
        <NameModal
          onDone={(v) => {
            if (v) { myName.current = v; store.set('ac_name_' + token, v); }
            askingName(v);
            setAskingName(null);
          }}
        />
      )}
    </>
  );
}

function NameModal({ onDone }: { onDone: (v: string | null) => void }) {
  const [v, setV] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const go = () => { const n = v.trim(); if (!n) return input.current?.focus(); onDone(n); };
  return (
    <Modal title={<>Antes de <b>continuar</b></>} onClose={() => onDone(null)}
      foot={<button className="btn block" onClick={go}>Continuar</button>}>
      <p className="muted" style={{ margin: '0 0 16px' }}>Como você se chama? Assim a equipe sabe quem aprovou ou comentou.</p>
      <div className="field">
        <input ref={input} className="input" placeholder="Seu nome" autoComplete="name" maxLength={80}
          value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} />
      </div>
    </Modal>
  );
}

/** Conteúdos enviados no mês atual + pendências de meses anteriores (para nada ficar esquecido). */
function monthPosts(all: Post[]): Post[] {
  const month = currentMonth();
  return all.filter((m) => sentMonth(m) === month || m.status === 'pending' || m.status === 'adjustment_requested');
}
const isNew = (m: Post) => m.status === 'pending' && !m.first_viewed_at;

/** Botão para o cliente baixar o post (para repostar): um arquivo baixa direto; vários abrem a lista. */
function Baixar({ mats }: { mats: Material[] }) {
  const [open, setOpen] = useState(false);
  const ok = mats.filter((x) => x.downloadUrl);
  if (!ok.length) return null;
  const link = (x: Material, label: string, cls: string) => (
    <a key={x.key} className={cls} href={x.downloadUrl!} rel="noopener noreferrer"
      target={x.source === 'upload' ? undefined : '_blank'} download={x.source === 'upload' ? '' : undefined}>
      <Icon name="download" />{label}
    </a>
  );
  if (ok.length === 1) {
    return <div className="pdl">{link(ok[0], ok[0].kind === 'video' ? 'Clique aqui para baixar o vídeo' : 'Clique aqui para baixar o post', 'btn line')}</div>;
  }
  const baixarTodos = () => ok.filter((x) => x.source === 'upload').forEach((x, i) => setTimeout(() => {
    const a = document.createElement('a');
    a.href = x.downloadUrl!; a.rel = 'noopener'; a.download = '';
    document.body.appendChild(a); a.click(); a.remove();
  }, i * 600));
  return (
    <div className="pdl">
      <button type="button" className="btn line" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name="download" />Clique aqui para baixar o post ({ok.length} arquivos)
      </button>
      {open && (
        <div className="pdl-list">
          {ok.some((x) => x.source === 'upload') && <button type="button" className="btn sm" onClick={baixarTodos}><Icon name="download" />Baixar todos</button>}
          {ok.map((x) => link(x, x.label, 'btn sm line'))}
        </div>
      )}
    </div>
  );
}

function PostCard({
  m, isNew, token, supabase, askName, reload, limit,
}: {
  limit: number;
  m: Post;
  isNew: boolean;
  token: string;
  supabase: ReturnType<typeof portalSupabase>;
  askName: () => Promise<string | null>;
  reload: () => Promise<void>;
}) {
  const { toast } = useUI();
  const t = TYPES[m.format] ?? { label: m.format, icon: 'image' as const };
  const { cover, items } = splitMedia(m.post_media);
  // versão nova primeiro; arrastando para o lado, as anteriores (cada slide com a etiqueta da versão)
  const older = m.versions ?? [];
  const verLabel = (v: number) => (v === 1 ? 'Versão 1 · a primeira que enviamos' : `Versão ${v} · anterior`);
  const novaLabel = `Versão ${m.version} · nova, após suas alterações`;
  const oldItems = (v: (typeof older)[number]) => splitMedia([...v.media].sort((a, b) => a.order_index - b.order_index));
  // carrossel (ou qualquer versão com mais de um arquivo): uma versão embaixo da outra, para as telas não se misturarem
  // estático (uma imagem só, antes e agora): lado a lado, para comparar o que mudou
  const soImagem = (l: { file_type: string }[]) => l.length === 1 && l[0].file_type.startsWith('image/');
  const ladoALado = older.length > 0 && soImagem(items) && older.every((v) => soImagem(oldItems(v).items));
  const empilhar = !ladoALado && older.length > 0 && (m.format === 'carrossel' || items.length > 1 || older.some((v) => oldItems(v).items.length > 1));
  const verFiles = (list: { file_url: string; file_type: string; file_name: string }[], tag: string, old: boolean) =>
    list.map((f, i) => ({ url: f.file_url, mime: f.file_type, name: f.file_name, old, tag: list.length > 1 ? `${tag} · ${i + 1}/${list.length}` : tag }));
  const files = older.length
    ? [
      ...verFiles(items, novaLabel, false),
      ...older.flatMap((v) => verFiles(oldItems(v).items, verLabel(v.version), true)),
    ]
    : items.map((f) => ({ url: f.file_url, mime: f.file_type, name: f.file_name }));
  // histórico das alterações: o que o cliente pediu em cada versão e o que a equipe mudou na seguinte
  // (aparece mesmo quando os arquivos da versão antiga não existem mais)
  const curto = (t: string, n = 280) => (t.length > n ? `${t.slice(0, n)}…` : t);
  const pedidoDe = (v: number) => [...m.comments].reverse().find((c) => c.author_role === 'client' && c.kind === 'adjustment' && c.version === v)?.content.trim() ?? '';
  const mudouEm = (v: number) => {
    const c = [...m.comments].reverse().find((x) => x.author_role === 'agency' && x.kind === 'version' && x.version === v);
    return c ? c.content.split('\n').filter((l) => !/^Nova versão enviada \(v\d+\)\.?$/i.test(l.trim())).join(' ').replace(/^O que mudou:\s*/i, '').trim() : '';
  };
  const historico = Array.from({ length: Math.max(0, m.version - 1) }, (_, k) => k + 1)
    .map((v) => ({ v, ask: pedidoDe(v), fez: mudouEm(v + 1) }))
    .filter((x) => x.ask || x.fez);
  // último pedido de alteração (mostrado ao pedir de novo)
  const ultimoPedido = [...m.comments].reverse().find((c) => c.author_role === 'client' && c.kind === 'adjustment');
  const isVideo = m.format === 'reels' || m.format === 'stories' || m.format === 'destaque' || (items.length > 0 && items.every(isVideoLike));
  const [panel, setPanel] = useState<null | 'changes' | 'comment' | 'reject'>(null);
  const [text, setText] = useState('');
  const [drive, setDrive] = useState('');
  const [busy, setBusy] = useState(false);
  const [fading, setFading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const long = m.caption.length > 260;
  const used = roundsUsed(m.comments);
  const overLimit = used >= limit; // próxima alteração já é rodada extra (cobrada à parte)
  // pedido anterior marcado como "não conta" (erro nosso): avisa que este novo pedido entra no lugar dele
  const naoContou = m.comments.some((c) => c.author_role === 'client' && c.kind === 'adjustment' && c.agency_error);

  useEffect(() => { if (panel) ta.current?.focus(); }, [panel]);

  async function approve() {
    const name = await askName();
    if (!name) return;
    setBusy(true);
    const { error } = await supabase.rpc('portal_approve', { p_token: token, p_post_id: m.id, p_name: name });
    if (error) { setBusy(false); return toast(rpcError(error), 'err'); }
    toast('Aprovado! Obrigada 🤍');
    setFading(true);
    setTimeout(() => { reload(); }, 350);
  }

  async function submitPanel() {
    const body = text.trim();
    if (panel === 'reject') return reject(body);
    if (!body) return ta.current?.focus();
    const isChange = panel === 'changes';
    // link opcional do Drive com a foto/vídeo novo: vai junto no pedido (a equipe clica e abre)
    const link = isChange ? drive.trim() : '';
    if (link && !/^https?:\/\/\S+\.\S+/i.test(link.startsWith('http') ? link : `https://${link}`)) {
      return toast('O link parece incompleto. Copie o link inteiro do Drive (começa com https://).', 'err');
    }
    const name = await askName();
    if (!name) return;
    setBusy(true);
    const url = link && !/^https?:\/\//i.test(link) ? `https://${link}` : link;
    const content = url ? `${body}\n\nArquivo novo no Drive: ${url}` : body;
    const { error } = await supabase.rpc(isChange ? 'portal_request_changes' : 'portal_comment', {
      p_token: token, p_post_id: m.id, p_name: name, p_content: content,
    });
    if (error) { setBusy(false); return toast(rpcError(error), 'err'); }
    toast(isChange ? 'Pedido de alteração enviado' : 'Comentário enviado');
    reload();
  }

  async function reject(reason: string) {
    const name = await askName();
    if (!name) return;
    setBusy(true);
    const { error } = await supabase.rpc('portal_reject', { p_token: token, p_post_id: m.id, p_name: name, p_content: reason || null });
    if (error) { setBusy(false); return toast(rpcError(error), 'err'); }
    toast('Conteúdo reprovado. Ele não será publicado.');
    setFading(true);
    setTimeout(() => { reload(); }, 350);
  }

  const toggle = (k: 'changes' | 'comment' | 'reject') => setPanel((p) => (p === k ? null : k));
  const msgs = m.comments.length;

  return (
    <article className="card post" data-id={m.id} style={fading ? { transition: 'opacity .3s', opacity: 0.3 } : undefined}>
      <div className="ph">
        <div className="t">
          <span className="ic"><Icon name={t.icon} /></span>
          <div className="lbl" suppressHydrationWarning>
            <b>{t.label}{m.version > 1 ? ` · versão ${m.version}` : ''}</b>Enviado {fmtDate(m.sent_at, false)}
          </div>
        </div>
        <div className="badges">
          {isNew && <span className="newtag">Novo</span>}
          {m.status !== 'pending'
            ? <span className={`status ${STATUS_CLASS[m.status]}`}>{m.status === 'approved' ? 'Aprovado' : m.status === 'rejected' ? 'Reprovado' : 'Em ajuste'}</span>
            : <span className="status pendente">Aguardando você</span>}
        </div>
      </div>
      {m.recado_cliente && (m.status === 'pending' || m.status === 'adjustment_requested') && (
        <div className="precado"><Icon name="alert" /><span><b>Recado da equipe:</b> {m.recado_cliente}</span></div>
      )}
      {ladoALado ? (
        <div className="vw-stack">
          <div className="ver-hint"><span><b>Este conteúdo foi alterado.</b> À esquerda, como era antes; à direita, a versão nova após as suas alterações. Toque na imagem para ampliar.</span></div>
          <div className="vw-lado">
            {[...older].reverse().slice(-1).map((v) => (
              <section key={v.version} className="vw-ver">
                <div className="vw-ver-h old"><Icon name="x" />Versão {v.version} · antes</div>
                <div className="vw"><Viewer files={oldItems(v).items.map((f) => ({ url: f.file_url, mime: f.file_type, name: f.file_name }))} ratio="4 / 5" /></div>
              </section>
            ))}
            <section className="vw-ver">
              <div className="vw-ver-h nova"><Icon name="check" />Versão {m.version} · nova</div>
              <div className="vw"><Viewer files={items.map((f) => ({ url: f.file_url, mime: f.file_type, name: f.file_name }))} ratio="4 / 5" /></div>
            </section>
          </div>
        </div>
      ) : empilhar ? (
        <div className="vw-stack vw-empilhado">
          <div className="ver-hint"><span><b>Este conteúdo foi alterado.</b> Em cima, como era antes; embaixo, a versão nova após as suas alterações. Arraste cada uma para o lado para ver todas as telas.</span></div>
          {[...older].reverse().map((v) => {
            const o = oldItems(v);
            return (
              <section key={v.version} className="vw-ver">
                <div className="vw-ver-h old"><Icon name="x" />Versão {v.version} · antes</div>
                <div className="vw">
                  <Viewer files={o.items.map((f) => ({ url: f.file_url, mime: f.file_type, name: f.file_name }))} cover={o.cover?.file_url}
                    ratio={isVideo ? '9 / 16' : '4 / 5'} maxHeight={isVideo ? '78vh' : undefined} />
                </div>
              </section>
            );
          })}
          <section className="vw-ver">
            <div className="vw-ver-h nova"><Icon name="check" />Versão {m.version} · nova</div>
            <div className="vw">
              <Viewer files={items.map((f) => ({ url: f.file_url, mime: f.file_type, name: f.file_name }))} cover={cover?.file_url}
                caption={m.caption} ratio={isVideo ? '9 / 16' : '4 / 5'} maxHeight={isVideo ? '78vh' : undefined} />
            </div>
          </section>
        </div>
      ) : (
      <div className="vw">
        <Viewer
          files={files}
          cover={cover?.file_url}
          caption={m.caption}
          ratio={isVideo ? '9 / 16' : '4 / 5'}
          maxHeight={isVideo ? '78vh' : undefined}
        />
      </div>
      )}
      {older.length > 0 && !empilhar && !ladoALado && (
        <div className="ver-hint">
          <span><b>Esta é a versão {m.version}, já com as alterações.</b></span>
          <span>Arraste para o lado <Icon name="right" /> e veja {older.length > 1 ? 'as versões anteriores' : 'a versão anterior'}</span>
        </div>
      )}
      <div className="pb">
        <h2>{m.title}</h2>
        {historico.length > 0 && (
          <div className="ver-hist">
            <div className="ver-hist-t"><Icon name="edit" />Histórico das alterações</div>
            {historico.map((x) => (
              <div key={x.v} className="ver-hist-i">
                {x.ask && <div><b>Na versão {x.v} você pediu:</b> “{curto(x.ask)}”</div>}
                {x.fez && <div className="ver-hist-fez"><Icon name="check" /><span><b>O que mudamos na versão {x.v + 1}:</b> {curto(x.fez)}</span></div>}
              </div>
            ))}
          </div>
        )}
        {m.scheduled_date && (
          <div className="pdate"><span><Icon name="calendar" />Publicação prevista: {fmtDay(m.scheduled_date)}</span></div>
        )}
        {m.caption && items.length > 0 && (
          <>
            <div className={`cap${long && !expanded ? ' clamp' : ''}`}>{m.caption}</div>
            {long && !expanded && <button className="more" onClick={() => setExpanded(true)}>ver legenda completa</button>}
          </>
        )}
        {m.status === 'approved' && (m.aprovado_interno ? (
          <div className="decision aprovado" suppressHydrationWarning>
            <Icon name="check" />
            <div>Aprovado pela Aguiar&amp;Co{m.scheduled_at ? ' · já agendado' : ' · vamos agendar'}{m.publish_at ? ` para ${fmtDate(m.publish_at)}` : ''}</div>
          </div>
        ) : (
          <div className="decision aprovado" suppressHydrationWarning>
            <Icon name="check" />
            <div>Aprovado{m.decided_by ? ` por ${m.decided_by}` : ''} · {fmtDate(m.decided_at)}</div>
          </div>
        ))}
        {m.status === 'rejected' && (
          <div className="decision reprovado"><Icon name="x" /><div>Você reprovou este conteúdo · ele não será publicado.</div></div>
        )}
        {m.status === 'adjustment_requested' && (
          <div className="decision ajustes"><Icon name="edit" /><div>Você pediu alterações · nossa equipe já está ajustando.</div></div>
        )}
      </div>
      <Baixar mats={materialsOf(m)} />
      <div className="pactions">
        {m.status === 'approved' && m.aprovado_interno ? (
          <span style={{ gridColumn: 'span 2' }} className="small muted">Só para você acompanhar: este post já foi aprovado e é agendado pela nossa equipe.</span>
        ) : m.status === 'approved' ? (
          <button className="btn line" style={{ gridColumn: 'span 2' }} onClick={() => toggle('changes')}><Icon name="edit" />Precisa mudar algo?</button>
        ) : m.status === 'rejected' ? (
          <button className="btn line" style={{ gridColumn: 'span 2' }} onClick={approve} disabled={busy}><Icon name="check" />Mudei de ideia: aprovar</button>
        ) : (
          <>
            <button className="btn ok" onClick={approve} disabled={busy}><Icon name="check" />Aprovar</button>
            <button className="btn line" onClick={() => toggle('changes')}><Icon name="edit" />Alterar</button>
          </>
        )}
        <button className="btn line" aria-label="Comentar" title="Comentar" onClick={() => toggle('comment')}><Icon name="chat" /></button>
      </div>
      {(m.status === 'pending' || m.status === 'adjustment_requested') && panel !== 'reject' && (
        <button className="preject" onClick={() => toggle('reject')}>Não quero publicar este conteúdo</button>
      )}
      {panel && (
        <div className="panel">
          <label className="small" style={{ fontWeight: 500 }}>
            {panel === 'changes' ? 'O que você gostaria de alterar?' : panel === 'reject' ? 'Reprovar: este conteúdo não será publicado. Quer contar o motivo? (opcional)' : 'Seu comentário'}
          </label>
          {panel === 'changes' && ultimoPedido && (
            <div className="ver-ask" style={{ margin: '8px 0' }}>
              <b>Seu último pedido de alteração{ultimoPedido.version ? ` (versão ${ultimoPedido.version})` : ''}:</b> “{curto(ultimoPedido.content.trim())}”
              {m.version > (ultimoPedido.version ?? 0) && <div style={{ marginTop: 4 }}>Esse pedido já foi feito nesta versão {m.version}. Confira acima antes de pedir de novo.</div>}
            </div>
          )}
          {panel === 'changes' && limit > 0 && !overLimit && (
            <div className="note" style={{ margin: '8px 0' }}><span>
              <b>Faça o pedido todo de uma vez:</b> escreva aqui tudo o que precisa mudar neste conteúdo.
              {' '}{limit === 1 ? 'A 1ª revisão está incluída' : `As ${limit} primeiras revisões estão incluídas`}; a partir da {limit + 1}ª, cada revisão pedida é cobrada à parte na fatura do mês.
            </span></div>
          )}
          {panel === 'changes' && (overLimit ? (
            <div className="note" role="alert" style={{ margin: '8px 0' }}><span>
              <b>Atenção:</b> {limit === 1 ? 'a rodada de revisão incluída' : `as ${limit} rodadas de revisão incluídas`} neste conteúdo já {limit === 1 ? 'foi utilizada' : 'foram utilizadas'}.
              Esta nova alteração será <b>cobrada à parte</b>. Se mesmo assim quiser prosseguir, é só enviar.
            </span></div>
          ) : limit > 0 ? (
            naoContou ? (
              <div className="ver-ask" style={{ margin: '8px 0' }}>
                <b>Seu pedido anterior não foi contado.</b> Como precisamos reenviar este conteúdo por um ajuste do nosso sistema,
                {' '}este novo pedido conta como a <b>{used + 1}ª revisão</b>{used + 1 === limit ? ', a última incluída' : ''}.
                {' '}A partir da {limit + 1}ª, cada revisão é cobrada à parte na fatura do mês.
              </div>
            ) : (
              <p className="small muted" style={{ margin: '4px 0 8px' }}>Esta será a rodada {used + 1} de {limit} incluídas neste conteúdo.</p>
            )
          ) : null)}
          <textarea ref={ta} className="textarea" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)}
            placeholder={panel === 'changes' ? 'Ex.: Trocar a foto da 3ª tela e deixar o título mais curto.' : panel === 'reject' ? 'Ex.: Não combina com a campanha deste mês.' : 'Escreva para a equipe…'} />
          {panel === 'changes' && (
            <div className="drive-link">
              <label className="small" htmlFor={`drive-${m.id}`} style={{ fontWeight: 500 }}>
                Quer trocar uma foto ou um vídeo? Cole aqui o link do Google Drive com o arquivo novo <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span>
              </label>
              <input id={`drive-${m.id}`} className="input" type="url" inputMode="url" value={drive} maxLength={1000}
                onChange={(e) => setDrive(e.target.value)} placeholder="https://drive.google.com/…" />
              <span className="small muted">Deixe o arquivo compartilhado como “Qualquer pessoa com o link” para nossa equipe conseguir abrir.</span>
            </div>
          )}
          <div className="row">
            <button className="btn line sm" onClick={() => setPanel(null)}>Cancelar</button>
            <button className={`btn sm${panel === 'reject' ? ' danger' : ''}`} onClick={submitPanel} disabled={busy}>
              {panel === 'changes' ? (overLimit ? 'Solicitar mesmo assim (cobrada à parte)' : 'Solicitar alteração') : panel === 'reject' ? 'Reprovar conteúdo' : 'Enviar comentário'}
            </button>
          </div>
        </div>
      )}
      {msgs > 0 && (
        <details className="convo" open={m.status === 'adjustment_requested'}>
          <summary><Icon name="chat" />{msgs} mensage{msgs > 1 ? 'ns' : 'm'} sobre este conteúdo</summary>
          <Thread comments={m.comments} />
        </details>
      )}
    </article>
  );
}

/** Feedback do cliente para a equipe, no fim da área de aprovação. */
function FeedbackBox({ token, supabase, askName }: {
  token: string; supabase: ReturnType<typeof portalSupabase>; askName: () => Promise<string | null>;
}) {
  const { toast } = useUI();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  async function send() {
    const body = text.trim();
    if (!body) return toast('Escreva seu feedback.', 'err');
    const who = await askName();
    if (!who) return;
    setBusy(true);
    const { error } = await supabase.rpc('portal_feedback', { p_token: token, p_name: who, p_body: body });
    setBusy(false);
    if (error) return toast(rpcError(error), 'err');
    setText(''); setSent(true);
  }
  if (sent) {
    return (
      <section className="card pfeedback ok">
        <div className="ring"><Icon name="check" /></div>
        <h3>Recebemos seu <b>feedback</b>!</h3>
        <p className="muted">A equipe já está vendo. Você vai sentir a diferença nas suas próximas entregas.</p>
        <button className="btn line sm" onClick={() => setSent(false)}>Mandar outro recado</button>
      </section>
    );
  }
  return (
    <section className="card pfeedback">
      <p className="eyebrow">Calendário de conteúdo e estratégia</p>
      <h3>Precisa dar um <b>feedback</b> para a equipe?</h3>
      <p className="muted">Coloque aqui o que achou do calendário e da estratégia: o que gostou, o que quer mais, o que quer mudar. Você já vê o resultado nas suas próximas entregas.</p>
      <textarea className="textarea" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)}
        placeholder="Ex.: Gostei muito dos reels de bastidores. Quero mais conteúdos mostrando os resultados das clientes." aria-label="Seu feedback para a equipe" />
      <button className="btn" disabled={busy || !text.trim()} onClick={send}><Icon name="send" />{busy ? 'Enviando…' : 'Enviar feedback'}</button>
    </section>
  );
}

/** Topo da área de aprovação. Com cor de destaque (ex.: Lipedema Pro), a faixa fica na cor, para a cliente não confundir com a outra área dela. */
function PortalTopo({ client }: { client: PortalData['client'] }) {
  const cor = client.cor;
  return (
    <header className="ptop" style={cor ? { background: cor, color: '#fff', borderBottomColor: cor } : undefined}>
      <div className="in">
        <span className="brand" style={cor ? { filter: 'brightness(0) invert(1)' } : undefined}><Wordmark /></span>
        <div className="client" style={cor ? { color: 'rgba(255,255,255,.85)' } : undefined}>Área de aprovação<b style={cor ? { color: '#fff' } : undefined}>{cor ? `🟢 ${client.name}` : client.name}</b></div>
      </div>
    </header>
  );
}
