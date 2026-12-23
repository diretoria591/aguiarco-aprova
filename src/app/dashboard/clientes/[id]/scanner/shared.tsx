'use client';

import { useEffect, useMemo, useState } from 'react';
import { safePath, uploadFile } from '@/lib/upload';
import { isVideoName, type ScanFile } from '@/lib/scanner';
import { Icon } from '@/components/icon';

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
  // post Reels/vídeo: se o Google não entregou o arquivo ao servidor (bloqueio temporário, arquivo grande…),
  // entra pelo player do Drive do mesmo jeito
  if (ehVideo && !res.ok) return driveVideo(m.id);
  if (isVideo(m) && (!res.ok && (data.code === 'too_big' || data.code === 'fail' || res.status >= 500 || !data.error))) return driveVideo(m.id);
  if (!res.ok) throw new Error(`${m.name}: ${data.error || 'falha ao baixar do Drive.'}`);
  return data as { url: string; path: string; type: string; name: string };
}
