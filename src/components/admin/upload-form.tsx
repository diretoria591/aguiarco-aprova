'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { removeFiles, safePath, uploadFile } from '@/lib/upload';
import { MAX_UPLOAD_MB, TYPES } from '@/lib/constants';
import { COVER_PREFIX, EMBED_PREFIX, embedLabel, embedThumb, isEmbed, parseVideoLink, splitMedia, type Embed, isLooseEmbed } from '@/lib/media';
import type { Client, Post, PostFormat, PostMedia } from '@/lib/types';
import { Icon } from '@/components/icon';
import { Modal, useUI } from '@/components/ui';
import { errMsg, normalizeIg } from './client-form';
import { useMe } from './me';
import { STAGED_PREFIX, type Doer, type Plan, type PlanRef } from '@/lib/alteracoes';
import { todayYMD } from '@/lib/format';
import { listDoers } from '@/app/dashboard/alteracoes/actions';
import { ForwardPicker } from './forward-picker';
import { DataPublicacao } from './data-publicacao';

const ACCEPT = /^(image|video)\/|application\/pdf/;
/** Formatos que aceitam capa personalizada. */
const COVER_FORMATS: PostFormat[] = ['reels', 'video', 'destaque'];

/**
 * Item da lista de arquivos. Em "nova versão" a lista já começa com os
 * arquivos atuais (`keep`); trocar um deles vira `file`/`link` com `was`
 * apontando para o original (dá para desfazer).
 */
type Item =
  | { kind: 'keep'; media: PostMedia }
  | { kind: 'file'; file: File; was?: PostMedia }
  | { kind: 'link'; embed: Embed; was?: PostMedia };
type MediaRow = { post_id: string; file_url: string; storage_path: string | null; file_type: string; file_name: string; order_index: number };
const itemKey = (it: Item, i: number) =>
  it.kind === 'keep' ? it.media.id
    : it.kind === 'file' ? `${it.file.name}-${it.file.size}-${it.file.lastModified}-${i}` : `${it.embed.src}-${i}`;

/** Miniatura de um arquivo que já está no post. */
function MediaThumb({ m }: { m: PostMedia }) {
  if (m.file_type.startsWith('image/')) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={m.file_url} alt="" />;
  }
  if (m.file_type.startsWith('video/')) return <video src={`${m.file_url}#t=0.1`} muted preload="metadata" />;
  if (isEmbed(m)) {
    const thumb = embedThumb(m.file_url);
    return (
      <div className="emb" style={thumb ? { backgroundImage: `linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)),url("${thumb}")` } : undefined}>
        <Icon name="video" /><span>{embedLabel(m.file_type)}</span>
      </div>
    );
  }
  return <span>{m.file_name}</span>;
}

/** Como chamar a posição N do post no recado ("tela 2", "o vídeo"…). */
function slotName(format: PostFormat, olds: PostMedia[], m: PostMedia) {
  const i = olds.indexOf(m);
  if (olds.length > 1) return format === 'carrossel' ? `a tela ${i + 1}` : format === 'destaque' ? `o story ${i + 1}` : `o item ${i + 1}`;
  if (m.file_type.startsWith('image/')) return 'a imagem';
  if (m.file_type.startsWith('video/') || isEmbed(m)) return 'o vídeo';
  return 'o arquivo';
}

function joinPt(list: string[]) {
  return list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
}

function Preview({ file }: { file: File }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  if (file.type.startsWith('image/')) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" />;
  }
  if (file.type.startsWith('video/')) return <video src={`${url}#t=0.1`} muted />;
  return <span>{file.name}</span>;
}

/**
 * Modo "alteração encaminhada": a versão nova fica guardada (o cliente não vê) até a revisão.
 * Os arquivos que já estão na versão em andamento vêm com id `s:<id>`.
 */
export type StageMode = {
  alteracaoId: string;
  /** Texto do botão, ex.: "Terminei, passar para a Brenda" ou "Entregar para revisão". */
  submitLabel: string;
  /** Para onde vai depois, ex.: "para a Brenda" ou "para a revisão da Kim ou do João". */
  goesTo: string;
  /** observação da Kim/João ao encaminhar */
  obs?: string;
  obsBy?: string;
  /** pedido feito pela equipe antes de enviar (no lugar do pedido do cliente) */
  ask?: { text: string; by: string };
  onFinish: (plan: Plan, note: string, summary: string) => Promise<boolean>;
};

/**
 * Modo "eu mesma reeditei" (Kim ou João, direto de "Para encaminhar"): sobe a versão nova e escolhe
 * se ela volta para o cliente reaprovar ou se já fica validada e vai para a fila de agendamento.
 */
export type DirectMode = {
  /** Chamado depois que a versão nova já foi salva, quando a escolha é "já validar". */
  onValidate: (note: string) => Promise<boolean>;
};
type After = 'cliente' | 'agendar';

/**
 * Material novo já preenchido (ex.: arte que veio da seção Design). Opcional: sem ele o formulário
 * funciona como sempre. `onCreated` recebe o id do material criado.
 */
export type UploadPreset = {
  title: string; format: PostFormat; scheduled: string | null; artUrl: string;
  /** legenda que já veio pronta (pedido de legenda ligado ao mesmo texto) */
  caption?: string;
  /** capa que já veio pronta (ex.: a social escolheu a capa do vídeo) */
  coverUrl?: string;
  onCreated: (postId: string) => Promise<unknown> | void;
};

export function UploadForm({
  client, material, onClose, onDone, stage, direct, preset,
}: { client: Client; material?: Post; onClose: () => void; onDone?: () => void; stage?: StageMode; direct?: DirectMode; preset?: UploadPreset }) {
  const isVersion = !!material;
  const router = useRouter();
  const me = useMe();
  const { toast, confirm } = useUI();
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const coverRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const oldItems = useMemo(
    () => (material ? splitMedia([...material.post_media].sort((a, b) => a.order_index - b.order_index)).items : []),
    [material],
  );
  const [itemsState, setItems] = useState<Item[]>(() => {
    const keep = oldItems.map((media) => ({ kind: 'keep' as const, media }));
    // arte que veio do Design: link do Drive já entra como arquivo (Canva fica só como link para abrir)
    const embed = !material && preset?.artUrl ? parseVideoLink(preset.artUrl) : null;
    return embed && embed.provider === 'drive' ? [...keep, { kind: 'link' as const, embed }] : keep;
  });
  const items = itemsState;
  const [link, setLink] = useState('');
  /** posição que está sendo trocada (mostra a barra "trocar por arquivo ou link") */
  const [replacing, setReplacing] = useState<number | null>(null);
  const [replaceLink, setReplaceLink] = useState('');
  const oldCover = material ? splitMedia(material.post_media).cover : null;
  const lastAsk = material ? [...material.comments].reverse().find((c) => c.author_role === 'client' && c.kind === 'adjustment') : undefined;
  const [cover, setCover] = useState<File | null>(null);
  const [dropOldCover, setDropOldCover] = useState(false);
  // capa pronta (social): entra como se tivesse sido escolhida aqui
  const presetCover = preset?.coverUrl;
  useEffect(() => {
    if (!presetCover) return;
    let vivo = true;
    fetch(presetCover).then((r) => (r.ok ? r.blob() : null)).then((b) => {
      if (!vivo || !b || !b.type.startsWith('image/')) return;
      const ext = (b.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      setCover((cur) => cur ?? new File([b], `capa.${ext}`, { type: b.type }));
    }).catch(() => {});
    return () => { vivo = false; };
  }, [presetCover]);
  const [type, setType] = useState<PostFormat>(material?.format ?? preset?.format ?? 'carrossel');
  /** a data escolhida já tem post no feed (e não marcou "mesmo assim") */
  const [diaOcupado, setDiaOcupado] = useState(false);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  /** só no modo direto: para onde vai a versão nova */
  const [after, setAfter] = useState<After>('cliente');
  const validate = !!direct && after === 'agendar';
  /** material novo: vai direto para o cliente ou passa antes por uma alteração da equipe */
  // cliente com aprovação interna (ex.: JAH): post já vem aprovado; vídeo vai para o cliente aprovar
  const ehVideo = (t: PostFormat) => t === 'reels' || t === 'video';
  // vídeo desses clientes: nada marcado, a pessoa escolhe (vai para o cliente aprovar ou já aprovado)
  const destInicial = (t: PostFormat) => (client.aprovacao_interna ? (ehVideo(t) ? null : 'aprovado') : 'cliente');
  const [dest, setDestRaw] = useState<'cliente' | 'equipe' | 'aprovado' | 'cliente_ok' | null>(destInicial(material?.format ?? preset?.format ?? 'carrossel'));
  const [destTocado, setDestTocado] = useState(false);
  const setDest = (d: 'cliente' | 'equipe' | 'aprovado' | 'cliente_ok') => { setDestRaw(d); setDestTocado(true); };
  useEffect(() => {
    if (client.aprovacao_interna && !destTocado) setDestRaw(destInicial(type));
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  const [teamAsk, setTeamAsk] = useState('');
  /** depois de salvar com "equipe": escolher quem faz ali mesmo */
  const [fwd, setFwd] = useState<{ id: string; publish: string | null; doers: Doer[] } | null>(null);
  const toTeam = !isVersion && dest === 'equipe';
  const jaAprovado = !isVersion && dest === 'aprovado';
  /** o cliente já aprovou por WhatsApp ou e-mail: entra aprovado, direto para quem agenda */
  const clienteJaAprovou = !isVersion && dest === 'cliente_ok';

  function validFiles(list: FileList | null) {
    const ok: File[] = [];
    Array.from(list ?? []).forEach((f) => {
      if (!ACCEPT.test(f.type)) return toast(`“${f.name}” não é foto, vídeo ou PDF.`, 'err');
      if (f.size > MAX_UPLOAD_MB * 1024 * 1024) return toast(`“${f.name}” passa de ${MAX_UPLOAD_MB} MB.`, 'err');
      ok.push(f);
    });
    return ok;
  }
  function add(list: FileList | null) {
    const ok = validFiles(list);
    setItems((cur) => cur.concat(ok.map((file) => ({ kind: 'file' as const, file }))));
  }
  /** original da posição i (se ela era/é um arquivo que já estava no post) */
  const origOf = (it: Item) => (it.kind === 'keep' ? it.media : it.was);
  function replaceWith(i: number, next: { kind: 'file'; file: File } | { kind: 'link'; embed: Embed }) {
    setItems((cur) => cur.map((it, k) => (k === i ? { ...next, was: origOf(it) } : it)));
    setReplacing(null);
    setReplaceLink('');
  }
  function replaceFile(list: FileList | null) {
    const f = validFiles(list)[0];
    if (f && replacing !== null) replaceWith(replacing, { kind: 'file', file: f });
  }
  function replaceByLink() {
    if (replacing === null || !replaceLink.trim()) return;
    const embed = parseVideoLink(replaceLink);
    if (!embed) return toast('Não reconheci esse link. Cole o endereço do vídeo (YouTube, Vimeo, Drive, Instagram, TikTok, Loom…).', 'err');
    replaceWith(replacing, { kind: 'link', embed });
  }
  function undoReplace(i: number) {
    setItems((cur) => cur.map((it, k) => (k === i && it.kind !== 'keep' && it.was ? { kind: 'keep', media: it.was } : it)));
  }
  function addLink() {
    if (!link.trim()) return;
    const embed = parseVideoLink(link);
    if (!embed) return toast('Não reconheci esse link. Cole o endereço do vídeo (YouTube, Vimeo, Drive, Instagram, TikTok, Loom…).', 'err');
    setItems((cur) => cur.concat({ kind: 'link', embed }));
    setLink('');
  }
  function pickCover(list: FileList | null) {
    const f = list?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('A capa precisa ser uma imagem (JPG ou PNG).', 'err');
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) return toast(`A capa passa de ${MAX_UPLOAD_MB} MB.`, 'err');
    setCover(f);
  }
  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    setItems((cur) => { const n = cur.slice(); [n[i], n[j]] = [n[j], n[i]]; return n; });
  }

  /** Envia arquivos (itens + capa) e devolve as linhas de post_media. */
  async function uploadAll(postId: string, withItems: boolean, items: Item[]) {
    const sendCover = !!cover && COVER_FORMATS.includes(type);
    const files = (withItems ? items : []).flatMap((it) => (it.kind === 'file' ? [it.file] : []));
    if (sendCover) files.push(cover!);
    const total = files.reduce((a, f) => a + f.size, 0) || 1;
    let done = 0;
    const rows: MediaRow[] = [];
    const up = async (f: File, i: number) => {
      const path = safePath(`posts/${postId}`, f, i);
      const url = await uploadFile(path, f, (loaded) => setProgress((done + loaded) / total));
      done += f.size;
      setProgress(done / total);
      return { url, path };
    };
    try {
      if (withItems) {
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (it.kind === 'keep') continue;
          if (it.kind === 'link') {
            rows.push({ post_id: postId, file_url: it.embed.src, storage_path: null, file_type: `${EMBED_PREFIX}${it.embed.provider}`, file_name: it.embed.original.slice(0, 500), order_index: i });
          } else {
            const { url, path } = await up(it.file, i);
            rows.push({ post_id: postId, file_url: url, storage_path: path, file_type: it.file.type, file_name: it.file.name, order_index: i });
          }
        }
      }
      if (sendCover) {
        const { url, path } = await up(cover!, 999);
        rows.push({ post_id: postId, file_url: url, storage_path: path, file_type: `${COVER_PREFIX}${cover!.type}`, file_name: cover!.name, order_index: -1 });
      }
    } catch (e) {
      await removeFiles(rows.map((r) => r.storage_path)).catch(() => {});
      throw e;
    }
    return rows;
  }

  /** Resumo do que mudou na versão, para o cliente saber onde olhar. */
  function changeSummary(caption: string) {
    if (!material) return '';
    const name = (m: PostMedia) => slotName(material.format, oldItems, m);
    const swapped = items.flatMap((it) => (it.kind !== 'keep' && it.was ? [name(it.was)] : []));
    const present = new Set(items.flatMap((it) => { const o = origOf(it); return o ? [o.id] : []; }));
    const removed = oldItems.filter((m) => !present.has(m.id)).map(name);
    const added = items.filter((it) => it.kind !== 'keep' && !it.was).length;
    const parts: string[] = [];
    if (swapped.length) parts.push(`trocamos ${joinPt(swapped)}`);
    if (cover && COVER_FORMATS.includes(type)) parts.push(oldCover ? 'trocamos a capa' : 'incluímos a capa');
    else if (dropOldCover && oldCover) parts.push('tiramos a capa');
    if (removed.length) parts.push(`tiramos ${joinPt(removed)}`);
    if (added) parts.push(added === 1 ? 'incluímos 1 arquivo novo' : `incluímos ${added} arquivos novos`);
    const moved = items.some((it, i) => it.kind === 'keep' && oldItems.indexOf(it.media) !== i);
    if (moved && !removed.length && !added) parts.push('mudamos a ordem');
    if (caption !== material.caption) parts.push('ajustamos a legenda');
    if (!parts.length) return '';
    const txt = joinPt(parts);
    return `O que mudou: ${txt.charAt(0).toUpperCase()}${txt.slice(1)}.`;
  }

  async function submit() {
    const form = formRef.current!;
    const fd = new FormData(form);
    const title = String(fd.get('title') ?? '').trim();
    const caption = String(fd.get('caption') ?? '');
    if (!isVersion && !title) return toast('Dê um título para o material.', 'err');
    // link colado no campo sem clicar em "Adicionar" também entra no material
    let items = itemsState;
    if (link.trim()) {
      const embed = parseVideoLink(link);
      if (!embed) return toast('Não reconheci o link do vídeo. Confira o endereço ou apague o campo antes de enviar.', 'err');
      items = itemsState.concat({ kind: 'link', embed });
      setItems(items);
      setLink('');
    }
    if (!items.length && !caption.trim()) return toast('Envie pelo menos um arquivo, um link ou um texto.', 'err');
    // link de documento no meio do material vira um "slide" para o cliente: confirma antes
    if (items.some((it) => it.kind === 'link' && isLooseEmbed(it.embed))) {
      const ok = await confirm({
        title: 'Atenção: tem um link no material',
        text: 'Link de documento (Google Docs, planilha, pasta…) entra no carrossel e o cliente recebe como se fosse uma imagem. Se é a copy nova, cole o texto na legenda ou mande o link no recado. Quer continuar assim mesmo?',
        okLabel: 'Continuar com o link', danger: true,
      });
      if (!ok) return;
    }
    if (!isVersion && diaOcupado) return toast('Esse dia já tem post. Escolha uma das datas livres ou marque “Postar no mesmo dia mesmo assim”.', 'err');
    if (!isVersion && !dest) return toast('Escolha se o vídeo vai para o cliente aprovar ou se já foi aprovado pela Aguiar&Co.', 'err');
    if (toTeam && !teamAsk.trim()) return toast('Escreva o que a equipe precisa alterar.', 'err');

    const supabase = createClient();
    setProgress(0);
    try {
      if (!isVersion) {
        const scheduled = String(fd.get('scheduled_date') ?? '') || null;
        const pro = normalizeIg(String(fd.get('featured_professional') ?? '')).slice(0, 80);
        const { data: post, error } = await supabase
          .from('posts')
          .insert({
            client_id: client.id, title, format: type, caption, scheduled_date: scheduled, created_by: me.id, ...(pro ? { featured_professional: pro } : {}),
            ...(client.aviso_legal ? { aviso: fd.get('aviso') === 'on' } : {}),
            ...(toTeam ? { status: 'interno', internal_request: teamAsk.trim().slice(0, 3000), internal_request_by: me.name } : {}),
          })
          .select('id')
          .single();
        if (error) throw error;
        try {
          const rows = await uploadAll(post.id, true, items);
          if (rows.length) {
            const { error: e2 } = await supabase.from('post_media').insert(rows);
            if (e2) { await removeFiles(rows.map((r) => r.storage_path)); throw e2; }
          }
        } catch (e) {
          await supabase.from('posts').delete().eq('id', post.id);
          throw e;
        }
        if (preset) await Promise.resolve(preset.onCreated(post.id)).catch(() => {});
        if (toTeam) {
          await supabase.from('activity_logs').insert({
            client_id: client.id, post_id: post.id, type: 'alteracao_interna', actor: me.name,
            action_text: `${me.name} cadastrou ${title} e pediu alteração para a equipe antes de enviar ao cliente`,
          });
          const doers = await listDoers().catch(() => [] as Doer[]);
          setProgress(null);
          router.refresh();
          if (!doers.length) {
            toast('Salvo. O pedido está em Alterações › Para encaminhar (o cliente ainda não vê).');
            onClose(); onDone?.();
            return;
          }
          setFwd({ id: post.id, publish: scheduled, doers });
          return;
        }
        if (jaAprovado) {
          const { error: e3 } = await supabase.rpc('team_approve_internal', { p_post_id: post.id });
          if (e3) throw e3;
          toast('Salvo como aprovado pela Aguiar&Co: já está na fila de agendamento');
        } else if (clienteJaAprovou) {
          const { error: e3 } = await supabase.rpc('team_approve_client', { p_post_id: post.id });
          if (e3) throw e3;
          toast('Salvo como aprovado pelo cliente: já está na fila de agendamento');
        } else {
          await supabase.from('activity_logs').insert({
            client_id: client.id, post_id: post.id, type: 'enviado', actor: me.name, action_text: `${me.name} enviou ${title}`,
          });
          toast('Material enviado para aprovação');
        }
      } else if (stage) {
        // guarda os arquivos novos à parte: o conteúdo só muda no "Tudo certo" da revisão
        const rows = await uploadAll(material.id, true, items);
        let saved: { id: string; order_index: number; file_type: string }[] = [];
        if (rows.length) {
          const { data, error: e2 } = await supabase.from('alteracao_media')
            .insert(rows.map((r) => ({ ...r, alteracao_id: stage.alteracaoId }))).select('id, order_index, file_type');
          if (e2) { await removeFiles(rows.map((r) => r.storage_path)); throw e2; }
          saved = data ?? [];
        }
        const ref = (m: PostMedia): PlanRef => (m.id.startsWith(STAGED_PREFIX) ? { src: 'staged', id: m.id.slice(STAGED_PREFIX.length) } : { src: 'live', id: m.id });
        const byIndex = new Map(saved.filter((r) => !r.file_type.startsWith(COVER_PREFIX)).map((r) => [r.order_index, r.id]));
        const newCover = saved.find((r) => r.file_type.startsWith(COVER_PREFIX));
        const plan: Plan = {
          caption,
          items: items.flatMap((it, i): PlanRef[] => {
            if (it.kind === 'keep') return [ref(it.media)];
            const id = byIndex.get(i);
            return id ? [{ src: 'staged', id }] : [];
          }),
          cover: newCover ? { src: 'staged', id: newCover.id } : oldCover && !dropOldCover ? ref(oldCover) : null,
        };
        const note = String(fd.get('note') ?? '').trim();
        const ok = await stage.onFinish(plan, note, changeSummary(caption));
        if (!ok) {
          if (saved.length) await supabase.from('alteracao_media').delete().in('id', saved.map((r) => r.id));
          await removeFiles(rows.map((r) => r.storage_path)).catch(() => {});
          setProgress(null);
          return;
        }
      } else {
        const v = material.version + 1;
        const rows = await uploadAll(material.id, true, items);
        if (rows.length) {
          const { error: e2 } = await supabase.from('post_media').insert(rows);
          if (e2) { await removeFiles(rows.map((r) => r.storage_path)); throw e2; }
        }
        // os que ficaram: só atualiza a posição se mudou de lugar
        await Promise.all(items.map((it, i) => (it.kind === 'keep' && it.media.order_index !== i
          ? supabase.from('post_media').update({ order_index: i }).eq('id', it.media.id)
          : null)));
        // remove o que saiu: itens trocados/removidos e a capa antiga (se trocou/removeu)
        const newCover = rows.some((r) => r.file_type.startsWith(COVER_PREFIX));
        const keptIds = new Set(items.flatMap((it) => (it.kind === 'keep' ? [it.media.id] : [])));
        const gone = [
          ...oldItems.filter((m) => !keptIds.has(m.id)),
          ...(oldCover && (newCover || dropOldCover) ? [oldCover] : []),
        ];
        if (gone.length) {
          // os arquivos ficam guardados: o cliente ainda vê a versão anterior (histórico de versões)
          await supabase.from('post_media').delete().in('id', gone.map((m) => m.id));
        }
        const note = String(fd.get('note') ?? '').trim();
        const summary = changeSummary(caption);
        // "já validar": a versão muda, mas quem aprova e manda para a fila é o servidor (avisa quem agenda)
        const { error } = await supabase.from('posts').update(validate
          ? { version: v, caption }
          : { version: v, caption, status: 'pending', sent_at: new Date().toISOString(), first_viewed_at: null, decided_at: null, decided_by: null },
        ).eq('id', material.id);
        if (error) throw error;
        await supabase.from('comments').insert({
          post_id: material.id, author_name: me.name, author_role: 'agency', kind: 'version',
          content: [validate ? `Alteração feita (v${v}). ✓` : note || `Nova versão enviada (v${v}).`, summary].filter(Boolean).join('\n'), version: v,
        });
        if (validate) {
          await supabase.from('activity_logs').insert({
            client_id: client.id, post_id: material.id, type: 'nova_versao', actor: me.name, meta: `v${v}`,
            action_text: `${me.name} reeditou ${material.title} (v${v})`,
          });
          const ok = await direct!.onValidate(note);
          setProgress(null);
          router.refresh();
          if (ok) { onClose(); onDone?.(); }
          return;
        }
        await supabase.from('activity_logs').insert({
          client_id: client.id, post_id: material.id, type: 'nova_versao', actor: me.name, meta: `v${v}`,
          action_text: `${me.name} enviou nova versão de ${material.title} (v${v})`,
        });
        toast('Nova versão enviada');
      }
      router.refresh();
      onClose();
      onDone?.();
    } catch (e) {
      setProgress(null);
      toast(errMsg(e), 'err');
    }
  }

  const busy = progress !== null;

  function renderPreviews() {
    return (
      <>
        <div className={`previews${isVersion ? ' big' : ''}`}>
          {items.map((it, i) => (
            <div className={`pv${replacing === i ? ' sel' : ''}`} key={itemKey(it, i)}>
              {it.kind === 'keep' ? <MediaThumb m={it.media} /> : it.kind === 'file' ? <Preview file={it.file} /> : (
                <div className="emb" style={it.embed.thumb ? { backgroundImage: `linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)),url("${it.embed.thumb}")` } : undefined}>
                  <Icon name="video" /><span>{it.embed.label}</span>
                </div>
              )}
              <span className="n">{i + 1}</span>
              {isVersion && it.kind !== 'keep' && <span className="tag">{it.was ? 'trocado' : 'novo'}</span>}
              <button type="button" aria-label="Remover" title="Remover" onClick={() => { setReplacing(null); setItems((cur) => cur.filter((_, k) => k !== i)); }}><Icon name="x" /></button>
              {isVersion && (it.kind === 'keep' || it.was) && (
                it.kind === 'keep'
                  ? <button type="button" className="swap" onClick={() => setReplacing(replacing === i ? null : i)}>Trocar</button>
                  : <button type="button" className="swap" onClick={() => undoReplace(i)}>Desfazer</button>
              )}
              {items.length > 1 && (
                <div className="mv">
                  <button type="button" aria-label="Mover para trás" onClick={() => move(i, -1)}><Icon name="left" /></button>
                  <button type="button" aria-label="Mover para frente" onClick={() => move(i, 1)}><Icon name="right" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
        {replacing !== null && items[replacing] && (
          <div className="swap-bar">
            <b>Trocar {(() => { const o = origOf(items[replacing]); return o && material ? slotName(material.format, oldItems, o) : `o item ${replacing + 1}`; })()} por:</b>
            <div className="linkrow wrap" style={{ marginTop: 6 }}>
              <button type="button" className="btn sm" onClick={() => replaceRef.current?.click()}><Icon name="upload" />Escolher arquivo</button>
              <input className="input" value={replaceLink} onChange={(e) => setReplaceLink(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); replaceByLink(); } }}
                placeholder="ou cole o link do vídeo" />
              <button type="button" className="btn line sm" onClick={replaceByLink} disabled={!replaceLink.trim()}><Icon name="link" />Usar link</button>
              <button type="button" className="btn line sm" onClick={() => { setReplacing(null); setReplaceLink(''); }}>Cancelar</button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (fwd) {
    const close = () => { router.refresh(); onClose(); onDone?.(); };
    return (
      <Modal title={<>Quem faz a <b>alteração</b>?</>} onClose={close}
        foot={<button className="btn line" onClick={close}>Escolher depois</button>}>
        <p className="muted small" style={{ margin: '0 0 14px' }}>
          Material salvo. <b>{client.name} ainda não vê</b>: ele vai para o cliente quando a revisão der “Tudo certo”.
          Se preferir escolher depois, o pedido fica em Alterações › Para encaminhar.
        </p>
        <div className="alt-ask" style={{ marginBottom: 14 }}><b>O que alterar:</b> “{teamAsk.trim()}”</div>
        <ForwardPicker postId={fwd.id} publish={fwd.publish} doers={fwd.doers} today={todayYMD()} onDone={close} />
      </Modal>
    );
  }

  return (
    <Modal
      title={stage ? <>Fazer a <b>alteração</b></> : isVersion ? <>Nova <b>versão</b></> : <>Enviar para <b>{client.name}</b></>}
      onClose={() => { if (!busy) onClose(); }}
      foot={
        <>
          <button className="btn line" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn" onClick={submit} disabled={busy}>
            <Icon name={stage || validate ? 'check' : toTeam ? 'edit' : 'send'} />{stage ? stage.submitLabel : validate ? 'Validar e mandar para agendar' : direct ? 'Reenviar para o cliente aprovar' : isVersion ? 'Enviar nova versão' : toTeam ? 'Salvar e pedir alteração' : jaAprovado ? 'Salvar aprovado e mandar agendar' : 'Enviar para aprovação'}
          </button>
        </>
      }
    >
      <form ref={formRef} onSubmit={(e) => e.preventDefault()}>
        {isVersion ? (
          <>
            {stage ? (
              <p className="muted small" style={{ margin: '0 0 14px' }}>
                <b>O cliente ainda não vê</b> o que você fizer aqui. Quando terminar, a alteração vai {stage.goesTo}.
                Troque só o que foi pedido: o resto continua como está.
              </p>
            ) : direct ? (
              <p className="muted small" style={{ margin: '0 0 14px' }}>
                Suba aqui o material que você já reeditou. Troque só o que o cliente pediu: o resto continua como está.
                No fim, escolha se ele volta para o cliente aprovar ou se você já valida.
              </p>
            ) : (
              <p className="muted small" style={{ margin: '0 0 14px' }}>
                “{material.title}” volta para <b>aguardando aprovação</b> e o cliente vê a versão nova.
                Troque só o que o cliente pediu: o resto continua como está.
              </p>
            )}
            {stage?.ask && (
              <div className="ask-box">
                <span className="eyebrow">O que {stage.ask.by.trim().split(/\s+/)[0] || 'a equipe'} pediu (antes de enviar ao cliente)</span>
                <p>{stage.ask.text}</p>
              </div>
            )}
            {lastAsk && !stage?.ask && (
              <div className="ask-box">
                <span className="eyebrow">O que o cliente pediu</span>
                <p>{lastAsk.content}</p>
              </div>
            )}
            {stage?.obs && (
              <div className="alt-obs" style={{ marginBottom: 14 }}>
                <b>Observação{stage.obsBy ? ` da ${stage.obsBy.trim().split(/\s+/)[0]}` : ''}:</b> {stage.obs}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="field">
              <label>Título</label>
              <input className="input" name="title" required placeholder="Ex.: Carrossel — 5 sinais de que…" defaultValue={preset?.title} />
            </div>
            <div className="field">
              <label>Formato</label>
              <div className="chips">
                {(Object.keys(TYPES) as PostFormat[]).map((k) => (
                  <button type="button" key={k} className={`chip-opt ${k === type ? 'on' : ''}`} onClick={() => setType(k)}>
                    {TYPES[k].label}
                  </button>
                ))}
              </div>
            </div>
            {preset?.artUrl && (
              <div className="alt-ask" style={{ marginBottom: 14 }}>
                <b>Arte:</b> <a href={preset.artUrl} target="_blank" rel="noopener noreferrer">abrir o link da arte</a>
                {parseVideoLink(preset.artUrl)?.provider === 'drive' ? ' (já está nos arquivos abaixo).' : '. Baixe os arquivos e envie aqui.'}
              </div>
            )}
          </>
        )}

        <div className="field">
          {isVersion && oldItems.length > 0 ? (
            <label>Arquivos <span className="muted" style={{ fontWeight: 400 }}>— clique em <b>Trocar</b> só no que vai mudar; para incluir mais, use o campo abaixo</span></label>
          ) : (
            <label>Arquivos <span className="muted" style={{ fontWeight: 400 }}>— fotos, vídeos ou PDF (pode misturar foto e vídeo no carrossel); a ordem é a do carrossel</span></label>
          )}
          {isVersion && items.length > 0 && renderPreviews()}
          <div
            className={`drop${over ? ' over' : ''}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
          >
            <Icon name="upload" />
            <div style={{ marginTop: 6 }}><b style={{ fontWeight: 500 }}>Clique para escolher</b> ou arraste aqui</div>
            <div className="small muted">até {MAX_UPLOAD_MB} MB por arquivo</div>
          </div>
          <input ref={fileRef} type="file" multiple accept="image/*,video/*,application/pdf" hidden
            onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          <div className="linkrow">
            <input className="input" value={link} onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } }}
              placeholder="Ou cole o link de um vídeo (YouTube, Vimeo, Drive, Instagram, TikTok, Loom…)" />
            <button type="button" className="btn line" onClick={addLink} disabled={!link.trim()}><Icon name="link" />Adicionar</button>
          </div>
          {items.some((it) => it.kind === 'link' && isLooseEmbed(it.embed)) && (
            <div className="alerta-link" role="alert">
              <b>⚠ ATENÇÃO:</b> você colocou um <b>link de documento</b> como se fosse imagem ou vídeo. Ele vai para o cliente como um item do carrossel.
              {' '}Se é a <b>copy nova</b>, cole o texto na <b>legenda</b> ou mande o link no <b>recado</b>. Para tirar, clique em remover no item.
            </div>
          )}
          {!isVersion && items.length > 0 && renderPreviews()}
          <input ref={replaceRef} type="file" accept="image/*,video/*,application/pdf" hidden
            onChange={(e) => { replaceFile(e.target.files); e.target.value = ''; }} />
        </div>

        {COVER_FORMATS.includes(type) && (
          <div className="field">
            {type === 'destaque'
              ? <label>Capa do destaque <span className="muted" style={{ fontWeight: 400 }}>— o ícone redondo que aparece no perfil</span></label>
              : <label>Capa personalizada <span className="muted" style={{ fontWeight: 400 }}>(opcional — a imagem que aparece no feed)</span></label>}
            <div className={`cover-pick${type === 'destaque' ? ' round' : ''}`}>
              <div className="cv">
                {cover ? <Preview file={cover} />
                  : oldCover && !dropOldCover
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={oldCover.file_url} alt="Capa atual" />
                    : <Icon name="image" />}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn line sm" onClick={() => coverRef.current?.click()}>
                  <Icon name="upload" />{cover || (oldCover && !dropOldCover) ? 'Trocar capa' : 'Escolher capa'}
                </button>
                {(cover || (oldCover && !dropOldCover)) && (
                  <button type="button" className="btn line sm" onClick={() => { if (cover) setCover(null); else setDropOldCover(true); }}>
                    <Icon name="x" />Remover
                  </button>
                )}
              </div>
            </div>
            <input ref={coverRef} type="file" accept="image/*" hidden
              onChange={(e) => { pickCover(e.target.files); e.target.value = ''; }} />
          </div>
        )}

        <div className="field">
          <label>Legenda / texto para aprovação</label>
          <textarea className="textarea" name="caption" placeholder="Cole aqui a legenda, o roteiro ou o texto." defaultValue={material?.caption ?? preset?.caption ?? ''} />
        </div>

        {!isVersion && client.aviso_legal && (
          <label className="sc-conf" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" name="aviso" defaultChecked={type !== 'destaque'} />
            <span>Procedimento ou antes e depois: incluir o aviso obrigatório na legenda <span className="muted">(desmarque se for só comercial)</span></span>
          </label>
        )}

        {isVersion ? (
          <div className="field">
            {stage ? (
              <>
                <label>O que você fez <span className="muted" style={{ fontWeight: 400 }}>(aparece para quem vem depois e na revisão)</span></label>
                <input className="input" name="note" placeholder="Ex.: Troquei a foto 3 pela fachada nova." />
              </>
            ) : (
              <>
                {direct && (
                  <div style={{ marginBottom: 12 }}>
                    <label>E agora?</label>
                    <div className="alt-people" role="radiogroup">
                      <button type="button" role="radio" className={`person${after === 'cliente' ? ' on' : ''}`} aria-checked={after === 'cliente'} onClick={() => setAfter('cliente')}>
                        <b>Reenviar para o cliente{after === 'cliente' ? ' ✓' : ''}</b><span>volta para aguardando aprovação</span>
                      </button>
                      <button type="button" role="radio" className={`person${after === 'agendar' ? ' on' : ''}`} aria-checked={after === 'agendar'} onClick={() => setAfter('agendar')}>
                        <b>Já validar e mandar agendar{after === 'agendar' ? ' ✓' : ''}</b><span>vai direto para a fila da Duda</span>
                      </button>
                    </div>
                  </div>
                )}
                {validate ? (
                  <>
                    <label>Observação para quem agenda <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
                    <input className="input" name="note" key="note-agendar" placeholder="Ex.: Já está com a música nova que a cliente pediu." />
                    <span className="hint">O conteúdo fica aprovado por você e quem agenda recebe o e-mail com o pedido do cliente e esta observação.</span>
                  </>
                ) : (
                  <>
                    <label>Recado para o cliente <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
                    <input className="input" name="note" key="note-cliente" placeholder="Ex.: Ajustamos a cor do título como você pediu." />
                  </>
                )}
              </>
            )}
          </div>
        ) : (
          <>
            <DataPublicacao clientId={client.id} format={type} inicial={preset?.scheduled} onConflito={setDiaOcupado} />
            {client.segment === 'beleza' && (
              <div className="field">
                <label htmlFor="uf-pro">Profissional que aparece <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
                <input className="input" id="uf-pro" name="featured_professional" placeholder="@ da profissional" autoComplete="off" />
                <span className="hint">Se ficar em branco, quem agenda recebe o aviso para conferir quem aparece.</span>
              </div>
            )}
            <div className="field">
              <label>Antes de ir para o cliente</label>
              <div className="alt-people" role="radiogroup">
                <button type="button" role="radio" className={`person${dest === 'cliente' ? ' on' : ''}`} aria-checked={dest === 'cliente'} onClick={() => setDest('cliente')}>
                  <b>Enviar para o cliente aprovar{dest === 'cliente' ? ' ✓' : ''}</b><span>o cliente já vê no link</span>
                </button>
                {client.aprovacao_interna && (
                  <button type="button" role="radio" className={`person${dest === 'aprovado' ? ' on' : ''}`} aria-checked={dest === 'aprovado'} onClick={() => setDest('aprovado')}>
                    <b>Já aprovado pela Aguiar&Co{dest === 'aprovado' ? ' ✓' : ''}</b><span>vai direto para agendar; o cliente só vê no link</span>
                  </button>
                )}
                {!client.aprovacao_interna && (
                  <button type="button" role="radio" className={`person${dest === 'cliente_ok' ? ' on' : ''}`} aria-checked={dest === 'cliente_ok'} onClick={() => setDest('cliente_ok')}>
                    <b>Cliente já aprovou{dest === 'cliente_ok' ? ' ✓' : ''}</b><span>aprovou por WhatsApp ou e-mail: vai direto para agendar</span>
                  </button>
                )}
                <button type="button" role="radio" className={`person${dest === 'equipe' ? ' on' : ''}`} aria-checked={dest === 'equipe'} onClick={() => setDest('equipe')}>
                  <b>Pedir alteração para a equipe{dest === 'equipe' ? ' ✓' : ''}</b><span>o cliente só vê depois da sua revisão</span>
                </button>
              </div>
              {!dest && <span className="hint" style={{ color: 'var(--late)' }}>Vídeo: escolha se vai para o cliente aprovar ou se já foi aprovado pela Aguiar&amp;Co.</span>}
              {dest === 'equipe' && (
                <div style={{ marginTop: 10 }}>
                  <label htmlFor="uf-team">O que precisa alterar?</label>
                  <textarea className="textarea" id="uf-team" rows={3} value={teamAsk} onChange={(e) => setTeamAsk(e.target.value)}
                    placeholder="Ex.: As fotos 2 e 4 já usamos muito. Trocar por fotos novas da pasta de novembro." />
                  <span className="hint">Depois de salvar, você escolhe quem faz (uma pessoa ou duas, uma depois da outra) e o prazo.</span>
                </div>
              )}
            </div>
          </>
        )}

        <div className="progress" hidden={!busy}><i style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} /></div>
      </form>
    </Modal>
  );
}
