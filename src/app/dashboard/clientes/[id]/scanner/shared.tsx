'use client';

import { useEffect, useMemo, useState } from 'react';
import { safePath, uploadFile } from '@/lib/upload';
import { isVideoName, type ScanFile } from '@/lib/scanner';
import { Icon } from '@/components/icon';
import { MAX_UPLOAD_MB } from '@/lib/constants';

/** Arquivo de um post no scanner: do Drive ou escolhido no aparelho. */
export type Media = { src: 'drive'; id: string; name: string } | { src: 'local'; file: File; name: string };

export const fromScan = (f: ScanFile): Media => ({ src: 'drive', id: f.id, name: f.name });
export const isVideo = (m: Media) => (m.src === 'local' ? m.file.type.startsWith('video/') : isVideoName(m.name));

export function Thumb({ m, className = 'sc-thumb' }: { m: Media | null; className?: string }) {
  const local = m?.src === 'local' && m.file.type.startsWith('image/') ? m.file : null;
  const url = useMemo(() => (local ? URL.createObjectURL(local) : null), [local]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const [broken, setBroken] = useState(false);
  const src = url ?? (m?.src === 'drive' ? `https://drive.google.com/thumbnail?id=${m.id}&sz=w320` : null);
  return (
    <div className={className}>
      <Icon name={!m ? 'text' : isVideo(m) ? 'video' : 'image'} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && !broken && <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
    </div>
  );
}

/** Guarda um arquivo no Storage do Aprova (do Drive, pelo servidor; do aparelho, direto). */
/**
 * Vídeo do Drive maior que o limite do Aprova (50 MB): em vez de copiar, entra como vídeo do Drive,
 * que o cliente assiste dentro do Aprova (o arquivo já está aberto para quem tem o link).
 */
const driveVideo = (id: string) => ({
  url: `https://drive.google.com/file/d/${id}/preview`, path: null, type: 'embed/drive', name: `https://drive.google.com/file/d/${id}/view`,
});

/** Descobre o tipo do arquivo pelos primeiros bytes (o Drive manda tudo como "octet-stream"). */
function tipoPelosBytes(b: Uint8Array): { type: string; ext: string } | null {
  const txt = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0xff && b[1] === 0xd8) return { type: 'image/jpeg', ext: 'jpg' };
  if (b[0] === 0x89 && txt(1, 3) === 'PNG') return { type: 'image/png', ext: 'png' };
  if (txt(0, 4) === 'RIFF' && txt(8, 4) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  if (txt(0, 3) === 'GIF') return { type: 'image/gif', ext: 'gif' };
  if (txt(0, 4) === '%PDF') return { type: 'application/pdf', ext: 'pdf' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { type: 'video/webm', ext: 'webm' };
  if (txt(4, 4) === 'ftyp') {
    const brand = txt(8, 4);
    if (/^(heic|heix|hevc|mif1|msf1|avif)$/.test(brand)) return null; // HEIC: só o servidor converte
    return brand === 'qt  ' ? { type: 'video/quicktime', ext: 'mov' } : { type: 'video/mp4', ext: 'mp4' };
  }
  return null;
}

/** Baixa o arquivo do Drive pelo navegador (o Drive libera isso para arquivo aberto) e guarda no Aprova. */
async function baixarPeloAparelho(postId: string, id: string, index: number, video: boolean) {
  const res = await fetch(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`, { credentials: 'omit' });
  if (!res.ok || /text\/html/i.test(res.headers.get('content-type') ?? '')) return null;
  const len = Number(res.headers.get('content-length') || 0);
  if (video && len > MAX_UPLOAD_MB * 1024 * 1024) { res.body?.cancel().catch(() => {}); return driveVideo(id); }
  const buf = new Uint8Array(await res.arrayBuffer());
  const t = tipoPelosBytes(buf);
  if (!t) return null;
  if (buf.byteLength > MAX_UPLOAD_MB * 1024 * 1024) return t.type.startsWith('video/') ? driveVideo(id) : null;
  const file = new File([buf], `drive-${id.slice(0, 8)}.${t.ext}`, { type: t.type });
  const path = safePath(`posts/${postId}`, file, index);
  const url = await uploadFile(path, file);
  return { url, path, type: t.type, name: file.name };
}

export async function storeMedia(postId: string, m: Media, index: number, ehVideo = false): Promise<{ url: string; path: string | null; type: string; name: string }> {
  if (m.src === 'local') {
    const path = safePath(`posts/${postId}`, m.file, index);
    const fileUrl = await uploadFile(path, m.file);
    return { url: fileUrl, path, type: m.file.type, name: m.file.name };
  }
  const res = await fetch('/api/scanner/arquivo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ postId, driveId: m.id, index }) });
  const data = await res.json().catch(() => ({}));
  // vídeo grande ou que não deu para copiar: entra pelo player do Drive (o arquivo está aberto para quem tem o link)
  // ehVideo: o post é Reels/vídeo (o doc pode trazer só o link, sem o nome .mp4)
  if ((isVideo(m) || ehVideo) && (!res.ok && (data.code === 'too_big' || data.code === 'fail' || res.status >= 500 || !data.error))) return driveVideo(m.id);
  if (!res.ok) {
    // o Google às vezes recusa o servidor do Aprova; o seu aparelho tenta baixar direto do Drive.
    // Se o arquivo estiver fechado de verdade, isto também falha e o aviso de sempre continua.
    const peloAparelho = await baixarPeloAparelho(postId, m.id, index, isVideo(m) || ehVideo).catch(() => null);
    if (peloAparelho) return peloAparelho;
    throw new Error(`${m.name}: ${data.error || 'falha ao baixar do Drive.'}`);
  }
  return data as { url: string; path: string; type: string; name: string };
}
