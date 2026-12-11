import { documentError } from "./document-zip";

// A task holds its slot until its resources have actually been released.
export class DocumentQueue {
  private running = 0;
  private waiting: Array<() => void> = [];
  constructor(
    private readonly capacity = 1,
    private readonly backlog = 3,
    private readonly deadlineMs = 120_000,
  ) {}

  async run<T>(
    work: (signal: AbortSignal) => Promise<T>,
    caller?: AbortSignal,
  ): Promise<T> {
    const deadline = AbortSignal.timeout(this.deadlineMs);
    const signal = caller ? AbortSignal.any([caller, deadline]) : deadline;
    if (signal.aborted)
      throw documentError("Traitement du document interrompu.", 408);
    if (this.running >= this.capacity) {
      if (this.waiting.length >= this.backlog)
        throw documentError(
          "Plusieurs documents sont en cours de traitement. Réessayez dans un instant.",
          429,
        );
      await new Promise<void>((resolve, reject) => {
        const start = () => {
          signal.removeEventListener("abort", cancel);
          this.running++;
          resolve();
        };
        const cancel = () => {
          this.waiting.splice(this.waiting.indexOf(start), 1);
          reject(
            documentError("Délai de traitement du document dépassé.", 408),
          );
        };
        this.waiting.push(start);
        signal.addEventListener("abort", cancel, { once: true });
      });
    } else this.running++;
    try {
      if (signal.aborted)
        throw documentError("Traitement du document interrompu.", 408);
      return await work(signal);
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}
