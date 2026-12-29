'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import type { Client } from '@/lib/types';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { useMe } from '@/components/admin/me';
import { enviarContrato, marcarContratoAssinado } from '@/app/dashboard/clientes/[id]/contrato-actions';

/** Contrato para assinar (Autentique): enviar pelo WhatsApp, lembrete em 2 dias até marcar como assinado. */
export function ContratoCard({ client }: { client: Client }) {
  const me = useMe();
  const { toast } = useUI();
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [aberto, setAberto] = useState(false);
  const [busy, setBusy] = useState(false);
  if (me.role !== 'admin') return null;
  const enviado = client.contract_sent_at, assinado = client.contract_signed_at;

  async function run(f: () => Promise<{ ok: true; msg: string } | { ok: false; error: string }>) {
    setBusy(true);
    const r = await f();
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(r.msg);
    setAberto(false); setUrl('');
    router.refresh();
  }

  if (assinado) {
    return (
      <div className="card onb" style={{ gridTemplateColumns: '1fr auto', alignItems: 'center' }}>
        <span className="small"><Icon name="check" /> <b>Contrato assinado</b> em {fmtDate(assinado)}</span>
        {client.contract_sign_url && <a className="btn line sm" href={client.contract_sign_url} target="_blank" rel="noopener noreferrer"><Icon name="ext" />Abrir</a>}
      </div>
    );
  }
  return (
    <div className="card onb" style={{ gridTemplateColumns: '1fr', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <span className="small">
          <Icon name="doc" /> <b>Contrato</b>{' '}
          {enviado ? <>enviado em {fmtDate(enviado)} · <span style={{ color: '#B5541C' }}>aguardando assinatura</span> (lembrete no WhatsApp a cada 2 dias, até 2 vezes)</> : <span className="muted">ainda não enviado</span>}
        </span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {enviado && <button className="btn ok sm" disabled={busy} onClick={() => run(() => marcarContratoAssinado(client.id))}><Icon name="check" />Assinado</button>}
          <button className="btn line sm" disabled={busy} onClick={() => setAberto(!aberto)}><Icon name="whats" />{enviado ? 'Reenviar' : 'Enviar contrato'}</button>
        </div>
      </div>
      {aberto && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="Link de assinatura da Autentique" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn sm" disabled={busy || !url.trim()} onClick={() => run(() => enviarContrato(client.id, url))}>Enviar no WhatsApp</button>
        </div>
      )}
    </div>
  );
}
