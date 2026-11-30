/**
 * After an update, a phone still running the app from before asks for page files the update replaced (each update's
 * files have new names): opening such a page failed and left it black (the owner's admin page, 30 November 2026).
 * Recognising that failure, the app loads itself as it is now, once (ErrorBoundary in src/app/_layout.tsx).
 */
import { Platform } from 'react-native';

const KEY = 'solfascores:reloaded-for-update';
/** A reload that didn't help (the file is really missing) isn't tried again for this long. */
const AGAIN_AFTER_MS = 60_000;

/** A page's file that couldn't be loaded (gone in an update, or the connection dropped while it loaded). */
export function isMissingAppFile(error: unknown): boolean {
  const message = String((error as { message?: unknown } | null)?.message ?? error ?? '');
  return /did not finish registering|Loading module|Failed to load bundle|async bundle loader|ChunkLoadError|Unexpected token '<'|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    message,
  );
}

/** Loads the app as it is now, unless that was just tried. Returns whether it reloads. */
export function reloadForUpdate(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    const last = Number(window.sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < AGAIN_AFTER_MS) return false;
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    // No session storage (a private window): reload anyway; at worst once more.
  }
  window.location.reload();
  return true;
}
