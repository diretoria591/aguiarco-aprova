'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { dayLabel } from '@/lib/alteracoes';
import { brlBoleto, tituloBoleto, type Boleto } from '@/lib/boletos';
import { buscarBoletos, marcarPago } from './actions';

export function BoletosView({ boletos, hoje }: { boletos: Boleto[]; hoje: string }) {
  const router = useRouter();
  const { toast } = useUI();
  const [busy, setBusy] = useState<string | null>(null);
  const abertos = boletos.filter((b) => !b.pago_em);
  const pagos = boletos.filter((b) => b.pago_em).sort((a, b) => (b.pago_em ?? '').localeCompare(a.pago_em ?? '')).slice(0, 30);
  const total = abertos.reduce((s, b) => s + (b.valor ?? 0), 0);

  async function pago(b: Boleto, sim: boolean) {
    setBusy(b.id);
    const r = await marcarPago(b.id, sim);
    setBusy(null);
    if (!r.ok) return toast(r.error, 'err');
    toast(sim ? 'Marcado como pago ✓' : 'Voltou para “a pagar”');
    router.refresh();
  }
  async function buscar() {
    setBusy('buscar');
    const r = await buscarBoletos();
    setBusy(null);
    if (!r.ok) return toast(r.error, 'err');
    toast(r.novos ? `${r.novos === 1 ? '1 boleto novo' : `${r.novos} boletos novos`}` : 'Nada novo no e-mail.');
    router.refresh();
  }

  const item = (b: Boleto) => {
    const late = !b.pago_em && !!b.vencimento && b.vencimento < hoje;
    const today = !b.pago_em && b.vencimento === hoje;
    return (
      <div key={b.id} className={`card boleto${late ? ' late' : today ? ' hoje' : ''}${b.pago_em ? ' quiet' : ''}`}>
        <div className="boleto-info">
          <b>{tituloBoleto(b.assunto) || 'Boleto'}</b>
          <div className="small muted">
            {b.vencimento ? <span className={late || today ? 'atrasado' : ''}>{late ? `Venceu ${dayLabel(b.vencimento)}` : today ? 'Vence hoje' : `Vence ${dayLabel(b.vencimento, true)}`}</span> : 'Sem vencimento no e-mail'}
            {b.pago_em ? ` · pago em ${new Date(b.pago_em).toLocaleDateString('pt-BR')}` : ''}
          </div>
        </div>
        <div className="boleto-valor">{brlBoleto(b.valor)}</div>
        <div className="boleto-acoes">
          {b.anexos.map((a, i) => (
            <a key={a.id} className="btn sm line" href={`/api/boletos/anexo?id=${b.id}&n=${i}`} target="_blank" rel="noopener noreferrer" title={a.nome}><Icon name="doc" />{b.anexos.length > 1 ? a.nome : 'Abrir guia'}</a>
          ))}
          {b.pago_em
            ? <button type="button" className="btn sm ghost" disabled={busy === b.id} onClick={() => pago(b, false)}>Desfazer</button>
            : <button type="button" className="btn sm" disabled={busy === b.id} onClick={() => pago(b, true)}><Icon name="check" />Paguei</button>}
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 860 }}>
      <div className="hello" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div><p className="eyebrow">Só você vê</p><h1><b>Boletos</b> para pagar</h1></div>
        <button type="button" className="btn line" disabled={busy === 'buscar'} onClick={buscar}><Icon name="refresh" />{busy === 'buscar' ? 'Procurando…' : 'Procurar agora'}</button>
      </div>
      <p className="muted small" style={{ margin: '-6px 0 0' }}>Guias que a Samara manda no seu e-mail (Simples Nacional, INSS…). O Aprova procura sozinho no seu Gmail a cada 10 minutos. Clique em “Paguei” depois de pagar.</p>
      <h2 className="boleto-h">A pagar{abertos.length ? ` · ${abertos.length} · ${brlBoleto(total)}` : ''}</h2>
      {abertos.length ? <div className="boleto-lista">{abertos.map(item)}</div> : <div className="card empty"><p style={{ margin: 0 }}>Nenhum boleto em aberto. 🎉</p></div>}
      {pagos.length > 0 && (
        <>
          <h2 className="boleto-h">Pagos</h2>
          <div className="boleto-lista">{pagos.map(item)}</div>
        </>
      )}
    </div>
  );
}
