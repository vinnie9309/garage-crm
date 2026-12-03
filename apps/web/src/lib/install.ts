/** How this browser can install the app: our own prompt, iOS instructions, or not at all. */
export type InstallWay = 'prompt' | 'ios' | null;

/** Picks the install route from what the browser offers. */
export function installWay({ installed, ios, hasPrompt }: { installed: boolean; ios: boolean; hasPrompt: boolean }): InstallWay {
  if (installed) return null;
  if (hasPrompt) return 'prompt';
  return ios ? 'ios' : null;
}
