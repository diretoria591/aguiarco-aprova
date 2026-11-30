import type { ReactNode } from 'react';
import type { ActivityLog, Comment } from '@/lib/types';
import { fmtDate } from '@/lib/format';
import { roundMap } from '@/lib/rounds';
import { Icon, type IconName } from './icon';
import { Linkify } from './linkify';

const KIND_CLASS: Record<Comment['kind'], string> = {
  comment: 'comentario', approval: 'aprovacao', adjustment: 'ajuste', version: 'versao', rejection: 'reprovacao',
};

export function Thread({ comments, admin }: {
  comments: Comment[];
  /** Só no painel da equipe: mostra a rodada de cada pedido e deixa marcar "erro da agência". */
  admin?: { limit: number; onToggleError: (c: Comment) => void };
}) {
  if (!comments.length) return null;
  const rounds = admin ? roundMap(comments, admin.limit) : null;
  return (
    <div className="thread">
      {comments.map((c) => {
        const label = c.kind === 'approval' ? 'aprovou' : c.kind === 'adjustment' ? 'pediu alteração' : c.kind === 'rejection' ? 'reprovou' : '';
        const role = c.author_role === 'agency' ? 'equipe' : 'cliente';
        return (
          <div key={c.id} className={`msg ${role} k-${KIND_CLASS[c.kind]}`}>
            <div className="bubble"><Linkify text={c.content} /></div>
            {admin && rounds?.get(c.id) && (() => {
              const r = rounds.get(c.id)!;
              return (
                <div className="meta" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b style={{ color: r.extra ? 'var(--fix)' : undefined }}>
                    {r.free ? 'Erro da agência · não conta como rodada' : r.extra ? `Rodada extra (${r.n}ª) · cobrar à parte` : `Rodada ${r.n} de ${admin.limit}`}
                  </b>
                  <button type="button" className="more" onClick={() => admin.onToggleError(c)}>
                    {r.free ? 'Desfazer' : 'Foi erro nosso'}
                  </button>
                </div>
              );
            })()}
            <div className="meta" suppressHydrationWarning>
              {c.kind === 'version' ? '' : `${c.author_name}${label ? ' · ' + label : ''} · `}
              {fmtDate(c.created_at)}
              {c.version > 1 && c.kind !== 'version' ? ` · v${c.version}` : ''}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const EV: Record<string, [IconName, string, (e: ActivityLog) => ReactNode]> = {
  acesso: ['eye', 'view', () => 'Acessou a área de aprovação'],
  visualizou: ['eye', 'view', (e) => <>Visualizou <b>{e.posts?.title}</b></>],
  aprovado: ['check', 'ok', (e) => <>Aprovou <b>{e.posts?.title}</b></>],
  ajustes: ['edit', 'fix', (e) => <>Pediu alterações em <b>{e.posts?.title}</b>{e.meta === 'extra' ? ' (rodada extra, cobrada à parte)' : ''}</>],
  reprovado: ['x', 'fix', (e) => <>Reprovou <b>{e.posts?.title}</b> (não publicar)</>],
  comentario_cliente: ['chat', '', (e) => <>Comentou em <b>{e.posts?.title}</b></>],
  enviado: ['upload', '', (e) => <>{e.actor} enviou <b>{e.posts?.title}</b></>],
  nova_versao: ['refresh', '', (e) => <>{e.actor} enviou nova versão de <b>{e.posts?.title}</b> ({e.meta})</>],
  resposta: ['chat', '', (e) => <>{e.actor} respondeu em <b>{e.posts?.title}</b></>],
  observacao_editada: ['edit', '', (e) => <>{e.actor} editou a observação para o agendamento de <b>{e.posts?.title}</b></>],
  aprovado_whatsapp: ['check', 'ok', (e) => <>{e.actor} marcou <b>{e.posts?.title}</b> como aprovado pelo cliente no WhatsApp</>],
  ajustado_interno: ['check', 'ok', (e) => <>{e.actor} aprovou <b>{e.posts?.title}</b> com ressalva para o agendamento</>],
  agendado: ['calendar', 'ok', (e) => <>{e.actor} agendou <b>{e.posts?.title}</b></>],
  cliente_avisado: ['bell', 'ok', (e) => <>{e.actor} avisou o cliente do agendamento de <b>{e.posts?.title}</b></>],
  agendamento_desfeito: ['refresh', '', (e) => <>{e.actor} desfez o agendamento de <b>{e.posts?.title}</b></>],
  aviso_desfeito: ['refresh', '', (e) => <>{e.actor} desfez o aviso ao cliente de <b>{e.posts?.title}</b></>],
  aviso_falhou: ['alert', 'fix', (e) => <>Falha ao avisar a equipe por {e.meta} sobre <b>{e.posts?.title}</b></>],
  aviso: ['bell', '', (e) => <>{e.actor} avisou o cliente ({e.meta})</>],
  cobranca: ['bell', '', (e) => <>{e.actor} cobrou a aprovação ({e.meta})</>],
  cliente_criado: ['plus', '', (e) => <>{e.actor} cadastrou o cliente</>],
  briefing: ['doc', 'ok', (e) => <>{e.action_text}</>],
  onboarding: ['sparkle', '', (e) => <>{e.action_text}</>],
};
const CLIENT_SIDE = ['acesso', 'visualizou', 'aprovado', 'ajustes', 'reprovado', 'comentario_cliente'];

export function Timeline({ events, withClient }: { events: ActivityLog[]; withClient?: boolean }) {
  if (!events.length) return null;
  return (
    <ul className="timeline">
      {events.map((e) => {
        const d = EV[e.type];
        // post excluído: usa o texto gravado no log
        const text = d && (e.post_id === null && !['acesso', 'aviso', 'cobranca', 'cliente_criado'].includes(e.type))
          ? e.action_text
          : d ? d[2](e) : e.action_text;
        const who = CLIENT_SIDE.includes(e.type) ? (
          <>
            {withClient && <b>{e.clients?.name}</b>}
            {e.actor ? `${withClient ? ' · ' : ''}${e.actor}` : ''}
          </>
        ) : null;
        const hasWho = CLIENT_SIDE.includes(e.type) && (withClient || !!e.actor);
        return (
          <li key={e.id}>
            <span className={`dot ${d?.[1] ?? ''}`}><Icon name={d?.[0] ?? 'sparkle'} /></span>
            <div>
              {hasWho && <>{who}<br /></>}
              {text}
              <time suppressHydrationWarning>{fmtDate(e.created_at)}</time>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
