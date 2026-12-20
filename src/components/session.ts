import { createContext, useContext, useLayoutEffect, useState } from 'preact/compat';

// One store per mounted pane. Never serialized to the board or workspace.
export const PaneSession = createContext<Map<string, unknown> | null>(null);

export function useSessionState<T>(key: string, initial: T) {
  const store = useContext(PaneSession);
  const [value, setValue] = useState<T>(() => (store?.has(key) ? (store.get(key) as T) : initial));
  useLayoutEffect(() => {
    store?.set(key, value);
  }, [store, key, value]);
  return [value, setValue] as const;
}
