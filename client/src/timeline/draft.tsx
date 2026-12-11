import { useSyncExternalStore, type ReactNode } from "react";

export function createDraft() {
  let value = "";
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(update: string | ((previous: string) => string)) {
      const next = typeof update === "string" ? update : update(value);
      if (next === value) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export function DraftFields({ store, children }: {
  store: ReturnType<typeof createDraft>;
  children: (draft: string) => ReactNode;
}) {
  return children(useSyncExternalStore(store.subscribe, store.get));
}
