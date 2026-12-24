import type { ActivityLog } from './activity.js';

type Send = (url: URL, options: RequestInit) => Promise<Response>;

/**
 * The only way out of Aether. Nothing else may make a request.
 * It is Offline until told otherwise. Going Offline stops anything still running.
 */
export class NetworkGate {
  /** Exists only while Online. Every request made since going Online stops when it does. */
  private connection: AbortController | null = null;

  constructor(
    private readonly activity: ActivityLog,
    private readonly send: Send = (url, options) => fetch(url, options),
  ) {}

  get online(): boolean {
    return this.connection !== null;
  }

  setOnline(online: boolean): void {
    if (online === this.online) return;
    this.connection?.abort(new Error('Aether went Offline, so this was stopped.'));
    this.connection = online ? new AbortController() : null;
  }

  /** `reason` is shown to the owner in the activity list, such as "Checked prices". */
  async request(address: string, reason: string, options: Omit<RequestInit, 'redirect'> = {}): Promise<Response> {
    if (!this.connection) throw new Error('Aether is Offline, so it didn’t connect.');
    const url = new URL(address);
    if (url.protocol !== 'https:') throw new Error('Aether only makes secure connections.');
    const { signal } = this.connection;

    // Written down first, so a connection that can't be listed is never made.
    // Only the site is kept, because the rest of an address can hold a key.
    const finish = this.activity.start(reason, url.host);
    try {
      const response = await this.send(url, {
        ...options,
        signal: options.signal ? AbortSignal.any([signal, options.signal]) : signal,
        // Following a redirect would contact a site that isn't in the list.
        redirect: 'error',
      });
      finish(response.ok ? 'worked' : 'failed');
      return response;
    } catch (error) {
      finish('failed');
      throw error;
    }
  }
}
