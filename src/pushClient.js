export const pushPublicKey = import.meta.env.VITE_PUSH_PUBLIC_KEY || "";

export function supportsPush() {
  return window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}
function applicationKey(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}
async function readyRegistration() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) throw new Error("앱을 다시 열고 알림을 켜 주세요.");
  return registration;
}
export async function currentSubscription() {
  if (!supportsPush()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? await registration.pushManager.getSubscription() : null;
}
export async function enableSubscription(register) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("기기 설정에서 알림을 허용해 주세요.");
  const registration = await readyRegistration();
  const key = applicationKey(pushPublicKey);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && subscription.options.applicationServerKey &&
      !key.every((byte, index) => byte === new Uint8Array(subscription.options.applicationServerKey)[index])) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = subscription.toJSON();
  try { await register({ endpoint, p256dh: keys.p256dh, auth: keys.auth }); }
  catch {
    await subscription.unsubscribe().catch(() => false);
    throw new Error("이 기기를 알림 목록에 등록할 수 없어요. 다시 시도해 주세요.");
  }
  return subscription;
}
export async function disableSubscription(unregister) {
  const subscription = await currentSubscription();
  if (!subscription) return;
  try { await unregister({ endpoint: subscription.endpoint }); }
  finally { await subscription.unsubscribe(); }
}