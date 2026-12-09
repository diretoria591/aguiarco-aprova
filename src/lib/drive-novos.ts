import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { listFolderEntries } from './drive';
import { driveRef } from './scanner';

/*
 * Vídeos novos numa pasta pública do Drive (com todas as subpastas).
 * O Aprova guarda o que já viu (drive_vistos) e, a cada conferida, devolve só o que apareceu depois.
 */

export type VideoDrive = { id: string; nome: string; caminho: string; pastaId: string; editado: boolean };
export type Conferida =
  | { ok: false }
  /** primeira: ainda não tinha nada guardado (a pasta toda vira o ponto de partida) */
  | { ok: true; primeira: boolean; novos: VideoDrive[]; total: number };

const VIDEO = /\.(mp4|mov|m4v|avi|webm|mkv|mts|3gp)$/i;
/** limite de subpastas por conferida (hoje a pasta do Espaço Hi tem ~215) */
const MAX_PASTAS = 800;

/** Todos os vídeos da pasta e das subpastas, lendo várias pastas ao mesmo tempo. null = a pasta não abriu. */
export async function videosDaPasta(folderId: string): Promise<VideoDrive[] | null> {
  const raiz = await listFolderEntries(folderId);
  if (!raiz) return null;
  const out: VideoDrive[] = [];
  let fila: { id: string; caminho: string; entries?: { id: string; name: string; folder: boolean }[] }[] = [{ id: folderId, caminho: '', entries: raiz.entries }];
  let lidas = 0;
  while (fila.length && lidas < MAX_PASTAS) {
    const lote = fila.splice(0, 8);
    const lidos = await Promise.all(lote.map(async (p) => ({ ...p, entries: p.entries ?? (await listFolderEntries(p.id).catch(() => null))?.entries ?? [] })));
    lidas += lote.length;
    for (const p of lidos) {
      for (const e of p.entries) {
        const caminho = p.caminho ? `${p.caminho} / ${e.name}` : e.name;
        if (e.folder) fila.push({ id: e.id, caminho });
        else if (VIDEO.test(e.name)) out.push({ id: e.id, nome: e.name, caminho: p.caminho, pastaId: p.id, editado: /editad/i.test(caminho) });
      }
    }
  }
  return out;
}

/** Confere a pasta: devolve os vídeos que não estavam lá na última vez e já marca como vistos. `pasta`: de qual cliente (cada um começa do zero). */
export async function conferirPasta(supabase: SupabaseClient, rotinaId: string, driveUrl: string, pasta = ''): Promise<Conferida> {
  const ref = driveRef(driveUrl);
  if (!ref?.folder) return { ok: false };
  const videos = await videosDaPasta(ref.id).catch(() => null);
  if (!videos) return { ok: false };
  const { data, error } = await supabase.from('drive_vistos').select('file_id').eq('rotina_id', rotinaId).eq('pasta', pasta);
  if (error) return { ok: false };
  const vistos = new Set((data ?? []).map((r) => r.file_id as string));
  const primeira = vistos.size === 0;
  const novos = videos.filter((v) => !vistos.has(v.id));
  for (let i = 0; i < novos.length; i += 500) {
    await supabase.from('drive_vistos').upsert(
      novos.slice(i, i + 500).map((v) => ({ rotina_id: rotinaId, pasta, file_id: v.id, nome: v.nome.slice(0, 300), caminho: v.caminho.slice(0, 500) })),
      { onConflict: 'rotina_id,pasta,file_id', ignoreDuplicates: true },
    );
  }
  return { ok: true, primeira, novos: primeira ? [] : novos, total: videos.length };
}

const linkArquivo = (id: string) => `https://drive.google.com/file/d/${id}/view`;
const linkPasta = (id: string) => `https://drive.google.com/drive/folders/${id}`;

/** Texto da lista de vídeos novos para a demanda: editados um por um; brutos agrupados por pasta. */
export function textoNovos(novos: VideoDrive[]): string {
  const editados = novos.filter((v) => v.editado);
  const brutos = novos.filter((v) => !v.editado);
  const partes: string[] = [];
  if (editados.length) {
    const l = editados.slice(0, 40).map((v) => `• ${v.caminho ? `${v.caminho} / ` : ''}${v.nome}: ${linkArquivo(v.id)}`);
    if (editados.length > 40) l.push(`• … e mais ${editados.length - 40}`);
    partes.push(`Vídeos editados novos (${editados.length}):\n${l.join('\n')}`);
  }
  if (brutos.length) {
    const porPasta = new Map<string, { caminho: string; n: number }>();
    for (const v of brutos) {
      const p = porPasta.get(v.pastaId) ?? { caminho: v.caminho || 'Pasta principal', n: 0 };
      p.n++;
      porPasta.set(v.pastaId, p);
    }
    const l = [...porPasta.entries()].slice(0, 30).map(([id, p]) => `• ${p.caminho} (${p.n} vídeo${p.n > 1 ? 's' : ''}): ${linkPasta(id)}`);
    if (porPasta.size > 30) l.push(`• … e mais ${porPasta.size - 30} pastas`);
    partes.push(`Material bruto novo (${brutos.length} vídeo${brutos.length > 1 ? 's' : ''}):\n${l.join('\n')}`);
  }
  return partes.join('\n\n');
}
