/** Notifications push de ce navigateur (rappels de paiement, confirmations…), même site fermé. */
import { supabase } from './supabase';

/** Clé publique VAPID (publique par nature ; la clé privée reste côté serveur). */
const CLE_VAPID = 'BDewRNl7xJRflkQabELKJ8sKfGXsVupbuJRCnNbLgaEh7dBDDeqxMkIGCXSnk7b3e3bkJJuOy7P9jOngozegqoE';

export type EtatPush = 'indisponible' | 'refuse' | 'inactif' | 'actif';

export const pushPossible = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function enregistrerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

function versOctets(base64: string): Uint8Array<ArrayBuffer> {
  const b = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const brut = atob(b);
  const sortie = new Uint8Array(new ArrayBuffer(brut.length));
  for (let i = 0; i < brut.length; i++) sortie[i] = brut.charCodeAt(i);
  return sortie;
}

async function inscrire(abo: PushSubscription) {
  const j = abo.toJSON();
  const { error } = await supabase.rpc('inscrire_appareil', { point: abo.endpoint, cle: j.keys?.p256dh ?? '', secret: j.keys?.auth ?? '' });
  if (error) throw error;
}

export async function etatPush(): Promise<EtatPush> {
  if (!pushPossible()) return 'indisponible';
  if (Notification.permission === 'denied') return 'refuse';
  const abo = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  return abo && Notification.permission === 'granted' ? 'actif' : 'inactif';
}

/** Demande la permission puis inscrit ce navigateur. Renvoie l'état obtenu. */
export async function activerPush(): Promise<EtatPush> {
  if (!pushPossible()) return 'indisponible';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'refuse' : 'inactif';
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'));
  await navigator.serviceWorker.ready;
  const abo = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: versOctets(CLE_VAPID) }));
  await inscrire(abo);
  return 'actif';
}

export async function desactiverPush(): Promise<void> {
  const abo = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!abo) return;
  await supabase.rpc('retirer_appareil', { point: abo.endpoint });
  await abo.unsubscribe();
}

/** Navigateur déjà inscrit : le rattacher au compte connecté (changement de compte). */
export async function resynchroniserPush(): Promise<void> {
  if (!pushPossible() || Notification.permission !== 'granted') return;
  const abo = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (abo) await inscrire(abo).catch(() => {});
}
