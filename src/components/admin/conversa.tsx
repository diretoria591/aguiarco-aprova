'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import type { Comentario, DemandaKind } from '@/lib/demandas';
import { listComentarios, naoLidas, sendComentario } from '@/app/dashboard/subi/actions';

/** links que costumam ser entrega (vão no botão de entregar, não no bate-papo) */
const LINK_ENTREGA = /(drive\.google\.com|docs\.google\.com|canva\.com|canva\.link|dropbox\.com|wetransfer\.com|we\.tl)/i;

/* Não lidas da pessoa: uma busca só por página, dividida entre todos os botões. */
let cache: Promise<Record<string, number>> | null = null;
let cacheAt = 0;
export function useNaoLidas(key: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!cache || Date.now() - cacheAt > 15000) { cache = naoLidas().catch(() => ({})); cacheAt = Date.now(); }
    cache.then((m) => { if (alive) setN(m[key] ?? 0); });
    return () => { alive = false; };
  }, [key]);
  return [n, setN] as const;
}

/**
 * Conversa da demanda (quem pediu ↔ quem faz). O botão mostra as mensagens novas;
 * ao abrir, aparece a conversa e o campo para responder.
 */
export function Conversa({ kind, id, label = 'Bate-papo' }: { kind: DemandaKind; id: string; label?: string }) {
  const router = useRouter();
  const { toast } = useUI();
  const [novas, setNovas] = useNaoLidas(`${kind}:${id}`);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Comentario[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  /** link de entrega (Drive, Docs, Canva…) colado no bate-papo: avisa antes de mandar */
  const [avisoLink, setAvisoLink] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  async function load() {
    const r = await listComentarios(kind, id);
    if (!r.ok) return toast(r.error, 'err');
    setRows(r.rows);
    setNovas(0);
    cache = null;
  }
  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) await load();
  }
  async function send(mesmoAssim = false) {
    if (!text.trim()) return;
    if (!mesmoAssim && LINK_ENTREGA.test(text)) return setAvisoLink(true);
    setAvisoLink(false);
    setBusy(true);
    const r = await sendComentario(kind, id, text);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    if (r.warning) toast(r.warning, 'err');
    setText('');
    await load();
    router.refresh();
  }
  useEffect(() => { if (open) endRef.current?.scrollIntoView({ block: 'nearest' }); }, [rows, open]);
  // veio do Bate-papo do sininho (?conversa=tarefa:id): abre a conversa e rola até ela
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('conversa') !== `${kind}:${id}`) return;
    setOpen(true);
    const rola = () => boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const t = setTimeout(rola, 250);
    // ao ler, o aviso vermelho do topo some e a página sobe: rola de novo depois disso
    let t2: ReturnType<typeof setTimeout> | undefined;
    void load().then(() => { t2 = setTimeout(rola, 700); });
    return () => { clearTimeout(t); if (t2) clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, id]);

  return (
    <div className="conv" ref={boxRef}>
      <button type="button" className={`btn sm line conv-btn${novas ? ' tem' : ''}`} onClick={toggle} aria-expanded={open}
        aria-label={novas ? `${label} (${novas} mensage${novas > 1 ? 'ns' : 'm'} nova${novas > 1 ? 's' : ''})` : label}>
        <Icon name="chat" />{label}{novas > 0 && <span className="conv-n" aria-hidden>{novas}</span>}
      </button>
      {open && (
        <div className="conv-box">
          {rows === null && <p className="small muted" style={{ margin: 0 }}>Carregando…</p>}
          {rows?.length === 0 && <p className="small muted" style={{ margin: 0 }}>Nenhuma mensagem ainda. Escreva uma dúvida ou um recado sobre esta tarefa (ex.: “Como está a entrega? Tudo certo para amanhã?”).</p>}
          {rows?.map((c) => (
            <div key={c.id} className="conv-msg">
              <div className="conv-who"><b>{c.author_name || 'Equipe'}</b> · {fmtDate(c.created_at)}</div>
              <div className="conv-body">{c.body}</div>
            </div>
          ))}
          <div ref={endRef} />
          <div className="conv-new">
            <textarea className="textarea" rows={2} value={text} onChange={(e) => { setText(e.target.value); setAvisoLink(false); }} placeholder="Escreva sua mensagem…"
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }} />
            <button type="button" className="btn sm" disabled={busy || !text.trim()} onClick={() => send()}><Icon name="send" />{busy ? 'Enviando…' : 'Enviar'}</button>
          </div>
          {avisoLink ? (
            <div className="conv-aviso err" role="alert">
              <span><b>Isso parece uma entrega.</b> O link do material vai no botão de entregar/concluir da demanda, não no bate-papo, senão a Kim e o João não recebem para conferir.</span>
              <button type="button" className="btn sm line" disabled={busy} onClick={() => send(true)}>É só um recado, enviar mesmo assim</button>
            </div>
          ) : (
            <p className="conv-aviso small muted">O bate-papo é para dúvidas e recados. Para entregar, use o botão de entregar/concluir da demanda.</p>
          )}
        </div>
      )}
    </div>
  );
}
