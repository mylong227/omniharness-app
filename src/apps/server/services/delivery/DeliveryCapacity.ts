import { AppText } from '../../../i18n/AppText.ts';
/** Shared admission control. Aborted waiters never consume a slot. */
export class DeliveryCapacity {
  private active = 0;
  private readonly waiting = new Set<() => void>();

  public constructor(private readonly limit: number) {}
  public snapshot(): { active: number; limit: number } { return { active: this.active, limit: this.limit }; }

  public async use<T>(signal: AbortSignal, action: () => Promise<T>): Promise<T> {
    while (this.active >= this.limit) {
      await new Promise<void>((resolve, reject) => {
        const wake = (): void => { cleanup(); resolve(); };
        const abort = (): void => { cleanup(); reject(new Error(AppText.t('已取消'))); };
        const cleanup = (): void => { this.waiting.delete(wake); signal.removeEventListener('abort', abort); };
        this.waiting.add(wake);
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) abort();
      });
    }
    signal.throwIfAborted();
    this.active++;
    try { return await action(); }
    finally { this.active--; for (const wake of [...this.waiting]) wake(); }
  }
}
