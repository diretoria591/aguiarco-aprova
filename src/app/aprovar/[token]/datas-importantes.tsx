'use client';

import { useEffect, useState } from 'react';
import { portalSupabase, rpcError } from '@/lib/portal';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';

type Linha = { data: string; descricao: string };
const VAZIA: Linha = { data: '', descricao: '' };
const EXEMPLOS = ['Aniversário da marca', 'Meu aniversário', 'Aniversário do meu esposo / esposa', 'Aniversário dos meus filhos', 'Data em que imigrei / cheguei ao país', 'Inauguração da loja / do espaço', 'Data em que comecei na profissão'];

/** "dd/mm" ou "dd/mm/aaaa" → partes; null se inválida. */
function parse(s: string) {
  const m = s.trim().match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (!m) return null;
  const dia = +m[1], mes = +m[2];
  let ano = m[3] ? +m[3] : null;
  if (ano !== null && ano < 100) ano += ano > 50 ? 1900 : 2000;
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
  return { dia, mes, ano };
}
const dd = (n: number) => String(n).padStart(2, '0');

/**
 * Área de aprovação: o cliente deixa as datas importantes dele (aniversário da marca, família, imigração...).
 * Elas entram sozinhas nas demandas de roteiro e calendário da equipe, para virar conteúdo e campanha.
 */
export function DatasImportantes({ token, supabase, askName }: {
  token: string; supabase: ReturnType<typeof portalSupabase>; askName: () => Promise<string | null>;
}) {
  const { toast } = useUI();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    supabase.rpc('portal_datas', { p_token: token }).then(({ data }) => {
      const rows = (data ?? []) as { dia: number; mes: number; ano: number | null; descricao: string }[];
      setLinhas(rows.map((r) => ({ data: `${dd(r.dia)}/${dd(r.mes)}${r.ano ? `/${r.ano}` : ''}`, descricao: r.descricao })));
      setAberto(!rows.length);
    }, () => setLinhas([]));
  }, [supabase, token]);

  if (linhas === null) return null;
  const temDatas = linhas.some((l) => l.descricao.trim());
  const lista = linhas.length ? linhas : [{ ...VAZIA, descricao: '' }, { ...VAZIA }, { ...VAZIA }];
  const set = (i: number, k: keyof Linha, v: string) => setLinhas(lista.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  async function salvar() {
    const validas = lista.filter((l) => l.descricao.trim() || l.data.trim());
    const ruim = validas.find((l) => !parse(l.data) || !l.descricao.trim());
    if (ruim) return toast(ruim.descricao.trim() ? `Confira a data de "${ruim.descricao.trim()}" (ex.: 15/03).` : 'Escreva o que é cada data.', 'err');
    const who = await askName();
    if (!who) return;
    setBusy(true);
    const { error } = await supabase.rpc('portal_datas_salvar', { p_token: token, p_name: who, p_datas: validas.map((l) => ({ ...parse(l.data)!, descricao: l.descricao.trim() })) });
    setBusy(false);
    if (error) return toast(rpcError(error), 'err');
    setLinhas(validas); setSalvo(true); setAberto(false);
  }

  if (!aberto) {
    return (
      <section className="card pdatas mini">
        <p><Icon name="calendar" /> {salvo ? <><b>Obrigada!</b> Suas datas importantes estão salvas e a equipe já vai planejar os conteúdos.</> : <><b>Suas datas importantes:</b> {linhas.length} salva{linhas.length === 1 ? '' : 's'}.</>}</p>
        <button className="btn line sm" onClick={() => { setAberto(true); setSalvo(false); }}>{temDatas ? 'Ver e editar' : 'Preencher'}</button>
      </section>
    );
  }
  return (
    <section className="card pdatas">
      <p className="eyebrow">Feliz ano novo! 🥂</p>
      <h3>Deixe aqui as suas <b>datas importantes</b></h3>
      <p className="muted">Quando a sua marca faz aniversário? E o seu? Datas especiais da família, a data em que você imigrou, a inauguração do espaço… Com elas a gente prepara conteúdos e campanhas com antecedência, sem você precisar lembrar a gente.</p>
      <p className="small muted">Ideias: {EXEMPLOS.join(' · ')}</p>
      <div className="pdatas-lista">
        {lista.map((l, i) => (
          <div key={i} className="pdatas-linha">
            <input className="input" inputMode="numeric" placeholder="dd/mm" value={l.data} maxLength={10} onChange={(e) => set(i, 'data', e.target.value)} aria-label="Data" />
            <input className="input" placeholder={EXEMPLOS[i % EXEMPLOS.length]} value={l.descricao} maxLength={200} onChange={(e) => set(i, 'descricao', e.target.value)} aria-label="O que é essa data" />
            <button className="btn line sm" aria-label="Remover" onClick={() => setLinhas(lista.filter((_, j) => j !== i))}><Icon name="x" /></button>
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button className="btn line sm" onClick={() => setLinhas([...lista, { ...VAZIA }])}><Icon name="plus" />Mais uma data</button>
        <button className="btn" disabled={busy} onClick={salvar}><Icon name="check" />{busy ? 'Salvando…' : 'Salvar minhas datas'}</button>
        {temDatas && <button className="btn line sm" onClick={() => setAberto(false)}>Fechar</button>}
      </div>
    </section>
  );
}
