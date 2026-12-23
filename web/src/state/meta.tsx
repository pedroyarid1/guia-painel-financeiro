import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import type { CategoryNode, MetaResponse } from '../../../shared/types.ts';
import { api } from '../api/client.ts';
import { clearApiCache } from '../api/useApi.ts';

interface MetaCtx {
  meta: MetaResponse | null;
  categories: CategoryNode[];
  version: number;
  syncing: boolean;
  bumpVersion: () => void;
  refreshMeta: () => Promise<void>;
  setSyncing: (s: boolean) => void;
}

const Ctx = createContext<MetaCtx>({
  meta: null,
  categories: [],
  version: 0,
  syncing: false,
  bumpVersion: () => {},
  refreshMeta: async () => {},
  setSyncing: () => {},
});

export function MetaProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [version, setVersion] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshMeta = useCallback(async () => {
    try {
      const [m, c] = await Promise.all([api.meta(), api.categories()]);
      setMeta(m);
      setCategories(c);
    } catch {
      // Handled by individual pages / auth gate
    }
  }, []);

  const bumpVersion = useCallback(() => {
    clearApiCache();
    setVersion((v) => v + 1);
    void refreshMeta();
  }, [refreshMeta]);

  useEffect(() => {
    void refreshMeta();
  }, [refreshMeta]);

  return (
    <Ctx.Provider value={{ meta, categories, version, syncing, bumpVersion, refreshMeta, setSyncing }}>
      {children}
    </Ctx.Provider>
  );
}

export function useMeta(): MetaCtx {
  return useContext(Ctx);
}
