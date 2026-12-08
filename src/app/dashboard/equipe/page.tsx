import { requireSection } from '@/lib/auth';
import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import type { Profile } from '@/lib/types';
import { TeamView } from './team-view';

export const metadata: Metadata = { title: 'Equipe' };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  await requireSection('equipe');
  const supabase = await createClient();
  const [{ data }, { data: cls }] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at'),
    supabase.from('clients').select('id, name').order('name'),
  ]);
  return <TeamView team={(data ?? []) as Profile[]} clients={(cls ?? []) as { id: string; name: string }[]} canManage={!!process.env.SUPABASE_SERVICE_ROLE_KEY} />;
}
