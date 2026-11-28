import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const cle = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configure = Boolean(url && cle);

export const supabase = createClient(url || 'http://localhost:54321', cle || 'cle-absente', {
  auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' },
});

/** Appelle une fonction de la base et lève une erreur lisible en cas d'échec. */
export async function rpc<T = unknown>(nom: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(nom, args);
  if (error) throw error;
  return data as T;
}
