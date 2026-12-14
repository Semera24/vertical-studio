// Export queue: one export runs at a time, the others wait in order. The run
// function is injected, so the queue logic is unit-tested without a browser.

export type QueueState = 'waiting' | 'running' | 'done' | 'failed' | 'canceled';

export interface QueueEntry<J, R> {
  id: number;
  job: J;
  state: QueueState;
  progress: number;
  result?: R;
  error?: string;
}

export type RunJob<J, R> = (job: J, signal: AbortSignal, onProgress: (fraction: number) => void) => Promise<R>;

export class ExportQueue<J, R> {
  private readonly entries: Array<QueueEntry<J, R>> = [];
  private readonly controllers = new Map<number, AbortController>();
  private readonly listeners = new Set<(entries: ReadonlyArray<QueueEntry<J, R>>) => void>();
  private readonly waiters = new Map<number, Array<(entry: QueueEntry<J, R>) => void>>();
  private nextId = 1;
  private running = false;

  constructor(private readonly run: RunJob<J, R>) {}

  /** Adds a job; it starts when every earlier job has finished. */
  add(job: J): number {
    const id = this.nextId++;
    this.entries.push({ id, job, state: 'waiting', progress: 0 });
    this.emit();
    void this.pump();
    return id;
  }

  /** Cancels a waiting job (removed from the line) or the running one (aborted). */
  cancel(id: number): boolean {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry) return false;
    if (entry.state === 'waiting') {
      this.finish(entry, 'canceled');
      return true;
    }
    if (entry.state === 'running') {
      this.controllers.get(id)?.abort();
      return true;
    }
    return false;
  }

  list(): ReadonlyArray<QueueEntry<J, R>> {
    return this.entries;
  }

  subscribe(listener: (entries: ReadonlyArray<QueueEntry<J, R>>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Resolves when the job leaves the queue (done, failed or canceled). */
  whenFinished(id: number): Promise<QueueEntry<J, R>> {
    const entry = this.entries.find((e) => e.id === id);
    if (entry && (entry.state === 'done' || entry.state === 'failed' || entry.state === 'canceled')) return Promise.resolve(entry);
    return new Promise((resolve) => {
      const list = this.waiters.get(id) ?? [];
      list.push(resolve);
      this.waiters.set(id, list);
    });
  }

  private emit(): void {
    for (const l of this.listeners) l(this.entries);
  }

  private finish(entry: QueueEntry<J, R>, state: QueueState): void {
    entry.state = state;
    this.emit();
    for (const w of this.waiters.get(entry.id) ?? []) w(entry);
    this.waiters.delete(entry.id);
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (let next = this.entries.find((e) => e.state === 'waiting'); next; next = this.entries.find((e) => e.state === 'waiting')) {
        const entry = next;
        const controller = new AbortController();
        this.controllers.set(entry.id, controller);
        entry.state = 'running';
        this.emit();
        try {
          entry.result = await this.run(entry.job, controller.signal, (fraction) => {
            entry.progress = Math.max(0, Math.min(1, fraction));
            this.emit();
          });
          entry.progress = 1;
          this.finish(entry, controller.signal.aborted ? 'canceled' : 'done');
        } catch (error) {
          entry.error = error instanceof Error ? error.message : String(error);
          this.finish(entry, controller.signal.aborted ? 'canceled' : 'failed');
        } finally {
          this.controllers.delete(entry.id);
        }
      }
    } finally {
      this.running = false;
    }
  }
}
