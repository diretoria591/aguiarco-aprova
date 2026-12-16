'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { fmtDate, firstName } from '@/lib/format';
import { editoraNaoLidas, listEditoraMensagens, sendEditoraMensagem, type EdMsg } from '@/app/dashboard/demandas/edicoes-chat-actions';

/* não lidas da editora: uma busca por página, dividida entre os botões */
let cache: Promise<Record<string, number>> | null = null;
let cacheAt = 0;

/** Bate-papo do pedido de edição, do lado da equipe (Kim/João): conversa com a editora. */
export function EdicaoChat({ pedidoId, editora }: { pedidoId: string; editora: string }) {
  const router = useRouter();
  const { toast } = useUI();
  const nome = firstName(editora);
  const [novas, setNovas] = useState(0);
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<EdMsg[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    if (!cache || Date.now() - cacheAt > 15000) { cache = editoraNaoLidas().catch(() => ({})); cacheAt = Date.now(); }
    cache.then((m) => { if (vivo) setNovas(m[pedidoId] ?? 0); });
    return () => { vivo = false; };
  }, [pedidoId]);
  async function load() {
    const r = await listEditoraMensagens(pedidoId);
    if (!r.ok) return toast(r.error, 'err');
    setRows(r.rows); setNovas(0); cache = null;
  }
  // veio do aviso ou do e-mail (?conversa=edicao:<id>): abre e rola até a conversa
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('conversa') !== `edicao:${pedidoId}`) return;
    setOpen(true); void load();
    const t = setTimeout(() => boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoId]);
  useEffect(() => { if (open) endRef.current?.scrollIntoView({ block: 'nearest' }); }, [rows, open]);
  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    const r = await sendEditoraMensagem(pedidoId, text);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    setText(''); toast(`Enviado. A ${nome} vê na página de edições dela.`);
    await load(); router.refresh();
  }
  return (
    <div className="conv" ref={boxRef} style={{ marginTop: 8 }}>
      <button type="button" className={`btn sm line conv-btn${novas ? ' tem' : ''}`} aria-expanded={open}
        onClick={() => { const n = !open; setOpen(n); if (n) void load(); }}>
        <Icon name="chat" />Bate-papo com a {nome}{novas > 0 && <span className="conv-n" aria-hidden>{novas}</span>}
      </button>
      {open && (
        <div className="conv-box">
          {rows === null && <p className="small muted" style={{ margin: 0 }}>Carregando…</p>}
          {rows?.length === 0 && <p className="small muted" style={{ margin: 0 }}>Nenhuma mensagem ainda. Mande uma observação para a {nome} sobre este vídeo.</p>}
          {rows?.map((m) => (
            <div key={m.id} className={`conv-msg${m.de === 'editora' ? ' ed-dela' : ''}`}>
              <div className="conv-who"><b>{m.autor_nome || (m.de === 'editora' ? nome : 'Equipe')}</b> · {fmtDate(m.created_at)}</div>
              <div className="conv-body">{m.body}</div>
            </div>
          ))}
          <div ref={endRef} />
          <div className="conv-new">
            <textarea className="textarea" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Escreva para a ${nome}…`}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send(); }} />
            <button type="button" className="btn sm" disabled={busy || !text.trim()} onClick={send}><Icon name="send" />{busy ? 'Enviando…' : 'Enviar'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
