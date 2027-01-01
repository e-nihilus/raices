import { trackDiscoveries } from "./discoveries";
import type { Library } from "@raices/shared";
import { createLibraryReader } from "./library-index";
import { libraryKey } from "./local-cleanup";

type Change = Library | ((previous: Library) => Library);

// One queue per unlocked library. Only publish durable changes after the write succeeds.
export function createLibraryStore(
  initial: Library,
  write: (owner: string, key: string, json: string) => Promise<void>,
  publish: (data: Library) => void,
) {
  const current = { current: initial };
  const scope = { current: 0 };
  const loadedIdentity: { current: string | null | undefined } = {
    current: undefined,
  };
  const refreshSequence = { current: 0 };
  let tail = Promise.resolve();
  function replace(value: Library) {
    current.current = value;
    publish(value);
  }
  function enqueue(next: Change, persist: boolean) {
    const generation = scope.current;
    const owner = loadedIdentity.current;
    const task = tail.then(async () => {
      if (generation !== scope.current || owner === undefined) return;
      let value = typeof next === "function" ? next(current.current) : next;
      if (value === current.current) return;
      if (persist) {
        value = trackDiscoveries(current.current, value);
        const account = owner ?? "local";
        await write(account, libraryKey(account), JSON.stringify(value));
      }
      if (generation === scope.current) replace(value);
    });
    // The caller observes its own error. A rejected write must not block later saves.
    tail = task.catch(() => {});
    return task;
  }
  return {
    current,
    scope,
    loadedIdentity,
    refreshSequence,
    indexesFor: createLibraryReader(),
    open(identity: string | null) {
      loadedIdentity.current = identity;
      return ++scope.current;
    },
    close(generation: number) {
      if (generation !== scope.current) return;
      ++scope.current;
      loadedIdentity.current = undefined;
    },
    invalidateRefresh: () => ++refreshSequence.current,
    replace,
    commit: (next: Change) => enqueue(next, true),
    transient: (next: (data: Library) => Library) => enqueue(next, false),
    settled: () => tail,
  };
}
export type LibraryStore = ReturnType<typeof createLibraryStore>;
