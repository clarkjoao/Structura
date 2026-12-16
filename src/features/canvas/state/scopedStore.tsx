import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore, type StoreApi } from "zustand";

/**
 * A store with two lives. The editor is one page with one of everything, so it keeps the
 * module-level `singleton` (the default of the context). A viewer that can sit next to others on
 * a page wraps itself in the `Provider`, which makes a store of its own, so what one viewer
 * remembers does not leak into another (ADR-0020). Readers go through `useApi` / `useSelector`,
 * never through the singleton, wherever the viewer can reach them.
 */
export interface ScopedStore<S> {
  /** The store in scope: the nearest provider's, else the editor's singleton. */
  useApi: () => StoreApi<S>;
  useSelector: <T>(selector: (state: S) => T) => T;
  Provider: (props: { children: ReactNode }) => ReactNode;
}

export function createScopedStore<S>(
  singleton: StoreApi<S>,
  create: () => StoreApi<S>,
): ScopedStore<S> {
  const Context = createContext<StoreApi<S>>(singleton);
  const useApi = () => useContext(Context);
  return {
    useApi,
    useSelector: (selector) => useStore(useApi(), selector),
    Provider: ({ children }) => {
      const [store] = useState(create);
      return <Context.Provider value={store}>{children}</Context.Provider>;
    },
  };
}
