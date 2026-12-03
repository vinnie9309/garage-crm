import { create } from 'zustand';
import { installWay, type InstallWay } from '../lib/install';

/**
 * Installing CaRM as an app. Chrome, Edge and Samsung Internet hand us an
 * install prompt we can show from our own button; Safari on iPhone and iPad
 * has none, so there we can only explain "Share → Add to Home Screen".
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

const installed =
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

let deferred: BeforeInstallPromptEvent | null = null;

export const useInstallStore = create<{ way: InstallWay }>(() => ({ way: installWay({ installed, ios, hasPrompt: false }) }));

function setPrompt(event: BeforeInstallPromptEvent | null) {
  deferred = event;
  useInstallStore.setState({ way: installWay({ installed, ios, hasPrompt: event !== null }) });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // no browser banner; the menu item offers it instead
  setPrompt(e as BeforeInstallPromptEvent);
});
window.addEventListener('appinstalled', () => setPrompt(null));

/** Shows the browser's install prompt. It can be shown once; the browser sends a new one if it was dismissed. */
export async function promptInstall() {
  if (!deferred) return;
  await deferred.prompt();
  setPrompt(null);
}
