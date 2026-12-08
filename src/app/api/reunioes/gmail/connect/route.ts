import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { currentViewer } from '@/lib/auth';
import { authUrl, googleConfigured } from '@/lib/gmail';

export const dynamic = 'force-dynamic';

const site = (req: NextRequest) => (process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin).replace(/\/$/, '');

/**
 * Cada pessoa conecta o próprio Gmail (só leitura) para o Aprova ler as anotações de reunião do Gemini.
 * Volta pelo mesmo endereço já autorizado no Google para os Projetos (state começa com "reuniao.").
 */
export async function GET(req: NextRequest) {
  const v = await currentViewer();
  if (!v) return NextResponse.redirect(`${site(req)}/login`);
  if (!googleConfigured()) return NextResponse.redirect(`${site(req)}/dashboard/reunioes?gmail=sem-config`);
  const state = `reuniao.${randomBytes(24).toString('hex')}`;
  const res = NextResponse.redirect(authUrl(`${site(req)}/api/projetos/gmail/callback`, state));
  res.cookies.set('aprova_gmail_state', state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/projetos/gmail', maxAge: 600 });
  return res;
}
