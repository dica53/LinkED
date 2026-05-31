export class StateCache {
  private cache = new Map<string, unknown>();

  get(key: string): unknown {
    return this.cache.get(key);
  }

  set(key: string, value: unknown): void {
    this.cache.set(key, value);
  }

  entries(): IterableIterator<[string, unknown]> {
    return this.cache.entries();
  }

  clear(): void {
    this.cache.clear();
  }
}
