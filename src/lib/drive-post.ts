import 'server-only';
import convert from 'heic-convert';
import { MEDIA_BUCKET } from '@/lib/supabase/env';
import { MAX_UPLOAD_MB } from '@/lib/constants';
import { downloadDriveFile, listFolder } from '@/lib/drive';
import type { createClient } from '@/lib/supabase/server';

type Supa = Awaited<ReturnType<typeof createClient>>;

/** Pasta ou arquivo do Google Drive (não Docs). */
export function driveRefDe(url: string): { pasta: string } | { arquivo: string } | null {
  const pasta = url.match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,})/);
  if (pasta) return { pasta: pasta[1] };
  const arq = url.match(/drive\.google\.com\/file\/d\/([\w-]{10,})/) ?? url.match(/drive\.google\.com\/(?:open|uc)\?(?:.*&)?id=([\w-]{10,})/);
  return arq ? { arquivo: arq[1] } : null;
}

export type ArquivoArte = { buf: Uint8Array; name: string; type: string; ext: string };

/** Baixa toda a arte (pasta ou arquivo) antes de criar qualquer coisa: se algum falhar, nada fica pela metade. */
export async function baixarArte(url: string, manual = 'Use “Enviar manualmente”.'): Promise<{ ok: true; arquivos: ArquivoArte[] } | { ok: false; error: string }> {
  const ref = driveRefDe(url);
  if (!ref) return { ok: false, error: `O link da arte não é do Google Drive (Canva precisa baixar). ${manual}` };
  const ids = 'pasta' in ref ? (await listFolder(ref.pasta)).map((f) => f.id) : [ref.arquivo];
  if (!ids.length) return { ok: false, error: 'A pasta da arte está vazia ou não está aberta para quem tem o link.' };
  if (ids.length > 20) return { ok: false, error: `A pasta tem arquivos demais (mais de 20). ${manual}` };
  const arquivos: ArquivoArte[] = [];
  for (const fid of ids) {
    const f = await downloadDriveFile(fid, MAX_UPLOAD_MB * 1024 * 1024);
    let { buf, name, type } = f;
    let ext = f.ext || type.split('/')[1] || 'bin';
    if (/^image\/hei[cf]$/.test(type) || ext === 'heic' || ext === 'heif') {
      buf = new Uint8Array(await convert({ buffer: buf, format: 'JPEG', quality: 0.9 }));
      type = 'image/jpeg'; ext = 'jpg'; name = name.replace(/\.(heic|heif)$/i, '.jpg');
    }
    if (!/^(image|video)\//.test(type)) return { ok: false, error: `“${name}” não é foto nem vídeo. ${manual}` };
    arquivos.push({ buf, name, type, ext: ext.toLowerCase() });
  }
  return { ok: true, arquivos };
}

/** Cria o post com as mídias no link de aprovação do cliente (desfaz tudo se o upload falhar). */
export async function criarPostComArte(supabase: Supa, input: {
  clientId: string; title: string; format: string; caption: string; date: string | null; createdBy: string; recado?: string; arquivos: ArquivoArte[];
}): Promise<string> {
  let format = input.format;
  if (input.arquivos.length > 1 && !['carrossel', 'stories', 'destaque'].includes(format)) format = 'carrossel';
  const recado = (input.recado ?? '').trim().slice(0, 1000);
  const { data: post, error } = await supabase.from('posts').insert({
    client_id: input.clientId, title: input.title.slice(0, 200), format, caption: input.caption, scheduled_date: input.date, created_by: input.createdBy,
    ...(recado ? { recado_cliente: recado } : {}),
  }).select('id').single();
  if (error) throw error;
  const paths: string[] = [];
  try {
    const rows = [];
    for (const [i, f] of input.arquivos.entries()) {
      const path = `posts/${post.id}/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}.${f.ext}`;
      const { error: e1 } = await supabase.storage.from(MEDIA_BUCKET).upload(path, f.buf, { contentType: f.type, cacheControl: '31536000', upsert: false });
      if (e1) throw new Error(`Não consegui guardar “${f.name}”: ${e1.message}`);
      paths.push(path);
      rows.push({ post_id: post.id, file_url: supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl, storage_path: path, file_type: f.type, file_name: f.name.slice(0, 500), order_index: i });
    }
    const { error: e2 } = await supabase.from('post_media').insert(rows);
    if (e2) throw e2;
  } catch (e) {
    if (paths.length) await supabase.storage.from(MEDIA_BUCKET).remove(paths).catch(() => {});
    await supabase.from('posts').delete().eq('id', post.id);
    throw e;
  }
  return post.id as string;
}
