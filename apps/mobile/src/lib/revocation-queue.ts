type Store = {
  keys(): Promise<readonly string[]>;
  save(id: string, proof: string): Promise<void>;
  read(id: string): Promise<string | null>;
  remove(id: string): Promise<void>;
};
export function revocationQueue(
  store: Store,
  send: (proof: string) => Promise<boolean>,
) {
  let pending = false,
    untracked = false;
  const volatile = new Map<string, string>();
  const listeners = new Set<() => void>();
  const notify = (value: boolean) => {
    pending = value || untracked || volatile.size > 0;
    for (const listener of listeners) listener();
  };
  let tail = Promise.resolve();
  function serial(work: () => Promise<void>) {
    const task = tail.then(work);
    tail = task.catch(() => notify(true));
    return task;
  }
  return {
    subscribe(callback: () => void) {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    status: () => pending,
    failed() {
      untracked = true;
      notify(true);
    },
    async enqueue(id: string, proof: string) {
      // Never wait behind a network retry before closing a local session.
      try {
        await store.save(id, proof);
      } catch {
        volatile.set(id, proof);
      }
      notify(true);
    },
    flush() {
      return serial(async () => {
        const keys = await store.keys().catch(() => null);
        for (const id of new Set([...(keys ?? []), ...volatile.keys()])) {
          try {
            const proof = volatile.get(id) ?? (await store.read(id));
            if (proof && (await send(proof))) {
              volatile.delete(id);
              await store.remove(id);
            }
          } catch {
            /* An unreadable entry must not block other sessions. */
          }
        }
        notify((await store.keys()).length > 0);
      }).catch(() => {});
    },
  };
}
