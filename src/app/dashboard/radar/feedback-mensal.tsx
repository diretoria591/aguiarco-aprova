'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { Ditado } from '@/components/admin/ditado';
import { dayLabel } from '@/lib/alteracoes';
import { fmtAgo } from '@/lib/format';
import type { FeedbackMensal } from '@/lib/feedback-mensal';
import { fbApagar, fbAvaliar, fbCriar } from '../feedback-mensal-actions';

const RES: Record<string, string> = { melhorou: '✅ Melhorou', ainda_nao: '🔁 Ainda não', encerrado: 'Encerrado' };

/** Feedback mensal: a Kim escreve, a pessoa marca que leu e, no mês seguinte, a Kim confere se melhorou. */
export function FeedbackMensalSection({ rows, equipe, hoje, padrao }: { rows: FeedbackMensal[]; equipe: { id: string; nome: string }[]; hoje: string; padrao: string }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [pessoa, setPessoa] = useState(equipe.find((e) => /carol/i.test(e.nome))?.id ?? equipe[0]?.id ?? '');
  const [titulo, setTitulo] = useState('');
  const [detalhe, setDetalhe] = useState('');
  const [revisar, setRevisar] = useState(padrao);
  const [busy, setBusy] = useState(false);
  const nome = (id: string) => equipe.find((e) => e.id === id)?.nome ?? 'Equipe';

  async function criar() {
    setBusy(true);
    const r = await fbCriar({ profileId: pessoa, titulo, detalhe, revisarEm: revisar });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Feedback enviado para ${nome(pessoa)}`);
    if (r.warning) toast(r.warning, 'err');
    setTitulo(''); setDetalhe('');
    router.refresh();
  }

  const abertos = rows.filter((r) => r.status === 'acompanhando');
  const fechados = rows.filter((r) => r.status !== 'acompanhando').slice(0, 20);
  return (
    <section id="feedback" className="card" style={{ padding: 18, display: 'grid', gap: 12, borderLeft: '6px solid #8E5BB8' }}>
      <div>
        <b>Feedback do mês</b>
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          Um ponto para a pessoa melhorar. Ela vê no topo do Aprova (e recebe por e-mail) até marcar “Entendi, vou ajustar”.
          Na data de conferir, você é lembrada de ver se melhorou. Se ainda não, ele volta para ela por mais um mês.
        </p>
      </div>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div className="field">
          <label htmlFor="fb-p">Para quem</label>
          <select id="fb-p" className="input" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
            {equipe.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="fb-r">Conferir se melhorou em</label>
          <input id="fb-r" className="input" type="date" min={hoje} value={revisar} onChange={(e) => setRevisar(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="fb-t">O que precisa melhorar</label>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <input id="fb-t" className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Tratar as fotos da Bela Escala antes de ir para o calendário" />
          <Ditado onText={(t) => setTitulo((x) => (x ? `${x} ${t}` : t))} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="fb-d">Explicação <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
        <textarea id="fb-d" className="textarea" rows={3} value={detalhe} onChange={(e) => setDetalhe(e.target.value)} placeholder="O que aconteceu e como deve ser daqui para frente." />
        <div><Ditado label="Gravar áudio" onText={(t) => setDetalhe((x) => (x ? `${x} ${t}` : t))} /></div>
      </div>
      <div><button className="btn" disabled={busy || !titulo.trim() || !pessoa} onClick={criar}><Icon name="send" />Enviar feedback</button></div>

      <b style={{ marginTop: 6 }}>Acompanhando ({abertos.length})</b>
      {!abertos.length && <p className="muted small" style={{ margin: 0 }}>Nenhum feedback em acompanhamento.</p>}
      {abertos.map((r) => <Aberto key={r.id} r={r} nome={nome(r.profile_id)} hoje={hoje}
        onApagar={async () => {
          if (!(await confirm({ title: 'Apagar feedback?', text: `“${r.titulo}” sai do Aprova de ${nome(r.profile_id)}.`, okLabel: 'Apagar', danger: true }))) return;
          const x = await fbApagar(r.id);
          if (!x.ok) return toast(x.error, 'err');
          router.refresh();
        }} />)}

      {fechados.length > 0 && (
        <>
          <b style={{ marginTop: 6 }}>Já conferidos</b>
          {fechados.map((r) => (
            <span key={r.id} className="small" suppressHydrationWarning>
              {RES[r.status] ?? r.status} · <b>{nome(r.profile_id)}</b> · {r.titulo}
              <span className="muted"> · {r.rodada > 1 ? `${r.rodada} meses` : '1 mês'}{r.historico.length ? ` · ${fmtAgo(r.historico[r.historico.length - 1].em)}` : ''}</span>
            </span>
          ))}
        </>
      )}
    </section>
  );
}

function Aberto({ r, nome, hoje, onApagar }: { r: FeedbackMensal; nome: string; hoje: string; onApagar: () => void }) {
  const router = useRouter();
  const { toast } = useUI();
  const [nota, setNota] = useState('');
  const [busy, setBusy] = useState(false);
  const vence = r.revisar_em <= hoje;
  async function avaliar(res: 'melhorou' | 'ainda_nao' | 'encerrado') {
    setBusy(true);
    const x = await fbAvaliar(r.id, res, nota);
    setBusy(false);
    if (!x.ok) return toast(x.error, 'err');
    toast(res === 'ainda_nao' ? `Voltou para ${nome}. Confere de novo daqui a um mês.` : 'Feedback fechado.');
    if (x.warning) toast(x.warning, 'err');
    setNota('');
    router.refresh();
  }
  return (
    <div style={{ display: 'grid', gap: 6, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span><b>{nome}</b> · {r.titulo}</span>
        <button className="btn ghost sm" onClick={onApagar} aria-label="Apagar"><Icon name="trash" /></button>
      </div>
      {r.detalhe && <span className="small muted" style={{ whiteSpace: 'pre-wrap' }}>{r.detalhe}</span>}
      <span className="small muted" suppressHydrationWarning>
        {r.ciente_em ? `${nome} leu ${fmtAgo(r.ciente_em)}` : `${nome} ainda não marcou que leu`}
        {` · ${r.rodada > 1 ? `${r.rodada}º mês` : '1º mês'}`}
        {` · conferir ${vence ? (r.revisar_em === hoje ? 'hoje' : `desde ${dayLabel(r.revisar_em, true)}`) : dayLabel(r.revisar_em, true)}`}
      </span>
      {r.historico.length > 0 && (
        <span className="small muted">{r.historico.map((h) => `${RES[h.resultado] ?? h.resultado}${h.nota ? `: ${h.nota}` : ''}`).join(' · ')}</span>
      )}
      {vence && (
        <div style={{ display: 'grid', gap: 6, background: '#F4ECFB', borderRadius: 10, padding: 10 }}>
          <b className="small">Melhorou neste mês?</b>
          <input className="input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Comentário (opcional). Se não melhorou, ela recebe junto." />
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" disabled={busy} onClick={() => avaliar('melhorou')}><Icon name="check" />Melhorou</button>
            <button className="btn sm line" disabled={busy} onClick={() => avaliar('ainda_nao')}>Ainda não: manda de novo</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => avaliar('encerrado')}>Encerrar</button>
          </div>
        </div>
      )}
    </div>
  );
}
