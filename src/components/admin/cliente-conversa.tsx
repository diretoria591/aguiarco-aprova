'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { Modal, useUI } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import type { Comentario } from '@/lib/demandas';
import { listComentarios, sendComentario } from '@/app/dashboard/subi/actions';
import { demandasDoCliente, listClienteMensagens, sendClienteMensagem, type DemandaDoCliente } from '@/app/dashboard/clientes/conversa-actions';

type Passo = 'inicio' | 'demandas' | 'acao' | 'escrever' | 'geral';
/** Atalhos de "Falar sobre uma demanda": só preenchem o texto; nada vai antes de "Enviar". */
const ACOES: { key: string; label: string; icon: 'refresh' | 'pen' | 'chat'; texto: string }[] = [
  { key: 'atualizacao', label: 'Pedir atualização', icon: 'refresh', texto: 'Oi! Como está esta demanda? Tem previsão de entrega?' },
  { key: 'ajuste', label: 'Solicitar ajuste', icon: 'pen', texto: 'Oi! Preciso de um ajuste nesta demanda: ' },
  { key: 'mensagem', label: 'Deixar mensagem', icon: 'chat', texto: '' },
];

/** Botão "Iniciar conversa" do cartão do cliente. `novas`: mensagens gerais do cliente sem ler. */
export function IniciarConversa({ clientId, clientName, novas = 0, className = 'btn sm line' }: { clientId: string; clientName: string; novas?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  /** veio do e-mail ou do aviso de mensagens (?conversa=<cliente>): abre direto no bate-papo geral */
  const [direto, setDireto] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('conversa') === clientId) { setDireto(true); setOpen(true); }
  }, [clientId]);
  return (
    <>
      <button type="button" className={`${className} conv-btn${novas ? ' tem' : ''}`}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDireto(false); setOpen(true); }}
        aria-label={novas ? `Iniciar conversa (${novas} mensage${novas > 1 ? 'ns' : 'm'} nova${novas > 1 ? 's' : ''})` : 'Iniciar conversa'}>
        <Icon name="chat" />Iniciar conversa{novas > 0 && <span className="conv-n" aria-hidden>{novas}</span>}
      </button>
      {/* fora do cartão: o cartão tem transform/overflow e prenderia a janela dentro dele */}
      {open && createPortal(<ClienteConversa clientId={clientId} clientName={clientName} geral={direto} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function ClienteConversa({ clientId, clientName, geral = false, onClose }: { clientId: string; clientName: string; geral?: boolean; onClose: () => void }) {
  const router = useRouter();
  const { toast } = useUI();
  const [passo, setPasso] = useState<Passo>('inicio');
  const [demandas, setDemandas] = useState<DemandaDoCliente[] | null>(null);
  const [dem, setDem] = useState<DemandaDoCliente | null>(null);
  const [rows, setRows] = useState<Comentario[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [rows]);
  // aberto pelo aviso: já mostra o bate-papo geral (e marca como lido)
  useEffect(() => { if (geral) abrirGeral(); }, [geral]); // eslint-disable-line react-hooks/exhaustive-deps

  async function abrirDemandas() {
    setPasso('demandas');
    if (demandas) return;
    const r = await demandasDoCliente(clientId);
    if (!r.ok) { toast(r.error, 'err'); return setDemandas([]); }
    setDemandas(r.rows);
  }
  async function carregar(alvo: 'geral' | DemandaDoCliente) {
    setRows(null);
    const r = alvo === 'geral' ? await listClienteMensagens(clientId) : await listComentarios(alvo.kind, alvo.id);
    if (!r.ok) { toast(r.error, 'err'); return setRows([]); }
    setRows(r.rows);
  }
  function abrirGeral() { setText(''); setPasso('geral'); void carregar('geral'); }
  function escolher(d: DemandaDoCliente) { setDem(d); setPasso('acao'); }
  function acao(texto: string) { setText(texto); setPasso('escrever'); if (dem) void carregar(dem); }
  async function enviar() {
    if (!text.trim()) return;
    setBusy(true);
    const r = passo === 'geral' ? await sendClienteMensagem(clientId, text) : dem ? await sendComentario(dem.kind, dem.id, text) : { ok: false as const, error: 'Escolha a demanda.' };
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    if (r.warning) toast(r.warning, 'err');
    else toast(passo === 'geral' ? 'Mensagem enviada no bate-papo do cliente.' : 'Mensagem enviada na demanda.');
    setText('');
    await carregar(passo === 'geral' ? 'geral' : dem!);
    router.refresh();
  }
  const voltar = (p: Passo) => <button type="button" className="btn sm ghost" onClick={() => setPasso(p)}><Icon name="left" />Voltar</button>;

  const conversa = (vazio: string) => (
    <div className="conv-box" style={{ marginTop: 0 }}>
      {rows === null && <p className="small muted" style={{ margin: 0 }}>Carregando…</p>}
      {rows?.length === 0 && <p className="small muted" style={{ margin: 0 }}>{vazio}</p>}
      {rows?.map((c) => (
        <div key={c.id} className="conv-msg">
          <div className="conv-who"><b>{c.author_name || 'Equipe'}</b> · {fmtDate(c.created_at)}</div>
          <div className="conv-body">{c.body}</div>
        </div>
      ))}
      <div ref={endRef} />
      <div className="conv-new">
        <textarea className="textarea" rows={3} value={text} autoFocus onChange={(e) => setText(e.target.value)} placeholder="Escreva sua mensagem…"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void enviar(); }} />
        <button type="button" className="btn sm" disabled={busy || !text.trim()} onClick={enviar}><Icon name="send" />{busy ? 'Enviando…' : 'Enviar'}</button>
      </div>
    </div>
  );

  return (
    <Modal wide title={<>Conversa · <b>{clientName}</b></>} onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        {passo === 'inicio' && (
          <>
            <p className="small muted" style={{ margin: 0 }}>Sobre o que você quer falar?</p>
            <button type="button" className="conv-opcao" onClick={abrirDemandas}>
              <Icon name="layers" /><span><b>Falar sobre uma demanda</b><span className="small muted">Pedir atualização, solicitar ajuste ou deixar um recado numa demanda deste cliente.</span></span>
            </button>
            <button type="button" className="conv-opcao" onClick={abrirGeral}>
              <Icon name="chat" /><span><b>Deixar uma mensagem geral</b><span className="small muted">Um recado sobre o cliente, sem precisar de uma demanda.</span></span>
            </button>
          </>
        )}

        {passo === 'demandas' && (
          <>
            <p className="small muted" style={{ margin: 0 }}>Demandas abertas de {clientName} que você pode acessar:</p>
            {demandas === null && <p className="small muted" style={{ margin: 0 }}>Carregando…</p>}
            {demandas?.length === 0 && <p className="small" style={{ margin: 0 }}>Nenhuma demanda aberta deste cliente com você. Use “Deixar uma mensagem geral”.</p>}
            {demandas?.map((d) => (
              <button key={`${d.kind}:${d.id}`} type="button" className="conv-opcao" onClick={() => escolher(d)}>
                <span><b>{d.title}</b><span className="small muted">{d.tipo} · {d.status}{d.late ? ' · atrasada' : ''}</span></span>
              </button>
            ))}
            <div>{voltar('inicio')}</div>
          </>
        )}

        {passo === 'acao' && dem && (
          <>
            <p className="small" style={{ margin: 0 }}><b>{dem.title}</b> <span className="muted">· {dem.tipo}</span></p>
            <p className="small muted" style={{ margin: 0 }}>O que você quer fazer? (Nada é enviado até você clicar em “Enviar”.)</p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {ACOES.map((a) => <button key={a.key} type="button" className="btn sm line" onClick={() => acao(a.texto)}><Icon name={a.icon} />{a.label}</button>)}
            </div>
            <div>{voltar('demandas')}</div>
          </>
        )}

        {passo === 'escrever' && dem && (
          <>
            <p className="small" style={{ margin: 0 }}><b>{dem.title}</b> <span className="muted">· fica no histórico desta demanda</span></p>
            {conversa('Nenhuma mensagem nesta demanda ainda.')}
            <div>{voltar('acao')}</div>
          </>
        )}

        {passo === 'geral' && (
          <>
            <p className="small muted" style={{ margin: 0 }}>Bate-papo de {clientName} (só a equipe vê). A responsável pelo cliente e a direção recebem um aviso.</p>
            {conversa('Nenhuma mensagem geral ainda. Escreva um recado sobre o cliente.')}
            <div>{voltar('inicio')}</div>
          </>
        )}
      </div>
    </Modal>
  );
}
