import { useSyncExternalStore } from 'react';

/**
 * Installing CaRM as an app. Chrome, Edge and Samsung Internet hand us an
 * install prompt we can show from our own button; Safari on iPhone and iPad
 * has none, so there we can only explain "Share → Add to Home Screen".
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // no browser banner; the menu item offers it instead
  deferred = e as BeforeInstallPromptEvent;
  notify();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  notify();
});

const installed =
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/** How this browser can install the app: our own prompt, iOS instructions, or not at all. */
export type InstallWay = 'prompt' | 'ios' | null;

function way(): InstallWay {
  if (installed) return null;
  if (deferred) return 'prompt';
  return ios ? 'ios' : null;
}

export function useInstall() {
  const installWay = useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, way);

  async function prompt() {
    if (!deferred) return;
    await deferred.prompt();
    deferred = null; // a prompt can be shown once; the browser sends a new one if it was dismissed
    notify();
  }

  return { installWay, prompt };
}
