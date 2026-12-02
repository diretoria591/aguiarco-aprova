'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { normNome } from '@/lib/cliente-cor';

/** Pasta de fotos e vídeos de cada cliente no Drive (nome normalizado → link). */
export type DrivesClientes = Record<string, string>;

const Ctx = createContext<DrivesClientes>({});

export function DriveProvider({ value, children }: { value?: DrivesClientes; children: ReactNode }) {
  return <Ctx.Provider value={value ?? {}}>{children}</Ctx.Provider>;
}

/** Botão para abrir a pasta de fotos e vídeos do cliente (some quando o cliente não tem pasta). */
export function DriveBtn({ cliente }: { cliente: string }) {
  const url = useContext(Ctx)[normNome(cliente)];
  if (!url) return null;
  return (
    <a className="btn sm line" href={url} target="_blank" rel="noopener noreferrer" title={`Pasta de fotos e vídeos de ${cliente} no Drive`}>
      <Icon name="ext" />Fotos e vídeos
    </a>
  );
}
