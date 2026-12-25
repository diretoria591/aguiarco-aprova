'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { removeFiles } from '@/lib/upload';
import { MAX_UPLOAD_MB, TYPES } from '@/lib/constants';
import { COVER_PREFIX } from '@/lib/media';
import { driveRef, isVideoName, type ScanFile, type ScanPost, type ScanState } from '@/lib/scanner';
import { fromScan, isVideo, storeMedia, Thumb, type Media } from './shared';
import type { Client, PostFormat } from '@/lib/types';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { errMsg, normalizeIg } from '@/components/admin/client-form';
import { useMe } from '@/components/admin/me';
import { ForwardPicker } from '@/components/admin/forward-picker';
import { listDoers } from '@/app/dashboard/alteracoes/actions';
import type { Doer } from '@/lib/alteracoes';
import { approveDesign } from '@/app/dashboard/design/actions';

type Item = Omit<ScanPost, 'media' | 'cover'> & {
  media: Media[]; cover: Media | null; sel: boolean; keepLate: boolean; edited: boolean; pro: string;
  /** pedir alteração para a equipe antes de ir para o cliente */
  team: boolean; teamAsk: string; aviso: boolean;
  /** aprovação pela Aguiar&Co: true = já aprovado (vai para agendar); false = cliente aprova; null = escolher (vídeo) */
  aprovado: boolean | null;
};
type Step = 'link' | 'reading' | 'review' | 'importing' | 'done';
type Prog = { state: 'wait' | 'run' | 'ok' | 'err'; text: string };
type Swap = { key: string; target: 'media' | 'add' | 'cover'; idx?: number };

const LABEL: Record<ScanState, string> = { ok: 'Pronto', raw: 'Material bruto', fix: 'Em alteração', gone: 'Já foi', dup: 'Já está no Aprova' };
const COVER_FORMATS: PostFormat[] = ['reels', 'video', 'destaque'];
const MULTI: PostFormat[] = ['carrossel', 'stories'];
const dm = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : 'sem data');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Mantém o começo do título ("Reels 04/12 · …") de acordo com a data e o formato. */
function retitle(it: Item, date: string, format: PostFormat): string {
  const old = `${TYPES[it.format].label} ${dm(it.date)}`;
  return it.title.startsWith(old) ? `${TYPES[format].label} ${dm(date)}${it.title.slice(old.length)}` : it.title;
}
/** Domingo da semana de `iso` (a semana vai de segunda a domingo). */
const sundayOf = (iso: string) => addDays(iso, (7 - new Date(`${iso}T12:00:00`).getDay()) % 7);
type Range = 'mes' | 'ate';
const rangeKey = (clientId: string) => `aprova:scanner-ate:${clientId}`;
const locked = (it: Item) => it.state === 'gone' || it.state === 'dup';

export function ScannerView({ client, initialUrl = '', deArte = false, arteId = '' }: { client: Pick<Client, 'id' | 'name' | 'segment' | 'aviso_legal' | 'aprovacao_interna'>; initialUrl?: string; deArte?: boolean; arteId?: string }) {
  const me = useMe();
  const { toast } = useUI();
  const [step, setStep] = useState<Step>('link');
  const [url, setUrl] = useState(initialUrl);
  const [error, setError] = useState('');
  const [docTitle, setDocTitle] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [files, setFiles] = useState<ScanFile[]>([]);
  const [filter, setFilter] = useState<'all' | 'ok' | 'raw' | 'gone'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [snap, setSnap] = useState<Item | null>(null);
  const [swap, setSwap] = useState<Swap | null>(null);
  const [swapLink, setSwapLink] = useState('');
  const [checked, setChecked] = useState(false);
  const [prog, setProg] = useState<Record<string, Prog>>({});
  const [range, setRange] = useState<Range>('mes');
  const [ate, setAte] = useState('');
  const [later, setLater] = useState(0);
  /** posts que foram para a equipe: key → id do post criado */
  const [teamPosts, setTeamPosts] = useState<Record<string, string>>({});
  const [doers, setDoers] = useState<Doer[] | null>(null);
  const [forwarded, setForwarded] = useState<Record<string, boolean>>({});
  const today = todayIso();
  const thisSun = sundayOf(today);
  const nextSun = addDays(thisSun, 7);

  // lembra, por cliente, se o envio é semanal (só neste navegador)
  useEffect(() => {
    try { if (localStorage.getItem(rangeKey(client.id)) === 'ate') setRange('ate'); } catch { /* sem armazenamento */ }
  }, [client.id]);
  function chooseRange(v: Range) {
    setRange(v);
    try { if (v === 'ate') localStorage.setItem(rangeKey(client.id), 'ate'); else localStorage.removeItem(rangeKey(client.id)); } catch { /* sem armazenamento */ }
  }
  const beauty = client.segment === 'beleza';

  const isLate = (it: Item) => it.sel && !!it.date && it.date < today && !it.keepLate;
  const interna = !!client.aprovacao_interna;
  const aprovadoInicial = (f: PostFormat): boolean | null => (!interna ? false : f === 'reels' || f === 'video' ? null : true);
  const update = (key: string, fn: (it: Item) => Item, edited = true) =>
    setItems((cur) => cur.map((it) => (it.key === key ? { ...fn(it), ...(edited ? { edited: true } : {}) } : it)));

  async function read() {
    setError('');
    if (driveRef(url)?.folder && !interna) { setError('Esse é o link de uma pasta do Drive. Para destaques, volte e escolha “Destaques pelo scanner”.'); return; }
    if (!driveRef(url)?.folder && !/docs\.google\.com\/document\//.test(url)) { setError('Cole o link de um documento do Google Docs (docs.google.com/document/…).'); return; }
    if (range === 'ate' && !ate) { setError('Escolha até que data escanear.'); return; }
    setStep('reading');
    try {
      const res = await fetch('/api/scanner/ler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: client.id, url, ate: range === 'ate' ? ate : '', origem: deArte ? 'arte' : '' }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não consegui ler o calendário.');
      setDocTitle(data.title || 'Calendário');
      setLater(Number(data.later) || 0);
      setFiles(data.files ?? []);
      setItems((data.posts as ScanPost[]).map((p) => ({
        ...p, media: p.media.map(fromScan), cover: p.cover ? fromScan(p.cover) : null,
        sel: p.state === 'ok' && !p.reprovado, keepLate: false, edited: false, pro: '', team: false, teamAsk: '', aviso: p.format !== 'destaque', aprovado: aprovadoInicial(p.format),
      })));
      setFilter('all'); setOpen(null); setSwap(null); setChecked(false);
      setStep('review');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não consegui ler o calendário.');
      setStep('link');
    }
  }

  // ---------- importação ----------
  async function importOne(it: Item) {
    const supabase = createClient();
    const set = (state: Prog['state'], text: string) => setProg((p) => ({ ...p, [it.key]: { state, text } }));
    set('run', 'Criando o material…');
    const pro = normalizeIg(it.pro).slice(0, 80);
    const { data: post, error } = await supabase.from('posts')
      .insert({
        client_id: client.id, title: it.title.trim() || `${TYPES[it.format].label} ${dm(it.date)}`, format: it.format, caption: it.caption, scheduled_date: it.date || null, created_by: me.id, ...(pro ? { featured_professional: pro } : {}),
        ...(client.aviso_legal ? { aviso: it.aviso } : {}),
        ...(it.team ? { status: 'interno', internal_request: it.teamAsk.trim().slice(0, 3000), internal_request_by: me.name } : {}),
      })
      .select('id').single();
    if (error) throw error;
    const rows: { post_id: string; file_url: string; storage_path: string | null; file_type: string; file_name: string; order_index: number }[] = [];
    const put = (m: Media, index: number, video = false) => storeMedia(post.id, m, index, video);
    try {
      for (let i = 0; i < it.media.length; i++) {
        set('run', `Baixando ${i + 1} de ${it.media.length}${it.cover ? ' (+ capa)' : ''}…`);
        const r = await put(it.media[i], i, it.format === 'reels' || it.format === 'video');
        rows.push({ post_id: post.id, file_url: r.url, storage_path: r.path, file_type: r.type, file_name: r.name, order_index: i });
      }
      if (it.cover && COVER_FORMATS.includes(it.format)) {
        set('run', 'Baixando a capa…');
        const r = await put(it.cover, 999).catch((e: unknown) => {
          // deixa claro que o problema é a capa (o vídeo deu certo)
          throw new Error(`Capa: ${(e instanceof Error ? e.message : String(e)).replace(/^[^:]*:\s*/, '')}`);
        });
        rows.push({ post_id: post.id, file_url: r.url, storage_path: r.path, file_type: `${COVER_PREFIX}${r.type}`, file_name: r.name, order_index: -1 });
      }
      if (rows.length) {
        const { error: e2 } = await supabase.from('post_media').insert(rows);
        if (e2) throw e2;
      }
    } catch (e) {
      await removeFiles(rows.map((r) => r.storage_path)).catch(() => {});
      await supabase.from('posts').delete().eq('id', post.id);
      throw e;
    }
    if (it.team) {
      await supabase.from('activity_logs').insert({
        client_id: client.id, post_id: post.id, type: 'alteracao_interna', actor: me.name,
        action_text: `${me.name} cadastrou ${it.title} (scanner) e pediu alteração para a equipe antes de enviar ao cliente`,
      });
      setTeamPosts((t) => ({ ...t, [it.key]: post.id }));
      set('ok', 'Foi para a equipe alterar (o cliente ainda não vê)');
      return;
    }
    if (it.aprovado) {
      const { error: e3 } = await supabase.rpc('team_approve_internal', { p_post_id: post.id });
      if (e3) throw e3;
      set('ok', 'Aprovado pela Aguiar&Co: foi para agendar');
      return;
    }
    await supabase.from('activity_logs').insert({
      client_id: client.id, post_id: post.id, type: 'enviado', actor: me.name, action_text: `${me.name} enviou ${it.title} (scanner)`,
    });
    set('ok', 'Enviado para aprovação');
  }

  async function runImport() {
    const list = items.filter((it) => it.sel);
    setOpen(null); setSwap(null);
    setProg(Object.fromEntries(list.map((it) => [it.key, { state: 'wait', text: 'Na fila' } as Prog])));
    setTeamPosts({}); setForwarded({});
    if (list.some((it) => it.team)) listDoers().then(setDoers).catch(() => setDoers([]));
    setStep('importing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    let criados = 0;
    for (const it of list) {
      try { await importOne(it); criados++; } catch (e) {
        setProg((p) => ({ ...p, [it.key]: { state: 'err', text: errMsg(e) } }));
      }
    }
    // veio de uma arte em revisão ("Arte ok e enviar para o cliente"): só agora, com os posts criados, a arte fica entregue
    if (arteId && criados > 0) {
      const r = await approveDesign(arteId);
      if (!r.ok && !/não está esperando conferência/.test(r.error)) toast(r.error, 'err');
    }
    setStep('done');
  }

  // ---------- edição ----------
  function startEdit(it: Item) {
    if (open === it.key) { setOpen(null); setSnap(null); } else { setOpen(it.key); setSnap(it); }
    setSwap(null);
  }
  function applySwap(m: Media) {
    if (!swap) return;
    const { key, target, idx } = swap;
    update(key, (it) => {
      if (target === 'cover') return { ...it, cover: m, coverOptions: [] };
      if (target === 'add') return { ...it, media: [...it.media, m] };
      const media = it.media.slice(); media[idx ?? 0] = m; return { ...it, media };
    });
    setSwap(null); setSwapLink('');
  }
  function swapFromLink() {
    const r = driveRef(swapLink);
    if (!r || r.folder) { toast('Cole o link de um arquivo do Drive (não de uma pasta).', 'err'); return; }
    applySwap({ src: 'drive', id: r.id, name: 'Arquivo do Drive (link colado)' });
  }
  function swapFromFile(list: FileList | null) {
    const f = list?.[0];
    if (!f) return;
    if (!/^(image|video)\//.test(f.type)) { toast(`“${f.name}” não é foto nem vídeo.`, 'err'); return; }
    if (swap?.target === 'cover' && !f.type.startsWith('image/')) { toast('A capa precisa ser uma imagem.', 'err'); return; }
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) { toast(`“${f.name}” passa de ${MAX_UPLOAD_MB} MB.`, 'err'); return; }
    applySwap({ src: 'local', file: f, name: f.name });
  }

  const counts = useMemo(() => {
    const c = { ok: 0, raw: 0, gone: 0 };
    items.forEach((it) => { if (it.state === 'ok') c.ok++; else if (it.state === 'raw' || it.state === 'fix') c.raw++; else c.gone++; });
    return c;
  }, [items]);
  const shown = items.filter((it) => filter === 'all' || (filter === 'ok' ? it.state === 'ok' : filter === 'raw' ? (it.state === 'raw' || it.state === 'fix') : locked(it)));
  const selected = items.filter((it) => it.sel);
  const lateN = selected.filter(isLate).length;
  const emptyN = selected.filter((it) => !it.media.length && !it.caption.trim()).length;
  const teamN = selected.filter((it) => it.team).length;
  const askN = selected.filter((it) => it.team && !it.teamAsk.trim()).length;
  const semDataN = selected.filter((it) => !it.date).length;
  const escolherN = selected.filter((it) => !it.team && it.aprovado === null).length;
  const canSend = selected.length > 0 && !lateN && !emptyN && !askN && !semDataN && !escolherN && checked;
  const toClientN = selected.length - teamN;
  const sendLabel = !selected.length ? 'Marque pelo menos um post' : semDataN ? `Coloque a data em ${semDataN} post${semDataN > 1 ? 's' : ''}` : escolherN ? `Escolha quem aprova ${escolherN} vídeo${escolherN > 1 ? 's' : ''}` : lateN ? 'Resolva as datas' : emptyN ? 'Tem post sem arquivo e sem texto'
    : askN ? 'Escreva o que a equipe vai alterar' : !checked ? 'Confirme que conferiu'
    : !teamN ? `Enviar ${selected.length} para aprovação` : !toClientN ? `Mandar ${teamN} para a equipe alterar` : `Enviar ${toClientN} ao cliente e ${teamN} para a equipe`;

  function swapPanel() {
    if (!swap) return null;
    const isCover = swap.target === 'cover';
    const choices = files.filter((f) => !isCover || !isVideoName(f.name));
    return (
      <div className="sc-swap">
        <b>{isCover ? 'Trocar a capa' : swap.target === 'add' ? 'Adicionar um arquivo' : 'Trocar este arquivo'}</b>
        {choices.length > 0 && (
          <div className="sc-opt">
            <span>Escolher um arquivo que está no calendário</span>
            <div className="sc-pick">
              {choices.map((f) => <button type="button" key={f.id} onClick={() => applySwap(fromScan(f))}>{f.name}</button>)}
            </div>
          </div>
        )}
        <div className="sc-opt">
          <span>Colar o link de um arquivo do Drive</span>
          <div className="linkrow" style={{ marginTop: 0 }}>
            <input className="input" value={swapLink} onChange={(e) => setSwapLink(e.target.value)} placeholder="https://drive.google.com/file/d/…" />
            <button type="button" className="btn line sm" onClick={swapFromLink} disabled={!swapLink.trim()}>Usar</button>
          </div>
        </div>
        <div className="sc-opt">
          <span>Enviar do computador ou do celular</span>
          <input type="file" accept={isCover ? 'image/*' : 'image/*,video/*'} onChange={(e) => { swapFromFile(e.target.files); e.target.value = ''; }} />
        </div>
        <div><button type="button" className="btn ghost sm" onClick={() => setSwap(null)}>Cancelar</button></div>
      </div>
    );
  }

  function editor(it: Item) {
    const multi = MULTI.includes(it.format);
    const hasCover = COVER_FORMATS.includes(it.format);
    return (
      <div className="sc-editor">
        <div className="sc-egrid">
          <div className="field">
            <label htmlFor={`d-${it.key}`}>Data de postagem</label>
            <input className="input" type="date" id={`d-${it.key}`} value={it.date}
              onChange={(e) => e.target.value && update(it.key, (x) => ({ ...x, date: e.target.value, title: retitle(x, e.target.value, x.format), keepLate: false }))} />
          </div>
          <div className="field">
            <label htmlFor={`f-${it.key}`}>Formato</label>
            <select className="input" id={`f-${it.key}`} value={it.format}
              onChange={(e) => update(it.key, (x) => {
                const format = e.target.value as PostFormat;
                return { ...x, format, title: retitle(x, x.date, format), media: MULTI.includes(format) ? x.media : x.media.slice(0, 1), cover: COVER_FORMATS.includes(format) ? x.cover : null };
              })}>
              {(Object.keys(TYPES) as PostFormat[]).map((k) => <option key={k} value={k}>{TYPES[k].label}</option>)}
            </select>
          </div>
          <div className="field sc-full">
            <label htmlFor={`t-${it.key}`}>Título no Aprova</label>
            <input className="input" id={`t-${it.key}`} value={it.title} onChange={(e) => update(it.key, (x) => ({ ...x, title: e.target.value }))} />
          </div>
        </div>

        <div className="sc-block">
          <div className="sc-bhead">
            <b>{it.format === 'carrossel' ? 'Cards do carrossel' : it.format === 'reels' || it.format === 'video' ? 'Vídeo' : multi ? 'Arquivos' : 'Arte'}</b>
            {(multi || !it.media.length) && <button type="button" className="btn line sm" onClick={() => setSwap({ key: it.key, target: 'add' })}><Icon name="plus" />Adicionar</button>}
          </div>
          {!it.media.length && <p className="small muted" style={{ margin: 0 }}>Nenhum arquivo. Adicione a arte ou o vídeo final.</p>}
          {it.media.map((m, k) => (
            <div key={`${k}-${m.name}`}>
              <div className="sc-mitem">
                <Thumb m={m} className="sc-mini" />
                <div className="sc-mname">{m.name}<small>{multi ? `Card ${k + 1}` : isVideo(m) ? 'Vídeo' : 'Imagem'}{m.src === 'local' ? ' · do seu aparelho' : ''}</small></div>
                <div className="sc-mtools">
                  {multi && it.media.length > 1 && <>
                    <button type="button" className="sc-tb" aria-label="Subir" disabled={k === 0}
                      onClick={() => update(it.key, (x) => { const a = x.media.slice(); [a[k - 1], a[k]] = [a[k], a[k - 1]]; return { ...x, media: a }; })}>↑</button>
                    <button type="button" className="sc-tb" aria-label="Descer" disabled={k === it.media.length - 1}
                      onClick={() => update(it.key, (x) => { const a = x.media.slice(); [a[k + 1], a[k]] = [a[k], a[k + 1]]; return { ...x, media: a }; })}>↓</button>
                  </>}
                  <button type="button" className="sc-tb" onClick={() => setSwap({ key: it.key, target: 'media', idx: k })}>Trocar</button>
                  <button type="button" className="sc-tb" onClick={() => update(it.key, (x) => ({ ...x, media: x.media.filter((_, j) => j !== k) }))}>Remover</button>
                </div>
              </div>
              {swap?.key === it.key && swap.target === 'media' && swap.idx === k && swapPanel()}
            </div>
          ))}
          {swap?.key === it.key && swap.target === 'add' && swapPanel()}
        </div>

        {hasCover && (
          <div className="sc-block">
            <div className="sc-bhead"><b>Capa</b></div>
            <div className="sc-mitem">
              <Thumb m={it.cover} className="sc-mini" />
              <div className="sc-mname">{it.cover ? it.cover.name : 'Sem capa'}<small>{it.cover ? 'Imagem de capa' : 'O feed usa o primeiro quadro do vídeo'}</small></div>
              <div className="sc-mtools">
                <button type="button" className="sc-tb" onClick={() => setSwap({ key: it.key, target: 'cover' })}>{it.cover ? 'Trocar capa' : 'Escolher capa'}</button>
                {it.cover && <button type="button" className="sc-tb" onClick={() => update(it.key, (x) => ({ ...x, cover: null }))}>Remover</button>}
              </div>
            </div>
            {it.coverOptions.length > 0 && (
              <div className="sc-pick">
                <span className="small muted">Opções do doc:</span>
                {it.coverOptions.map((f) => <button type="button" key={f.id} onClick={() => update(it.key, (x) => ({ ...x, cover: fromScan(f), coverOptions: [] }))}>{f.name}</button>)}
              </div>
            )}
            {swap?.key === it.key && swap.target === 'cover' && swapPanel()}
          </div>
        )}

        <div className="field">
          <label htmlFor={`c-${it.key}`}>Legenda</label>
          <textarea className="textarea" id={`c-${it.key}`} rows={7} value={it.caption} onChange={(e) => update(it.key, (x) => ({ ...x, caption: e.target.value }))} />
          <span className={`sc-count${it.caption.length > 2200 ? ' over' : ''}`}>{it.caption.length} / 2.200 caracteres</span>
        </div>
        {beauty && (
          <div className="field">
            <label htmlFor={`p-${it.key}`}>Profissional que aparece <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
            <input className="input" id={`p-${it.key}`} value={it.pro} placeholder="@ da profissional" onChange={(e) => update(it.key, (x) => ({ ...x, pro: e.target.value }))} />
          </div>
        )}
        {client.aviso_legal && (
          <label className="sc-conf" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" checked={it.aviso} onChange={(e) => update(it.key, (x) => ({ ...x, aviso: e.target.checked }))} />
            <span>Procedimento ou antes e depois: incluir o aviso obrigatório na legenda <span className="muted">(desmarque se for só comercial)</span></span>
          </label>
        )}
        <div className="field">
          <label>Antes de ir para o cliente</label>
          <div className="chips" role="radiogroup">
            {interna && <button type="button" role="radio" aria-checked={!it.team && it.aprovado === true} className={`chip-opt${!it.team && it.aprovado === true ? ' on' : ''}`} onClick={() => update(it.key, (x) => ({ ...x, team: false, aprovado: true }))}>Já aprovado pela Aguiar&amp;Co</button>}
            <button type="button" role="radio" aria-checked={!it.team && it.aprovado === false} className={`chip-opt${!it.team && it.aprovado === false ? ' on' : ''}`} onClick={() => update(it.key, (x) => ({ ...x, team: false, aprovado: false }))}>Enviar para o cliente aprovar</button>
            <button type="button" role="radio" aria-checked={it.team} className={`chip-opt${it.team ? ' on' : ''}`} onClick={() => update(it.key, (x) => ({ ...x, team: true, sel: true }))}>Pedir alteração para a equipe</button>
          </div>
          {it.team && (
            <>
              <textarea className="textarea" rows={3} style={{ marginTop: 8 }} aria-label="O que precisa alterar" value={it.teamAsk}
                onChange={(e) => update(it.key, (x) => ({ ...x, teamAsk: e.target.value }))}
                placeholder="Ex.: As fotos estão repetidas de conteúdos que já usamos. Trocar por fotos novas." />
              <span className="hint">O cliente só vê depois da sua revisão. No fim da importação você escolhe quem faz e o prazo.</span>
            </>
          )}
        </div>
        <div className="sc-eactions">
          <button type="button" className="btn line sm" onClick={() => { if (snap) setItems((cur) => cur.map((x) => (x.key === it.key ? snap : x))); setSwap(null); }}>Desfazer alterações</button>
          <button type="button" className="btn sm" onClick={() => { setOpen(null); setSnap(null); setSwap(null); }}>Salvar</button>
        </div>
      </div>
    );
  }

  const stepIdx = { link: 1, reading: 2, review: 3, importing: 4, done: 5 }[step];
  const teamDoneN = Object.keys(teamPosts).length;
  const okN = Object.values(prog).filter((p) => p.state === 'ok').length - teamDoneN;
  const errN = Object.values(prog).filter((p) => p.state === 'err').length;

  return (
    <div className="sc">
      <Link prefetch={false} className="back" href={`/dashboard/clientes/${client.id}`}><Icon name="left" />{client.name}</Link>
      <h1 className="sc-h1">Cadastrar <b>pelo scanner</b></h1>
      <ol className="sc-steps">
        {['Colar o link', 'Ler o doc', 'Revisar', 'Importar', 'Pronto'].map((l, i) => (
          <li key={l} className={i + 1 === stepIdx ? 'on' : i + 1 < stepIdx ? 'done' : ''}><i>{i + 1 < stepIdx ? '✓' : i + 1}</i>{l}</li>
        ))}
      </ol>

      {step === 'link' && (
        <section className="card sc-pad">
          <div className="sc-warn"><b>O scanner exige mais atenção.</b> O Aprova lê o calendário sozinho e pode errar uma data, um arquivo ou uma legenda. Na revisão, confira post por post antes de enviar.</div>
          <div className="field">
            <label htmlFor="sc-url">{interna ? 'Link da pasta do Drive (ou do calendário no Google Docs)' : 'Link do calendário no Google Docs'}</label>
            <input className="input" id="sc-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/document/d/…"
              onKeyDown={(e) => { if (e.key === 'Enter') read(); }} />
            <span className="hint">O doc e os arquivos do Drive precisam estar abertos para “qualquer pessoa com o link”.</span>
          </div>
          <div className="field">
            <label>O que escanear</label>
            <div className="chips" role="radiogroup" aria-label="O que escanear">
              <button type="button" role="radio" aria-checked={range === 'mes'} className={`chip-opt${range === 'mes' ? ' on' : ''}`} onClick={() => chooseRange('mes')}>O mês inteiro</button>
              <button type="button" role="radio" aria-checked={range === 'ate'} className={`chip-opt${range === 'ate' ? ' on' : ''}`} onClick={() => chooseRange('ate')}>Só até uma data</button>
            </div>
            {range === 'ate' && (
              <div className="sc-range">
                <div className="sc-pick">
                  <button type="button" className={ate === thisSun ? 'on' : ''} onClick={() => setAte(thisSun)}>Esta semana (até {dm(thisSun)})</button>
                  <button type="button" className={ate === nextSun ? 'on' : ''} onClick={() => setAte(nextSun)}>Até a próxima semana ({dm(nextSun)})</button>
                </div>
                <input className="input" type="date" aria-label="Escanear até" value={ate} onChange={(e) => setAte(e.target.value)} />
                <span className="hint">{ate ? `Só entram os posts até ${dm(ate)}. Os depois disso ficam para o próximo envio: é só colar o mesmo link de novo.` : 'Para clientes que recebem o envio por semana.'}</span>
              </div>
            )}
          </div>
          {error && <p className="sc-err">{error}</p>}
          <div className="sc-actions"><button className="btn" onClick={read} disabled={!url.trim() || (range === 'ate' && !ate)}><Icon name="doc" />Ler calendário</button></div>
        </section>
      )}

      {step === 'reading' && (
        <section className="card sc-pad sc-reading"><div className="sc-spin" /><p>Lendo o calendário e comparando com o que já está no Aprova…</p></section>
      )}

      {step === 'review' && (
        <>
          <div className="sc-warn"><b>Confira cada post antes de enviar.</b> Abra em Editar e veja data, arquivos, capa e legenda. O cliente recebe exatamente o que estiver aqui.</div>
          <p className="small muted" style={{ margin: 0 }}>{docTitle} · {items.length} posts encontrados{range === 'ate' && ate ? ` até ${dm(ate)}` : ''}{later > 0 ? ` · ${later} ${later === 1 ? 'post depois dessa data ficou' : 'posts depois dessa data ficaram'} para o próximo envio` : ''}</p>
          <div className="sc-sum">
            {([['all', 'Todos', items.length], ['ok', 'Prontos, já marcados', counts.ok], ['raw', 'Material bruto ou em alteração', counts.raw], ['gone', 'Já foram ou já estão no Aprova', counts.gone]] as const).map(([k, l, n]) => (
              <button key={k} className={`sc-sumb ${k} ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}><span className="n">{n}</span><span className="l">{l}</span></button>
            ))}
          </div>
          {!items.length && <div className="card sc-pad"><p className="muted" style={{ margin: 0 }}>{later > 0 ? `Não tem nenhum post até ${dm(ate)} nesse calendário. Volte e escolha uma data mais para frente.` : 'Não achei nenhum post. Cada post precisa começar por uma data (ex.: 04/12) e ter os campos Formato, Material e Legenda.'}</p></div>}
          <div className="sc-list">
            {shown.map((it) => {
              const lk = locked(it);
              const late = !lk && it.sel && !!it.date && it.date < today;
              return (
                <div key={it.key} className={`sc-row${it.sel ? ' sel' : ''}${lk ? ' off' : ''}`}>
                  <input type="checkbox" checked={it.sel} disabled={lk} aria-label={`Importar post de ${dm(it.date)}`}
                    onChange={(e) => update(it.key, (x) => ({ ...x, sel: e.target.checked }), false)} />
                  <Thumb m={it.cover ?? it.media[0] ?? null} />
                  <div className="sc-main">
                    <div className="sc-rhead">
                      <b style={!it.date ? { color: 'var(--late)' } : undefined}>{dm(it.date)}</b><span className="sc-fmt">{TYPES[it.format].label}</span>
                      {interna && !lk && !it.team && (
                        <span className="sc-fmt" style={it.aprovado === null ? { color: 'var(--late)' } : undefined}>
                          {it.aprovado === null ? 'Escolha quem aprova (em Editar)' : it.aprovado ? 'Já aprovado pela Aguiar&Co' : 'Cliente aprova'}
                        </span>
                      )}
                      {it.media.length > 1 && <span className="sc-fmt">{it.media.length} arquivos</span>}
                      {it.edited && <span className="sc-edited">Alterado</span>}
                      {it.team && <span className="sc-team">Vai para a equipe alterar</span>}
                      {client.aviso_legal && !lk && <span className="sc-fmt">{it.aviso ? 'Com aviso obrigatório' : 'Sem aviso (comercial)'}</span>}
                      {it.reprovado && <span className="sc-rep">Reprovado pelo cliente</span>}
                      <span className={`sc-st ${it.state}`}>{LABEL[it.state]}</span>
                    </div>
                    {it.reprovado && (
                      <div className="sc-why sc-rep-why">
                        <b>O cliente reprovou “{it.reprovado.titulo}”</b>{it.reprovado.motivo ? <> · motivo: “{it.reprovado.motivo}”</> : null}.
                        {' '}O reprovado continua no Aprova. Se este for uma versão nova, marque para enviar de novo.
                      </div>
                    )}
                    {it.caption ? <div className="sc-cap">{it.caption.replace(/\s+/g, ' ')}</div> : interna && <div className="sc-cap"><b>{it.title}</b> · sem legenda (coloque em Editar)</div>}
                    <div className="sc-why">{it.why}</div>
                    {it.team && it.teamAsk.trim() && <div className="sc-why"><b>Pedido para a equipe:</b> {it.teamAsk.trim()}</div>}
                    {it.flags.length > 0 && <div className="sc-flags">{it.flags.map((f) => <span key={f}>{f}</span>)}</div>}
                    {late && !it.keepLate && (
                      <div className="sc-late" role="alert">
                        <span><b>Atenção:</b> esse post era para {dm(it.date)} e essa data já passou. Altere a data antes de enviar.</span>
                        <div className="sc-actions">
                          <button className="btn line sm" onClick={() => update(it.key, (x) => ({ ...x, date: addDays(today, 1), title: retitle(x, addDays(today, 1), x.format) }))}>Mudar para amanhã ({dm(addDays(today, 1))})</button>
                          <button className="btn line sm" onClick={() => { if (open !== it.key) startEdit(it); setTimeout(() => document.getElementById(`d-${it.key}`)?.focus(), 50); }}>Escolher outra data</button>
                          <button className="btn line sm" onClick={() => update(it.key, (x) => ({ ...x, keepLate: true }), false)}>Manter {dm(it.date)}</button>
                        </div>
                      </div>
                    )}
                    {late && it.keepLate && <div className="sc-late kept">Data mantida em {dm(it.date)}, mesmo já tendo passado.</div>}
                    {it.state === 'gone' && (
                      <div><button className="btn line sm" onClick={() => update(it.key, (x) => ({ ...x, state: 'ok', sel: true, why: 'Liberado por você: o doc dizia que já tinha ido' }), false)}>Enviar mesmo assim</button></div>
                    )}
                    {!lk && <div><button className="btn line sm" onClick={() => startEdit(it)}><Icon name="edit" />{open === it.key ? 'Fechar edição' : 'Editar'}</button></div>}
                    {open === it.key && editor(it)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="sc-bar">
            <div className="sc-bar-in">
              <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
                <span className="small">{lateN ? <span style={{ color: 'var(--late)' }}><b>{lateN}</b> {lateN === 1 ? 'post marcado tem data que já passou' : 'posts marcados têm data que já passou'}.</span> : <><b>{selected.length}</b> {selected.length === 1 ? 'post marcado' : 'posts marcados'} · {items.length - selected.length} ficam de fora</>}</span>
                <label className="sc-conf"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> Conferi todos os posts marcados</label>
              </div>
              <div className="sc-actions">
                <button className="btn line sm" onClick={() => setStep('link')}>Voltar</button>
                <button className="btn" disabled={!canSend} onClick={runImport}><Icon name="send" />{sendLabel}</button>
              </div>
            </div>
          </div>
        </>
      )}

      {(step === 'importing' || step === 'done') && (
        <section className="card sc-pad">
          {step === 'importing'
            ? <h2>Importando <b>{Object.keys(prog).length} posts</b></h2>
            : <h2><b>{okN} {okN === 1 ? 'material enviado' : 'materiais enviados'}</b> para aprovação{teamDoneN ? ` · ${teamDoneN} com a equipe` : ''}{errN ? ` · ${errN} com erro` : ''}</h2>}
          <p className="small muted" style={{ margin: '4px 0 14px' }}>{step === 'importing' ? 'Baixando do Drive e guardando no Aprova. Deixe esta tela aberta até terminar.' : `${client.name} já vê os materiais no link de sempre.`}</p>
          <div className="sc-prog">
            {items.filter((it) => prog[it.key]).map((it) => (
              <div key={it.key} className={`sc-pitem ${prog[it.key].state}`}>
                <b>{dm(it.date)}</b>
                <div style={{ minWidth: 0 }}><div className="sc-ptitle">{it.title}</div><div className="small">{prog[it.key].text}</div></div>
                <span className="sc-pdot" aria-hidden />
              </div>
            ))}
          </div>
          {step === 'done' && Object.keys(teamPosts).length > 0 && (
            <div className="sc-teamfwd">
              <h3>Quem faz <b>as alterações</b>?</h3>
              <p className="small muted" style={{ margin: 0 }}>Esses posts estão salvos, mas {client.name} ainda não vê. Eles vão para o cliente quando a revisão der “Tudo certo”. Se preferir, escolha depois em Alterações › Para encaminhar.</p>
              {items.filter((it) => teamPosts[it.key]).map((it) => (
                <div key={it.key} className="sc-teamitem">
                  <div className="sc-rhead"><b>{dm(it.date)}</b><span className="sc-fmt">{TYPES[it.format].label}</span><span className="sc-ptitle">{it.title}</span></div>
                  <div className="alt-ask"><b>O que alterar:</b> “{it.teamAsk.trim()}”</div>
                  {forwarded[it.key]
                    ? <p className="small" style={{ margin: 0, color: 'var(--ok)' }}>✓ Encaminhado</p>
                    : doers === null ? <p className="small muted" style={{ margin: 0 }}>Carregando a equipe…</p>
                    : doers.length ? <ForwardPicker postId={teamPosts[it.key]} publish={it.date} doers={doers} today={today} onDone={() => setForwarded((f) => ({ ...f, [it.key]: true }))} />
                    : <p className="small muted" style={{ margin: 0 }}>Ficou em <Link prefetch={false} href={`/dashboard/alteracoes?aba=encaminhar&cliente=${client.id}`}>Alterações › Para encaminhar</Link> para a Kim ou o João escolherem quem faz.</p>}
                </div>
              ))}
            </div>
          )}
          {step === 'done' && (
            <div className="sc-actions" style={{ marginTop: 16 }}>
              <Link prefetch={false} className="btn" href={`/dashboard/clientes/${client.id}?avisar=1`}><Icon name="bell" />Voltar e avisar o cliente</Link>
              <Link prefetch={false} className="btn line" href={`/dashboard/clientes/${client.id}`}>Voltar para {client.name}</Link>
              {errN > 0 && <button className="btn line" onClick={() => { setItems((cur) => cur.map((it) => ({ ...it, sel: prog[it.key]?.state === 'err' }))); setChecked(false); setStep('review'); }}>Revisar os que deram erro</button>}
            </div>
          )}
          {step === 'done' && items.some((it) => !prog[it.key]) && (
            <p className="small muted" style={{ marginTop: 14 }}>Ficaram de fora {items.filter((it) => !prog[it.key]).length} posts (material bruto, já foram ou não marcados). Quando estiverem prontos, é só colar o mesmo link de novo: o Aprova pula o que já importou.</p>
          )}
        </section>
      )}
    </div>
  );
}
