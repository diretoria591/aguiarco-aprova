import type { Metadata } from 'next';
import { Wordmark } from '@/components/ui';
import { ConfigWarning } from '@/components/config-warning';
import { EDICOES_TOKEN_RE, edicoesSupabase, type EdicoesData } from '@/lib/edicoes';
import { EdicoesView } from './edicoes-view';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Minhas edições', robots: { index: false, follow: false } };

function Invalid() {
  return (
    <div className="invalid">
      <div>
        <Wordmark style={{ fontSize: 26 }} />
        <h2 style={{ margin: '26px 0 8px' }}>Link <b>indisponível</b></h2>
        <p className="muted">Link inválido. Peça um novo para a equipe da Aguiar&amp;Co.</p>
      </div>
    </div>
  );
}

export default async function EdicoesPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!EDICOES_TOKEN_RE.test(token)) return <Invalid />;
  let supabase;
  try {
    supabase = edicoesSupabase();
  } catch (e) {
    return <ConfigWarning message={(e as Error).message} />;
  }
  const { data, error } = await supabase.rpc('editora_get', { p_token: token });
  if (error || !data) return <Invalid />;
  return <EdicoesView token={token} initial={data as EdicoesData} />;
}
