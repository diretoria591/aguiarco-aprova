'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useUI } from '@/components/ui';
import { Icon } from '@/components/icon';
import { dayLabel } from '@/lib/alteracoes';
import { monthName } from '@/lib/format';
import { planejar, type AutoCiclo, type AutoDemanda, type AutoTipo } from '@/lib/automaticas';
import { salvarAuto, salvarCiclo, subirAgora } from './actions';

type Pessoa = { id: string; name: string; days: number[] };
type C = { id: string; name: string };
const dm = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

export function AutomaticasView({ hoje, carga, autos, ciclos, clientes, escritoras, designers }: {
  hoje: string; carga: Record<string, Record<string, number>>; autos: AutoDemanda[]; ciclos: AutoCiclo[]; clientes: C[]; escritoras: Pessoa[]; designers: Pessoa[];
}) {
  const todos = [...escritoras, ...designers];
  const diasDe = (id: string) => todos.find((p) => p.id === id)?.days ?? [1, 2, 3, 4, 5];
  const nome = (id: string | null) => todos.find((p) => p.id === id)?.name ?? '—';
  const ativos = autos.filter((a) => a.ativo && clientes.some((c) => c.id === a.client_id));
  const nCal = ativos.filter((a) => a.tipo === 'calendario').length;
  const nRot = ativos.filter((a) => a.tipo === 'roteiros').length;

  return (
    <>
      <div className="hello">
        <div><p className="eyebrow"><a href="/dashboard/demandas?aba=nova">Demandas</a> · sobem sozinhas todo mês</p><h1><b>Demandas do mês</b></h1></div>
      </div>
      <p className="muted" style={{ margin: '0 0 6px', maxWidth: 820 }}>
          Configuração (só para você e o João). Para a equipe, as demandas aparecem normalmente em Demandas, com briefing. Todo mês o Aprova sobe sozinho os <b>calendários de conteúdo</b> ({nCal} clientes) e os <b>roteiros</b> ({nRot} clientes), com os prazos
          espalhados pelos dias de entrega de cada pessoa. Os <b>roteiros vêm um mês antes</b>: o cliente grava e a Renata coloca os vídeos no calendário. Quando o calendário é entregue (com o link), vai sozinho para a designer fazer as artes.
          {' '}<b>Regra de todo mês:</b> no dia 1º sobe o calendário do mês seguinte; copies na 1ª semana, artes na 2ª, e por volta do dia 15 vai para o cliente, com tempo para alterações e agendamento.
      </p>

      <h2 style={{ fontSize: 16, margin: '18px 0 8px' }}>Cronograma</h2>
      <div className="rt-stack">
        {ciclos.map((c) => <CicloCard key={c.id} c={c} hoje={hoje} carga={carga} autos={ativos} diasDe={diasDe} nome={nome} clientes={clientes} />)}
      </div>

      <h2 style={{ fontSize: 16, margin: '22px 0 8px' }}>Clientes</h2>
      <section className="card rt-pad">
        <p className="small muted" style={{ margin: '0 0 10px' }}>Ligue ou desligue e escolha quem faz. Vale a partir do próximo ciclo que ainda não subiu.</p>
        <div style={{ display: 'grid', gap: 10 }}>
          {clientes.map((c) => (
            <div key={c.id} className="auto-cli">
              <b className="auto-nome">{c.name}</b>
              <AutoLinha tipo="calendario" cliente={c} auto={autos.find((a) => a.client_id === c.id && a.tipo === 'calendario')} escritoras={escritoras} designers={designers} />
              <AutoLinha tipo="roteiros" cliente={c} auto={autos.find((a) => a.client_id === c.id && a.tipo === 'roteiros')} escritoras={escritoras} designers={designers} />
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function CicloCard({ c, hoje, carga, autos, diasDe, nome, clientes }: {
  c: AutoCiclo; hoje: string; carga: Record<string, Record<string, number>>; autos: AutoDemanda[]; diasDe: (id: string) => number[]; nome: (id: string | null) => string; clientes: C[];
}) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [sobe, setSobe] = useState(c.sobe_em);
  const [ini, setIni] = useState(c.texto_ini);
  const [fim, setFim] = useState(c.texto_fim);
  const [arte, setArte] = useState(c.arte_fim);
  const [rot, setRot] = useState(c.roteiro_fim);
  const [ver, setVer] = useState(false);
  const [busy, setBusy] = useState(false);
  const subiu = !!c.criado_em;
  const mudou = sobe !== c.sobe_em || ini !== c.texto_ini || fim !== c.texto_fim || arte !== c.arte_fim || rot !== c.roteiro_fim;
  const so = c.so ?? 'ambos';
  const titulo = `${so === 'roteiros' ? 'Roteiros de ' : so === 'calendario' ? 'Calendários de ' : ''}${monthName(c.ref_month)}${Number(c.fracao) < 1 ? ` (${dm(c.periodo_ini)} a ${dm(c.periodo_fim)})` : ''}`;
  const plano = useMemo(() => (subiu ? [] : planejar({ sobe_em: sobe, texto_ini: ini, texto_fim: fim, arte_fim: arte, roteiro_fim: rot, fracao: c.fracao, so }, autos, diasDe, hoje > sobe ? hoje : sobe, (id) => carga[id] ?? {})),
    [subiu, sobe, ini, fim, arte, rot, c.fracao, so, autos, diasDe, hoje, carga]);
  const cli = (id: string) => clientes.find((x) => x.id === id)?.name ?? 'Cliente';

  async function salvar() {
    setBusy(true);
    const r = await salvarCiclo({ id: c.id, sobeEm: sobe, textoIni: ini, textoFim: fim, arteFim: arte, roteiroFim: rot });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Datas salvas.');
    router.refresh();
  }
  async function subir() {
    const ok = await confirm({ title: <>Subir agora as demandas de <b>{titulo}</b>?</>, text: `${plano.length} demandas vão para a equipe agora, com os prazos do plano.`, okLabel: 'Subir agora' });
    if (!ok) return;
    setBusy(true);
    const r = await subirAgora(c.id);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(r.info ?? 'Demandas criadas.');
    router.refresh();
  }
  const data = (label: string, v: string, set: (x: string) => void, min?: string) => (
    <div className="field"><label>{label}</label>
      <input className="input" type="date" value={v} disabled={subiu} min={min} onChange={(e) => set(e.target.value)} />
    </div>
  );

  return (
    <section className="card rt-pad">
      <div className="rp-head" style={{ marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ margin: 0 }}>{titulo}</h3>
        <span className={`status ${subiu ? 'aprovado' : 'pendente'}`} suppressHydrationWarning>
          {subiu ? `Subiu · ${c.criado_n} demandas` : c.esperar_ok ? 'Esperando você revisar e subir' : c.sobe_em <= hoje ? 'Sobe em instantes' : `Sobe ${dayLabel(c.sobe_em)}`}
        </span>
      </div>
      <div className="row3">
        {data('Sobe no dia', sobe, setSobe)}
        {so !== 'calendario' && data('Roteiros prontos até', rot, setRot, sobe)}
        {so !== 'roteiros' && data('Calendários a partir de', ini, setIni)}
        {so !== 'roteiros' && data('Calendários prontos até', fim, setFim, ini)}
        {so !== 'roteiros' && data('Artes prontas até', arte, setArte, fim)}
      </div>
      {c.recado && <p className="small muted" style={{ margin: '0 0 8px' }}>Recado junto: “{c.recado}”</p>}
      {!subiu && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {mudou && <button className="btn sm" disabled={busy} onClick={salvar}><Icon name="check" />Salvar datas</button>}
          <button className="btn sm line" onClick={() => setVer(!ver)}><Icon name="eye" />{ver ? 'Esconder o plano' : 'Ver o plano'}</button>
          {!mudou && hoje < (so === 'roteiros' ? c.roteiro_fim : c.texto_fim) && <button className="btn sm line" disabled={busy || !plano.length} onClick={subir}><Icon name="send" />Subir agora</button>}
        </div>
      )}
      {ver && !subiu && (
        <div className="small" style={{ marginTop: 10, display: 'grid', gap: 4 }}>
          {!plano.length && <span className="muted">Nenhum cliente ligado.</span>}
          {[...plano].sort((a, b) => a.texto.localeCompare(b.texto)).map((it) => (
            <div key={`${it.auto.id}-${it.parte}`}>
              <b>{dm(it.texto)}</b> · {it.auto.nome || cli(it.auto.client_id)} · {it.auto.tipo === 'calendario' ? 'calendário' : `${it.quantidade} roteiros${it.partes > 1 ? ` (parte ${it.parte + 1}/${it.partes})` : ''}`} com {nome(it.auto.profile_id)}
              {it.arte && <> → artes com {nome(it.auto.designer_id)} até <b>{dm(it.arte)}</b></>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AutoLinha({ tipo, cliente, auto, escritoras, designers }: {
  tipo: AutoTipo; cliente: C; auto: AutoDemanda | undefined; escritoras: Pessoa[]; designers: Pessoa[];
}) {
  const router = useRouter();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const ativo = !!auto?.ativo;
  const cal = tipo === 'calendario';

  async function salvar(p: Partial<{ ativo: boolean; profileId: string | null; designerId: string | null; quantidade: number }>) {
    setBusy(true);
    const r = await salvarAuto({
      clientId: cliente.id, tipo,
      ativo: p.ativo ?? ativo,
      profileId: p.profileId !== undefined ? p.profileId : auto?.profile_id ?? escritoras[0]?.id ?? null,
      designerId: p.designerId !== undefined ? p.designerId : auto?.designer_id ?? designers[0]?.id ?? null,
      quantidade: p.quantidade ?? auto?.quantidade ?? (cal ? 1 : 4),
    });
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    router.refresh();
  }

  return (
    <div className="auto-linha">
      <button type="button" disabled={busy} aria-pressed={ativo} className={`chip-opt${ativo ? ' on' : ''}`} onClick={() => salvar({ ativo: !ativo })}>
        {ativo && <Icon name="check" />}{cal ? 'Calendário' : 'Roteiros'}
      </button>
      {ativo && (
        <>
          <select className="input" disabled={busy} aria-label="Quem escreve" value={auto?.profile_id ?? ''} onChange={(e) => salvar({ profileId: e.target.value || null })}>
            {escritoras.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {cal ? (
            <select className="input" disabled={busy} aria-label="Quem faz as artes" value={auto?.designer_id ?? ''} onChange={(e) => salvar({ designerId: e.target.value || null })}>
              <option value="">Sem arte</option>
              {designers.map((p) => <option key={p.id} value={p.id}>→ {p.name}</option>)}
            </select>
          ) : (
            <input className="input" type="number" min={1} max={60} disabled={busy} aria-label="Quantos roteiros por mês" defaultValue={auto?.quantidade ?? 4}
              onBlur={(e) => { const q = Number(e.target.value); if (q && q !== auto?.quantidade) void salvar({ quantidade: q }); }} />
          )}
        </>
      )}
    </div>
  );
}
