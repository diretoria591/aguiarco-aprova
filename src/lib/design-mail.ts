import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { teamMail } from './team-mail';
import { dayLabel } from './alteracoes';
import { firstName } from './format';
import { designTitle, type DesignPedido } from './design';

type Supa = SupabaseClient;

/** Para a designer: pedido novo ou ajuste pedido. */
export function notifyDesigner(supabase: Supa, d: DesignPedido, kind: 'nova' | 'volta', by: string) {
  const what = designTitle(d);
  const prazo = d.due_date ? ` Prazo: ${dayLabel(d.due_date, true)}.` : '';
  return teamMail(supabase, d.profile_id, {
    tag: kind === 'volta' ? 'AJUSTE NA ARTE' : 'ARTE PARA CRIAR',
    subject: kind === 'volta' ? `Ajuste na arte: ${what}` : `Arte para criar: ${what}${d.due_date ? ` · prazo ${dayLabel(d.due_date)}` : ''}`,
    lead: kind === 'volta' ? `${firstName(by)} conferiu a arte de ${what} e pediu um ajuste.${prazo}` : `${firstName(by)} pediu uma arte para você: ${what}.${prazo}`,
    extra: kind === 'volta' ? (d.back_note ? `Recado: ${d.back_note}` : '') : [
      d.doc_url ? `Texto (Google Doc): ${d.doc_url}` : '',
      d.referencias ? `Referências: ${d.referencias}` : '',
      d.observacoes ? `Observações: ${d.observacoes}` : '',
    ].filter(Boolean).join('\n'),
    button: 'Abrir Demandas', path: '/dashboard/demandas',
    foot: 'Quando terminar, cole o link da arte (Canva/Drive) no Aprova e entregue para conferência.',
    key: `design-${d.id}-${kind}`, due: d.due_date,
  });
}

