// Envoi des notifications push de Zunga (Web Push / VAPID), appelée par la base (pg_net).
// Secrets : ZUNGA_PUSH_SECRET, VAPID_PUBLIC, VAPID_PRIVATE ; SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY fournis par Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
import webpush from 'npm:web-push@3.6.7';

webpush.setVapidDetails('https://zunga-goma.vercel.app', Deno.env.get('VAPID_PUBLIC')!, Deno.env.get('VAPID_PRIVATE')!);
const base = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

interface Demande { destinataires: string[]; titre: string; texte: string; lien: string }

Deno.serve(async (req) => {
  if (req.method !== 'POST' || req.headers.get('x-zunga-secret') !== Deno.env.get('ZUNGA_PUSH_SECRET'))
    return new Response('interdit', { status: 403 });
  const d = (await req.json()) as Demande;
  if (!Array.isArray(d.destinataires) || !d.destinataires.length) return Response.json({ envoyes: 0 });

  const { data: appareils, error } = await base.from('appareils_push').select('endpoint, p256dh, auth').in('utilisateur', d.destinataires);
  if (error) return new Response(error.message, { status: 500 });

  const contenu = JSON.stringify({ titre: d.titre, texte: d.texte, lien: d.lien });
  let envoyes = 0;
  const perimes: string[] = [];
  const erreurs: string[] = [];
  await Promise.all((appareils ?? []).map(async (a) => {
    try {
      await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, contenu, { TTL: 86400, urgency: 'high' });
      envoyes++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) perimes.push(a.endpoint); // navigateur désinscrit
      else erreurs.push(`${code ?? '?'} ${(e as Error).message}`.slice(0, 200));
    }
  }));
  if (perimes.length) await base.from('appareils_push').delete().in('endpoint', perimes);
  if (erreurs.length) console.error('push', erreurs);
  return Response.json({ envoyes, perimes: perimes.length, erreurs });
});
