/**
 * Guarded PWA service-worker registration.
 * Never registers in dev, Lovable preview, or iframed contexts.
 * Unregisters any stale /sw.js before returning in refused contexts.
 */

const SW_PATH = "/sw.js";

function shouldRegister(): boolean {
  if (typeof window === "undefined") return false;
  if (!("serviceWorker" in navigator)) return false;
  if (!import.meta.env.PROD) return false;
  if (window.self !== window.top) return false;

  const host = window.location.hostname;
  if (host.startsWith("id-preview--") || host.startsWith("preview--")) return false;
  if (host === "lovableproject.com" || host.endsWith(".lovableproject.com")) return false;
  if (host === "lovableproject-dev.com" || host.endsWith(".lovableproject-dev.com")) return false;
  if (host === "beta.lovable.dev" || host.endsWith(".beta.lovable.dev")) return false;
  if (window.location.search.includes("sw=off")) return false;

  return true;
}

async function unregisterStale(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    regs
      .filter((r) => r.scope.endsWith(SW_PATH) || r.scope.endsWith("/"))
      .map((r) => r.unregister()),
  );
}

export async function registerPWA(): Promise<void> {
  if (!shouldRegister()) {
    await unregisterStale();
    return;
  }

  try {
    const { registerSW } = await import("virtual:pwa-register");
    registerSW({
      immediate: true,
      onNeedRefresh() {
        // auto-update without prompting
        window.location.reload();
      },
      onOfflineReady() {
        // silently ready
      },
    });
  } catch {
    // virtual:pwa-register not available in non-PWA builds — ignore
  }
}
