import type { Session } from '@supabase/supabase-js';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

const Contexte = createContext<{ session: Session | null; pret: boolean }>({ session: null, pret: false });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<{ session: Session | null; pret: boolean }>({ session: null, pret: false });
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEtat({ session: data.session, pret: true }));
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setEtat({ session, pret: true }));
    return () => data.subscription.unsubscribe();
  }, []);
  return <Contexte value={etat}>{children}</Contexte>;
}

export const useSession = () => use(Contexte);
/** Identifiant de l'utilisateur connecté (les pages protégées ne s'affichent que connecté). */
export const useMoi = () => use(Contexte).session?.user.id ?? '';
