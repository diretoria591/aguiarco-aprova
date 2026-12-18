'use client';

import { useState } from 'react';
import { Icon } from '@/components/icon';
import { copyText, useUI } from '@/components/ui';
import { corCliente, type CoresClientes } from '@/lib/cliente-cor';
import { addDays } from '@/lib/alteracoes';
import { dm } from '@/lib/semana-cliente';
import { gerarSemana } from './actions';

export function SemanaView({ clientes, hoje, cores }: { clientes: { id: string; name: string }[]; hoje: string; cores: CoresClientes }) {
  const { toast } = useUI();
  const [ref, setRef] = useState(hoje);
  const [cli, setCli] = useState('');
  const [texto, setTexto] = useState('');
  const [semana, setSemana] = useState<[string, string] | null>(null);
  const [busy, setBusy] = useState(false);
  const [feitos, setFeitos] = useState<string[]>([]);

  async function gerar(id: string, r = ref) {
    setCli(id); setBusy(true);
    const x = await gerarSemana(id, r);
    setBusy(false);
    if (!x.ok) return toast(x.error, 'err');
    setTexto(x.texto); setSemana(x.semana);
  }
  async function copiar() {
    const ok = await copyText(texto);
    toast(ok ? 'Copiado. Cole no WhatsApp do cliente.' : 'Não deu para copiar.', ok ? undefined : 'err');
    if (ok && cli && !feitos.includes(cli)) setFeitos([...feitos, cli]);
  }
  const nome = clientes.find((c) => c.id === cli)?.name ?? '';

  return (
    <div style={{ display: 'grid', gap: 16, maxWidth: 860 }}>
      <div className="hello">
        <div><p className="eyebrow">Sexta-feira</p><h1><b>Relatório da semana</b> para os clientes</h1></div>
      </div>
      <p className="muted small" style={{ margin: '-6px 0 0' }}>
        Escolha o cliente e o Aprova monta o panorama da semana com o que está no sistema: aprovados e agendados, enviados para aprovação,
        ajustes em andamento, o que ficou pronto (inclusive o que você marcou como concluído em Reuniões) e o que está na produção da semana que vem.
        Revise o texto antes de copiar.
      </p>
      <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="small muted">Semana:</span>
        {[{ l: 'Esta semana', d: hoje }, { l: 'Semana passada', d: addDays(hoje, -7) }].map((o) => (
          <button key={o.l} type="button" className={`chip-opt${ref === o.d ? ' on' : ''}`} onClick={() => { setRef(o.d); if (cli) gerar(cli, o.d); }}>{o.l}</button>
        ))}
      </div>
      <nav className="cli-chips" aria-label="Cliente">
        {clientes.map((c) => {
          const cor = corCliente(c.name, cores);
          return (
            <button key={c.id} type="button" className={`cli-chip${cli === c.id ? ' on' : ''}`} style={{ background: cor.bg, color: cor.fg }} onClick={() => gerar(c.id)} disabled={busy}>
              <i style={{ background: cor.bar }} />{c.name}{feitos.includes(c.id) ? ' ✓' : ''}
            </button>
          );
        })}
      </nav>
      {busy && <p className="muted small">Montando o relatório…</p>}
      {cli && !busy && texto && (
        <section className="card" style={{ padding: 18, display: 'grid', gap: 10 }}>
          <b>{nome}{semana ? <span className="muted" style={{ fontWeight: 400 }}> · semana de {dm(semana[0])} a {dm(addDays(semana[0], 4))}</span> : null}</b>
          <textarea className="textarea" rows={18} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={copiar}><Icon name="whats" />Copiar para o WhatsApp</button>
            <button className="btn line" onClick={() => gerar(cli)}>Gerar de novo</button>
          </div>
        </section>
      )}
    </div>
  );
}
