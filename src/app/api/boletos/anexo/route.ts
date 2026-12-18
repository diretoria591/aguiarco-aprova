import { NextResponse, type NextRequest } from 'next/server';
import { currentViewer } from '@/lib/auth';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { gmail } from '@/lib/gmail';
import { tokenGmail } from '@/lib/boletos-server';

export const dynamic = 'force-dynamic';

/** Abre o PDF da guia direto do Gmail da dona (nada fica guardado no Aprova). */
export async function GET(req: NextRequest) {
  const v = await currentViewer();
  if (!v?.real.owner) return NextResponse.json({ error: 'Só a dona.' }, { status: 403 });
  const id = req.nextUrl.searchParams.get('id') ?? '';
  const n = Number(req.nextUrl.searchParams.get('n') ?? '0');
  const supabase = await createClient();
  const { data: b } = await supabase.from('boletos').select('gmail_id, anexos').eq('id', id).eq('profile_id', v.real.id).maybeSingle();
  const anexo = ((b?.anexos ?? []) as { id: string; nome: string }[])[n];
  if (!b || !anexo) return NextResponse.json({ error: 'Boleto não encontrado.' }, { status: 404 });
  const admin = createAdminClient();
  const token = admin ? await tokenGmail(admin, v.real.id).catch(() => null) : null;
  if (!token) return NextResponse.json({ error: 'Gmail não conectado (Reuniões › Conectar Gmail).' }, { status: 409 });
  const r = await gmail<{ data: string }>(token, `messages/${b.gmail_id}/attachments/${anexo.id}`);
  const bytes = Buffer.from(r.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const pdf = /\.pdf$/i.test(anexo.nome);
  return new NextResponse(bytes, {
    headers: {
      'Content-Type': pdf ? 'application/pdf' : 'application/octet-stream',
      'Content-Disposition': `${pdf ? 'inline' : 'attachment'}; filename="${anexo.nome.replace(/[^\w.\- ]/g, '_')}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
