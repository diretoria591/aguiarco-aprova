'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { ClientePill } from '@/components/admin/filtros-demanda';
import { cardCor, ehEuropa, type CoresClientes } from '@/lib/cliente-cor';
import { DriveBtn } from '@/components/admin/cliente-drive';
import { useNaoLidas } from '@/components/admin/conversa';

/**
 * Demanda resumida (cor do cliente, tipo, título curto, prazo e "Abrir demanda").
 * Ao abrir, mostra a demanda inteira (briefing, links, botões) e dá para recolher de novo.
 */
export function DemandaCompacta({ cliente, tipo, titulo, status, cores, aberta = false, alvo, children }: {
  cliente: string; tipo: string; titulo: string; status?: ReactNode; cores?: CoresClientes;
  /** já abre aberta (ex.: devolvida para ajuste) */
  aberta?: boolean;
  /** chave(s) da demanda ("roteiro:id"): abre sozinha e rola até ela quando o link tem ?abrir=essa-chave (vindo do quadro) */
  alvo?: string | string[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(aberta);
  const ref = useRef<HTMLDivElement>(null);
  const chaves = (Array.isArray(alvo) ? alvo : alvo ? [alvo] : []).join('|');
  // mensagens novas no bate-papo desta demanda: balãozinho vermelho no card fechado
  const [novas] = useNaoLidas(chaves.split('|')[0] ?? '');
  useEffect(() => {
    if (!chaves) return;
    const pedida = new URLSearchParams(window.location.search).get('abrir');
    if (!pedida || !pedida.split(',').some((k) => chaves.split('|').includes(k))) return;
    setOpen(true);
    const t = setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    return () => clearTimeout(t);
  }, [chaves]);
  // Europa: dourado, selo de prioridade e sobe para o topo da lista (fuso horário)
  const eu = ehEuropa(cliente, cores);
  const selo = eu ? <span className="eu-selo" title="Cliente da Europa: entregar primeiro por causa do fuso">⭐ Europa · prioridade</span> : null;
  if (open) {
    return (
      <div ref={ref} className={`dem-wrap${eu ? ' europa' : ''}`} style={cardCor(cliente, cores)}>
        <div className="dem-wrap-top">
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}><ClientePill nome={cliente} cores={cores} />{selo}</span>
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <DriveBtn cliente={cliente} />
            <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}><Icon name="x" />Recolher</button>
          </span>
        </div>
        {children}
      </div>
    );
  }
  return (
    <section className={`card dem-mini cli-cor${eu ? ' europa' : ''}`} style={cardCor(cliente, cores)}>
      <div className="dem-mini-info">
        <div className="dem-mini-top"><ClientePill nome={cliente} cores={cores} />{selo}<span className="subi-tag">{tipo}</span></div>
        <div className="dem-mini-t">{titulo}</div>
      </div>
      <div className="dem-mini-act">
        {novas > 0 && <button type="button" className="conv-pill" onClick={() => setOpen(true)} title="Mensagens novas no bate-papo"><Icon name="chat" />{novas}</button>}
        {status}
        <button type="button" className="btn sm" onClick={() => setOpen(true)}><Icon name="eye" />Abrir demanda</button>
      </div>
    </section>
  );
}
