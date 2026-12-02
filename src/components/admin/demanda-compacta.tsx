'use client';

import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { ClientePill } from '@/components/admin/filtros-demanda';
import { cardCor, type CoresClientes } from '@/lib/cliente-cor';
import { DriveBtn } from '@/components/admin/cliente-drive';

/**
 * Demanda resumida (cor do cliente, tipo, título curto, prazo e "Abrir demanda").
 * Ao abrir, mostra a demanda inteira (briefing, links, botões) e dá para recolher de novo.
 */
export function DemandaCompacta({ cliente, tipo, titulo, status, cores, aberta = false, children }: {
  cliente: string; tipo: string; titulo: string; status?: ReactNode; cores?: CoresClientes;
  /** já abre aberta (ex.: devolvida para ajuste) */
  aberta?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(aberta);
  if (open) {
    return (
      <div className="dem-wrap" style={cardCor(cliente, cores)}>
        <div className="dem-wrap-top">
          <ClientePill nome={cliente} cores={cores} />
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
    <section className="card dem-mini cli-cor" style={cardCor(cliente, cores)}>
      <div className="dem-mini-info">
        <div className="dem-mini-top"><ClientePill nome={cliente} cores={cores} /><span className="subi-tag">{tipo}</span></div>
        <div className="dem-mini-t">{titulo}</div>
      </div>
      <div className="dem-mini-act">
        {status}
        <button type="button" className="btn sm" onClick={() => setOpen(true)}><Icon name="eye" />Abrir demanda</button>
      </div>
    </section>
  );
}
