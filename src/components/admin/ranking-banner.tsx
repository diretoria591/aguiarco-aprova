'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { dayLabel } from '@/lib/alteracoes';
import { greet, todayYMD } from '@/lib/format';
import type { RankingAviso } from '@/lib/ranking-server';

const lista = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

/** "Bom dia, Renata! No ranking você está em 2º…": volta a cada 3 dias depois do "Já vi", ou na hora se alguém passar. */
export function RankingBanner({ data, name, profileId, viewing }: { data: RankingAviso | null; name: string; profileId: string; viewing: boolean }) {
  const router = useRouter();
  const [fechado, setFechado] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!data || fechado) return null;
  const um = data.posicao === 1;
  const hoje = todayYMD();

  async function ciente() {
    if (viewing) return setFechado(true);
    setBusy(true);
    await createClient().from('ranking_vistos').upsert({ profile_id: profileId, visto_em: new Date().toISOString(), ordem: data!.ordem, mes: data!.mes });
    setBusy(false);
    setFechado(true);
    router.refresh();
  }

  let msg: React.ReactNode;
  if (!data.elegivel) {
    msg = <>No ranking deste mês você ainda não tem as 5 entregas concluídas para concorrer ao presente. Cada demanda entregue antes do prazo vale 15 pontos (no dia, 10)!</>;
  } else if (um) {
    msg = <>Você está em <b>1º lugar</b> no ranking do mês, com {data.pontos} pontos{data.atras ? <>. {data.atras.diff <= 10 ? <><b>A {data.atras.nome} está colada</b>, só {data.atras.diff} ponto{data.atras.diff === 1 ? '' : 's'} atrás</> : <>A {data.atras.nome} está {data.atras.diff} pontos atrás</>}</> : null}. Continue assim: entregando no prazo, e se der, antes! 💪</>;
  } else {
    const p = data.passar;
    const quando = p?.ultimo ? (p.ultimo === hoje ? 'hoje' : p.ultimo === undefined ? '' : dayLabel(p.ultimo)) : '';
    msg = (
      <>
        No ranking do mês você está em <b>{data.posicao}º lugar</b>, com {data.pontos} pontos.
        {data.passaram.length ? <> <b>{data.passaram.length === 1 ? `A ${data.passaram[0]} te passou` : `${lista(data.passaram)} te passaram`}!</b></> : null}
        {data.frente ? <> A {data.frente.nome} está {data.frente.diff} ponto{data.frente.diff === 1 ? '' : 's'} na sua frente.</> : null}
        {p && p.k > 0 ? (
          <> <br />Para passar a {p.nome}: <b>entregue hoje {p.k === 1 ? '1 demanda' : `${p.k} demandas`} que {p.k === 1 ? 'vence' : 'vencem até'} {quando}</b>{p.titulos.length ? ` (${lista(p.titulos)}${p.k > p.titulos.length ? '…' : ''})` : ''}.</>
        ) : p ? <> <br />Para passar a {p.nome}: entregue tudo no prazo daqui pra frente, e se der, antes. Sem precisar refazer conta também!</> : null}
      </>
    );
  }

  return (
    <div className="task-banner hello-banner ok rk-banner">
      <span><b>{um ? '🥇' : '🏆'} {greet()}, {name}!</b> {msg}</span>
      <div className="hello-actions">
        <Link prefetch={false} className="btn sm line" href="/dashboard/ranking">Ver o ranking</Link>
        <button className="btn sm" disabled={busy} onClick={ciente}>Já vi, tô ciente</button>
      </div>
    </div>
  );
}
