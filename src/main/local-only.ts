import { ART_SCHEME } from './library.js';

/**
 * The Aether window never connects to anything, even when Aether is Online: that is only done through the network gate.
 * Only its own files and pictures already on this PC may load, plus the local development server when one is running.
 */
export function isLocal(address: string, devUrl: string | null): boolean {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  if (url.protocol === 'file:') return url.host === '';
  if (url.protocol === `${ART_SCHEME}:` || url.protocol === 'data:' || url.protocol === 'devtools:') return true;
  if (!devUrl) return false;
  const dev = new URL(devUrl);
  return url.host === dev.host && (url.protocol === 'http:' || url.protocol === 'ws:');
}
