const allowedHosts = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com"]);
export function validPushEndpoint(endpoint: string) {
  if (endpoint.length > 2048) return false;
  try {
    const url = new URL(endpoint);
    const host = url.hostname;
    const allowed = allowedHosts.has(host)
      || host.endsWith(".push.apple.com")
      || host.endsWith(".notify.windows.com");
    return allowed && url.protocol === "https:" && !url.port && !url.username && !url.password
      && !url.hash && !url.search && /^\/[A-Za-z0-9_/.:%~-]{12,}$/.test(url.pathname)
      && !url.pathname.includes("..") && !/%(?:2e|2f|5c)/i.test(url.pathname);
  } catch { return false; }
}

export function validPushKeys(p256dh: string, auth: string) {
  return /^B[A-Za-z0-9_-]{86}$/.test(p256dh) && /^[A-Za-z0-9_-]{22}$/.test(auth);
}