'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { uploadFile } from '@/lib/upload';
import { initials } from '@/lib/format';
import { Modal, useUI } from '@/components/ui';
import { Icon } from '@/components/icon';

/** Fotos da equipe: id da pessoa → link da foto. */
const FotosCtx = createContext<Record<string, string>>({});
export function FotosProvider({ fotos, children }: { fotos: Record<string, string>; children: ReactNode }) {
  return <FotosCtx.Provider value={fotos}>{children}</FotosCtx.Provider>;
}
export const useFotos = () => useContext(FotosCtx);

/** Bolinha da pessoa: a foto, ou as iniciais (letra) quando ainda não tem foto. */
export function Avatar({ id, name, className = 'avatar', letras = 2 }: { id?: string | null; name: string; className?: string; letras?: 1 | 2 }) {
  const foto = useFotos()[id ?? ''];
  const txt = letras === 1 ? (name.trim()[0] ?? '?').toUpperCase() : initials(name);
  return (
    <span className={`${className}${foto ? ' com-foto' : ''}`} title={name}>
      {foto ? <img src={foto} alt={name} loading="lazy" /> : txt}
    </span>
  );
}

/** Recorta no centro (quadrado) e diminui para 320px: a foto fica leve. */
async function quadrada(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => err(new Error('Não deu para abrir essa imagem.')); i.src = url; });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = 320;
    c.getContext('2d')!.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 320, 320);
    return await new Promise<Blob>((ok, err) => c.toBlob((b) => (b ? ok(b) : err(new Error('Não deu para preparar a foto.'))), 'image/jpeg', 0.88));
  } finally { URL.revokeObjectURL(url); }
}

const ADIADO = 'aprova-foto-depois';

/**
 * Pede a foto: abre sozinho para quem ainda não tem (uma vez por visita, até colocar),
 * e também ao clicar na bolinha do topo (para trocar).
 */
export function FotoPerfil({ id, name, temFoto, viewing, pausado = false }: { id: string; name: string; temFoto: boolean; viewing: boolean; /** outro tutorial aberto: pede a foto depois */ pausado?: boolean }) {
  const router = useRouter();
  const { toast } = useUI();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (temFoto || viewing || pausado) return;
    try { if (sessionStorage.getItem(ADIADO)) return; } catch { /* noop */ }
    const t = setTimeout(() => setOpen(true), 600);
    return () => clearTimeout(t);
  }, [temFoto, viewing, pausado]);

  function fechar() {
    if (!temFoto) { try { sessionStorage.setItem(ADIADO, '1'); } catch { /* noop */ } }
    setOpen(false);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null); setBlob(null);
  }

  async function escolher(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('Escolha uma imagem (JPG ou PNG).', 'err');
    try {
      const b = await quadrada(f);
      if (preview) URL.revokeObjectURL(preview);
      setBlob(b); setPreview(URL.createObjectURL(b));
    } catch (e) { toast((e as Error).message, 'err'); }
  }

  async function salvar() {
    if (!blob) return;
    setBusy(true);
    try {
      const file = new File([blob], 'foto.jpg', { type: 'image/jpeg' });
      const url = await uploadFile(`equipe/${id}/${Date.now()}.jpg`, file);
      const { error } = await createClient().from('profiles').update({ avatar_url: url }).eq('id', id);
      if (error) throw new Error(error.message);
      toast('Foto salva!');
      setOpen(false); setPreview(null); setBlob(null);
      router.refresh();
    } catch (e) {
      toast(`Não foi possível salvar: ${(e as Error).message}`, 'err');
    } finally { setBusy(false); }
  }

  return (
    <>
      <button type="button" className="avatar-btn" onClick={() => !viewing && setOpen(true)} title={viewing ? name : 'Trocar a minha foto'} aria-label={viewing ? name : 'Trocar a minha foto'}>
        <Avatar id={id} name={name} />
      </button>
      {/* fora do topo: o desfoque da barra prende a janela lá em cima (no celular só apareciam os botões) */}
      {open && createPortal(
        <Modal title={temFoto ? 'Trocar a sua foto' : <>Coloque a sua <b>foto</b></>} onClose={fechar}
          foot={<>
            <button className="btn line" onClick={fechar} disabled={busy}>{temFoto ? 'Cancelar' : 'Agora não'}</button>
            <button className="btn" onClick={salvar} disabled={!blob || busy}>{busy ? 'Salvando…' : 'Salvar foto'}</button>
          </>}>
          <div style={{ display: 'grid', gap: 14, justifyItems: 'center', textAlign: 'center' }}>
            <p className="muted" style={{ margin: 0 }}>
              {temFoto ? 'Escolha uma nova foto.' : <>Oi, {name.split(' ')[0]}! Agora as demandas mostram a foto de quem vai fazer. Escolha uma foto sua, de preferência com o rosto bem visível.</>}
            </p>
            <div className="foto-prev">
              {preview ? <img src={preview} alt="Prévia da foto" /> : <Avatar id={temFoto ? id : null} name={name} className="foto-vazia" />}
            </div>
            <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = ''; }} />
            <button className="btn line sm" onClick={() => input.current?.click()} disabled={busy}><Icon name="upload" />{preview ? 'Escolher outra' : 'Escolher foto'}</button>
          </div>
        </Modal>,
        document.body,
      )}
    </>
  );
}
