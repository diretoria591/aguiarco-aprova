/* O Instagram (Meta Business Suite) só deixa agendar até 29 dias antes da publicação.
 * Post aprovado com data mais longe fica separado e só volta para a fila no dia em que libera. */
import { addDays } from './alteracoes';
import { todayYMD } from './format';

export const JANELA_AGENDAR_DIAS = 29;

/** primeiro dia em que dá para agendar um post que publica em `publish` (AAAA-MM-DD) */
export const liberaEm = (publish: string) => addDays(publish.slice(0, 10), -JANELA_AGENDAR_DIAS);

/** o Instagram ainda não libera a data deste post? */
export const aindaNaoLibera = (publish: string | null | undefined, hoje = todayYMD()) =>
  !!publish && liberaEm(publish) > hoje;
