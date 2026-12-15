import { NextResponse, type NextRequest } from 'next/server';
import { currentViewer } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Repassa a capa de um post para o PDF do relatório. Capas de fora (ex.: Aprova Job, no CloudFront)
 * não liberam o navegador para copiar a imagem, e sairiam em branco no PDF. Só para a equipe logada,
 * só https e só imagens.
 */
export async function GET(req: NextRequest) {
  if (!(await currentViewer())) return NextResponse.json({ error: 'Faça login de novo.' }, { status: 401 });

  let url: URL;
  try { url = new URL(req.nextUrl.searchParams.get('u') ?? ''); } catch { return NextResponse.json({ error: 'Link inválido.' }, { status: 400 }); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')
    || /^[\d.]+$/.test(host) || host.includes(':')) {
    return NextResponse.json({ error: 'Link não permitido.' }, { status: 400 });
  }

  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000), cache: 'no-store' }).catch(() => null);
  if (!res?.ok) return NextResponse.json({ error: 'Imagem não encontrada.' }, { status: 502 });
  const type = res.headers.get('content-type') ?? '';
  if (!type.startsWith('image/')) return NextResponse.json({ error: 'Não é uma imagem.' }, { status: 415 });
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) return NextResponse.json({ error: 'Imagem grande demais.' }, { status: 413 });

  return new NextResponse(buf, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600' } });
}
