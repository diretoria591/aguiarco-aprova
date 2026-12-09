'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { dayLabel } from '@/lib/alteracoes';
import { fmtAgo } from '@/lib/format';
import { radarApagar, radarCriar } from '../radar-actions';
import { Ditado } from '@/components/admin/ditado';

export type RadarRow = {
  id: string; profile_id: string; titulo: string; detalhe: string; mostrar_em: string; voltar_uteis: number; status: 'aberto' | 'resolvido';
  ciente_em: string | null; ciente_n: number; resolvido_em: string | null; feito_label: string; created_at: string;
};

export function RadarView({ rows, equipe, amanha, hoje }: { rows: RadarRow[]; equipe: { id: string; nome: string }[]; amanha: string; hoje: string }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [pessoa, setPessoa] = useState(equipe.find((e) => /jo[aã]o/i.test(e.nome))?.id ?? equipe[0]?.id ?? '');
  const [titulo, setTitulo] = useState('');
  const [detalhe, setDetalhe] = useState('');
  const [quando, setQuando] = useState(amanha);
  const [voltar, setVoltar] = useState(4);
  const [label, setLabel] = useState('Resolvido');
  const [busy, setBusy] = useState(false);
  const nome = (id: string) => equipe.find((e) => e.id === id)?.nome ?? 'Equipe';

  async function criar() {
    setBusy(true);
    const r = await radarCriar({ profileId: pessoa, titulo, detalhe, mostrarEm: quando, voltarUteis: voltar, feitoLabel: label });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Aviso no radar de ${nome(pessoa)}`);
    setTitulo(''); setDetalhe('');
    router.refresh();
  }
  async function apagar(r: RadarRow) {
    if (!(await confirm({ title: 'Apagar aviso?', text: `“${r.titulo}” sai do radar de ${nome(r.profile_id)}.`, okLabel: 'Apagar', danger: true }))) return;
    const x = await radarApagar(r.id);
    if (!x.ok) return toast(x.error, 'err');
    router.refresh();
  }

  const abertos = rows.filter((r) => r.status === 'aberto');
  const feitos = rows.filter((r) => r.status === 'resolvido').slice(0, 20);
  return (
    <div style={{ display: 'grid', gap: 18, maxWidth: 760 }}>
      <div>
        <p className="eyebrow" style={{ margin: 0 }}>Radar</p>
        <h1 style={{ margin: '4px 0 0' }}>Avisos para a equipe <b>não esquecer</b></h1>
        <p className="muted" style={{ margin: '6px 0 0' }}>Não é demanda. Aparece no topo do painel da pessoa. “Tô ciente” esconde por alguns dias úteis e ele volta, até a pessoa marcar como resolvido.</p>
      </div>

      <section className="card" style={{ padding: 18, display: 'grid', gap: 12 }}>
        <b>Novo aviso</b>
        <div className="field">
          <label htmlFor="rd-p">Para quem</label>
          <select id="rd-p" className="input" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
            {equipe.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="rd-t">Aviso</label>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <input id="rd-t" className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Cobrar da Brenda o site da OperLead" />
            <Ditado onText={(t) => setTitulo((x) => (x ? `${x} ${t}` : t))} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="rd-d">Detalhes <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <textarea id="rd-d" className="textarea" rows={3} value={detalhe} onChange={(e) => setDetalhe(e.target.value)} placeholder="Fale ou escreva o que a pessoa precisa saber." />
          <div><Ditado label="Gravar áudio" onText={(t) => setDetalhe((x) => (x ? `${x} ${t}` : t))} /></div>
        </div>
        <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div className="field">
            <label htmlFor="rd-q">Aparece a partir de</label>
            <input id="rd-q" className="input" type="date" min={hoje} value={quando} onChange={(e) => setQuando(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="rd-v">Depois do “Tô ciente”, volta em</label>
            <select id="rd-v" className="input" value={voltar} onChange={(e) => setVoltar(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 10].map((n) => <option key={n} value={n}>{n} dia{n > 1 ? 's' : ''} útil{n > 1 ? 'eis' : ''}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="rd-l">Botão de fechar</label>
            <input id="rd-l" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Resolvido" />
          </div>
        </div>
        <div><button className="btn" disabled={busy || !titulo.trim() || !pessoa} onClick={criar}><Icon name="plus" />Colocar no radar</button></div>
      </section>

      <section className="card" style={{ padding: 18, display: 'grid', gap: 10 }}>
        <b>No radar agora ({abertos.length})</b>
        {!abertos.length && <p className="muted small" style={{ margin: 0 }}>Nenhum aviso aberto.</p>}
        {abertos.map((r) => (
          <div key={r.id} style={{ display: 'grid', gap: 4, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <span><b>{nome(r.profile_id)}</b> · {r.titulo}</span>
              <button className="btn ghost sm" onClick={() => apagar(r)} aria-label="Apagar"><Icon name="trash" /></button>
            </div>
            {r.detalhe && <span className="small muted" style={{ whiteSpace: 'pre-wrap' }}>{r.detalhe}</span>}
            <span className="small muted" suppressHydrationWarning>
              {r.mostrar_em > hoje ? `Aparece ${dayLabel(r.mostrar_em, true)}` : 'Aparecendo agora'}
              {r.ciente_n > 0 && r.ciente_em ? ` · “Tô ciente” ${r.ciente_n}x, a última ${fmtAgo(r.ciente_em)}` : ' · ainda sem resposta'}
            </span>
          </div>
        ))}
      </section>

      {feitos.length > 0 && (
        <section className="card" style={{ padding: 18, display: 'grid', gap: 8 }}>
          <b>Resolvidos</b>
          {feitos.map((r) => (
            <span key={r.id} className="small" suppressHydrationWarning><Icon name="check" /> <b>{nome(r.profile_id)}</b> · {r.titulo} <span className="muted">· {r.resolvido_em ? fmtAgo(r.resolvido_em) : ''}</span></span>
          ))}
        </section>
      )}
    </div>
  );
}
