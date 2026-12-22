import type { Metadata } from 'next';
import { Wordmark } from '@/components/ui';

export const metadata: Metadata = { title: 'Política de privacidade · Aprova Aguiar&Co' };

const S = { h: { margin: '26px 0 6px', fontSize: 18 }, p: { margin: '6px 0', lineHeight: 1.6 } } as const;

export default function Privacidade() {
  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '40px 16px 60px' }}>
      <Wordmark style={{ fontSize: 26 }} />
      <h1 style={{ margin: '24px 0 4px' }}>Política de privacidade</h1>
      <p className="muted" style={S.p}>Aprova, plataforma da Aguiar&amp;Co. Última atualização: 22 de dezembro de 2026.</p>

      <h2 style={S.h}>1. Quem somos</h2>
      <p style={S.p}>O Aprova é a plataforma interna da agência Aguiar&amp;Co usada para organizar as demandas da equipe e a aprovação de conteúdos pelos clientes. Esta política explica quais dados tratamos, para quê e quais são os seus direitos, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>

      <h2 style={S.h}>2. Dados que tratamos</h2>
      <p style={S.p}>Nome, e-mail, número de WhatsApp, função e horário de trabalho dos membros da equipe; nome, contato e dados da marca dos clientes; conteúdos, briefings, comentários e aprovações enviados na plataforma; e as mensagens trocadas com o nosso número de WhatsApp Business.</p>

      <h2 style={S.h}>3. Para que usamos</h2>
      <p style={S.p}>Para organizar e lembrar as demandas de trabalho, enviar avisos e lembretes pelo WhatsApp e por e-mail, permitir que os clientes aprovem conteúdos e registrar as respostas a esses avisos. Não vendemos dados e não os usamos para publicidade de terceiros.</p>

      <h2 style={S.h}>4. WhatsApp</h2>
      <p style={S.p}>Os avisos são enviados pela API oficial do WhatsApp Business (Meta), apenas para quem nos informou o próprio número. As respostas e os toques nos botões ficam registrados no Aprova para marcar o que foi feito. Para não receber mais mensagens, basta responder &quot;parar&quot; ou pedir à Aguiar&amp;Co.</p>

      <h2 style={S.h}>5. Com quem compartilhamos</h2>
      <p style={S.p}>Somente com os serviços necessários para a plataforma funcionar: Supabase (banco de dados), Vercel (hospedagem), Meta/WhatsApp (mensagens) e Google (e-mail e agenda). Esses fornecedores tratam os dados apenas para prestar o serviço.</p>

      <h2 style={S.h}>6. Por quanto tempo guardamos</h2>
      <p style={S.p}>Enquanto durar a relação de trabalho ou o contrato com o cliente, e depois pelo prazo exigido por lei. Você pode pedir a exclusão antes disso, quando não houver obrigação legal de manter.</p>

      <h2 style={S.h}>7. Seus direitos</h2>
      <p style={S.p}>Você pode pedir acesso, correção, exclusão ou portabilidade dos seus dados, e revogar o consentimento para receber mensagens, a qualquer momento.</p>

      <h2 style={S.h}>8. Exclusão de dados</h2>
      <p style={S.p}>Para excluir seus dados, envie o pedido pelo WhatsApp da Aguiar&amp;Co (+55 11 94665-9589) ou fale com a sua estrategista. Confirmamos a exclusão em até 15 dias.</p>

      <h2 style={S.h}>9. Contato</h2>
      <p style={S.p}>Aguiar&amp;Co. WhatsApp +55 11 94665-9589.</p>
    </main>
  );
}
