/** Ruajtja e arkës në disk (IndexedDB). Shitja, numrat dhe radha e dërgimit shkruhen bashkë ose nuk shkruhen fare. */
export interface Job { seq?: number; path: string; body: unknown; staffId: number; at: string; error?: string }
export interface Store {
  load(): Promise<{ values: Record<string, unknown>; jobs: Job[] }>;
  commit(values: Record<string, unknown>, job?: Job): Promise<number | undefined>;
  finish(seq: number): Promise<void>;
  mark(job: Job): Promise<void>;
  wipe(): Promise<void>;
}

const wait = <T,>(request: IDBRequest<T>) => new Promise<T>((ok, fail) => { request.onsuccess = () => ok(request.result); request.onerror = () => fail(request.error); });
const done = (tx: IDBTransaction) => new Promise<void>((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => fail(tx.error); });

export async function openStore(): Promise<Store> {
  const request = indexedDB.open('ft-arka', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('values'); request.result.createObjectStore('jobs', { keyPath: 'seq', autoIncrement: true }); };
  const db = await wait(request);
  // Pa këtë, shfletuesi mund t'i fshijë të dhënat kur disku mbushet.
  void navigator.storage?.persist?.();
  const write = () => db.transaction(['values', 'jobs'], 'readwrite', { durability: 'strict' });
  return {
    async load() {
      const tx = db.transaction(['values', 'jobs']);
      const [keys, values, jobs] = await Promise.all([wait(tx.objectStore('values').getAllKeys()), wait(tx.objectStore('values').getAll()), wait(tx.objectStore('jobs').getAll())]);
      return { values: Object.fromEntries(keys.map((k, i) => [String(k), values[i]])), jobs: jobs as Job[] };
    },
    async commit(values, job) {
      const tx = write();
      for (const [key, value] of Object.entries(values)) tx.objectStore('values').put(value, key);
      const added = job ? wait(tx.objectStore('jobs').add(job)) : undefined;
      await done(tx);
      return (await added) as number | undefined;
    },
    async finish(seq) { const tx = write(); tx.objectStore('jobs').delete(seq); await done(tx); },
    async mark(job) { const tx = write(); tx.objectStore('jobs').put(job); await done(tx); },
    async wipe() { const tx = write(); tx.objectStore('values').clear(); tx.objectStore('jobs').clear(); await done(tx); },
  };
}
