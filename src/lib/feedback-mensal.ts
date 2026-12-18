/* Feedback mensal: ponto para a pessoa melhorar, que a Kim confere no mês seguinte. */

export type FeedbackHist = { em: string; resultado: 'melhorou' | 'ainda_nao' | 'encerrado'; nota: string };
export type FeedbackMensal = {
  id: string; profile_id: string; titulo: string; detalhe: string; created_by_name: string; created_at: string;
  ciente_em: string | null; revisar_em: string; status: 'acompanhando' | 'melhorou' | 'encerrado'; rodada: number; historico: FeedbackHist[];
};

/** O mesmo dia no mês seguinte (em mês mais curto, o último dia). */
export function umMesDepois(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  const ano = m === 12 ? y + 1 : y;
  const mes = m === 12 ? 1 : m + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}
