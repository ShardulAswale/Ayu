import { HttpError } from "./errors.mjs";

export class BoundedSerialQueue {
  constructor(maxWaiting = 2) {
    this.maxWaiting = maxWaiting;
    this.active = false;
    this.waiting = [];
  }

  get state() {
    return { active: this.active ? 1 : 0, waiting: this.waiting.length };
  }

  run(task) {
    if (this.active && this.waiting.length >= this.maxWaiting) {
      throw new HttpError(
        429,
        "inference_queue_full",
        "The local inference queue is full. Try again shortly.",
      );
    }
    return new Promise((resolve, reject) => {
      this.waiting.push({ task, resolve, reject });
      this.#drain();
    });
  }

  async #drain() {
    if (this.active) return;
    const entry = this.waiting.shift();
    if (!entry) return;
    this.active = true;
    try {
      entry.resolve(await entry.task());
    } catch (error) {
      entry.reject(error);
    } finally {
      this.active = false;
      queueMicrotask(() => this.#drain());
    }
  }
}
