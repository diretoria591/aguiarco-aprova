'use client';

import { useState } from 'react';
import { MediaModal, Thumb } from '@/components/admin/alteracoes-ui';
import type { PostMedia } from '@/lib/types';

/** Miniaturas numeradas do conteúdo; clicar abre em tela grande. */
export function PostArquivos({ items, title }: { items: PostMedia[]; title: string }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {items.map((m, i) => <Thumb key={m.id} m={m} tag={items.length > 1 ? String(i + 1) : undefined} onOpen={() => setOpen(i)} />)}
      </div>
      {open !== null && <MediaModal items={items} start={open} title={title} onClose={() => setOpen(null)} />}
    </>
  );
}
