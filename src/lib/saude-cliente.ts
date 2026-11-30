/*
 * Saúde do cliente (lista de clientes): calculada só com o que o Aprova já tem.
 * Sinais: aprovação parada, calendário zerado, ajustes abertos, entregas abaixo do contrato,
 * dias sem acessar o link. Nenhum sinal = em dia · 1 = atenção · 2 ou mais = risco.
 */

/** Post esperando o cliente há esta quantidade de dias (ou mais) = aprovação parada. */
export const APROVACAO_PARADA_DIAS = 3;
/** Sem acessar o link há mais que isto = sinal. */
export const SEM_ACESSO_DIAS = 7;

export type SaudeNivel = 'verde' | 'ambar' | 'vermelho';
export const SAUDE_INFO: Record<SaudeNivel, { label: string; cor: string }> = {
  verde: { label: 'Em dia', cor: 'var(--ok)' },
  ambar: { label: 'Atenção', cor: 'var(--wait)' },
  vermelho: { label: 'Risco', cor: 'var(--late)' },
};

export type Saude = { nivel: SaudeNivel; motivo: string; sinais: string[] };

const dias = (iso: string, now: number) => Math.floor((now - Date.parse(iso)) / 86400e3);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function saudeCliente(o: {
  pontual: boolean;
  /** envio (sent_at) de cada post esperando o cliente */
  pendentesDesde: string[];
  ajustesAbertos: number;
  totalMes: number;
  metaMin: number | null;
  /** termômetro de entregas do mês: atrasado = abaixo do ritmo do contrato */
  abaixoDoContrato: boolean;
  lastAccess: string | null;
  now?: number;
}): Saude {
  const now = o.now ?? Date.now();
  const sinais: string[] = [];
  const parados = o.pendentesDesde.filter((s) => dias(s, now) >= APROVACAO_PARADA_DIAS);
  if (parados.length) {
    const max = Math.max(...parados.map((s) => dias(s, now)));
    sinais.push(`${plural(parados.length, 'post parado', 'posts parados')} há ${max} dias`);
  }
  if (!o.pontual && o.totalMes === 0) sinais.push('calendário zerado');
  if (o.ajustesAbertos > 0) sinais.push(plural(o.ajustesAbertos, 'ajuste aberto', 'ajustes abertos'));
  if (!o.pontual && o.abaixoDoContrato && o.totalMes > 0) sinais.push(`${o.totalMes} de ${o.metaMin ?? '?'} posts, abaixo do contrato`);
  if (!o.lastAccess) sinais.push('nunca acessou o link');
  else if (dias(o.lastAccess, now) > SEM_ACESSO_DIAS) sinais.push(`sem acessar há ${dias(o.lastAccess, now)} dias`);
  const nivel: SaudeNivel = sinais.length === 0 ? 'verde' : sinais.length === 1 ? 'ambar' : 'vermelho';
  return { nivel, sinais, motivo: sinais.length ? sinais.join(' · ') : 'tudo em dia' };
}
