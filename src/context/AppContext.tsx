import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { loadAsnCatalog, loadCatalog } from '../lib/data';
import type { AsnCatalog, Catalog, Collection, Meta } from '../lib/types';

type CatalogState =
  | { status: 'loading' }
  | { status: 'ready'; catalog: Catalog }
  | { status: 'error'; error: string };

interface AppContextValue {
  status: CatalogState['status'];
  error: string | null;
  catalog: Catalog | null;
  meta: Meta | null;
  collectionMap: Map<string, Collection>;
  retry: () => void;
  /** ASN catalogue is ~1.2 MB raw, so it is loaded on demand. */
  asnCatalog: AsnCatalog | null;
  asnError: string | null;
  loadAsn: () => Promise<AsnCatalog>;
  selectedId: string | null;
  openCollection: (id: string) => void;
  closeCollection: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CatalogState>({ status: 'loading' });
  const [asnCatalog, setAsnCatalog] = useState<AsnCatalog | null>(null);
  const [asnError, setAsnError] = useState<string | null>(null);
  const asnPromise = useRef<Promise<AsnCatalog> | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    loadCatalog(controller.signal)
      .then((catalog) => setState({ status: 'ready', catalog }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', error: err instanceof Error ? err.message : '加载数据失败' });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const retry = useCallback(() => setReloadKey((key) => key + 1), []);

  const loadAsn = useCallback((): Promise<AsnCatalog> => {
    if (asnCatalog) return Promise.resolve(asnCatalog);
    if (!asnPromise.current) {
      setAsnError(null);
      asnPromise.current = loadAsnCatalog()
        .then((data) => {
          setAsnCatalog(data);
          return data;
        })
        .catch((err: unknown) => {
          asnPromise.current = null;
          const message = err instanceof Error ? err.message : '加载 ASN 索引失败';
          setAsnError(message);
          throw err;
        });
    }
    return asnPromise.current;
  }, [asnCatalog]);

  const selectedId = searchParams.get('c');

  const openCollection = useCallback(
    (id: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('c', id);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const closeCollection = useCallback(() => {
    setSearchParams(
      (prev) => {
        if (!prev.has('c')) return prev;
        const next = new URLSearchParams(prev);
        next.delete('c');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const catalog = state.status === 'ready' ? state.catalog : null;
  const meta = catalog?.meta ?? null;
  const collectionMap = useMemo(() => {
    const map = new Map<string, Collection>();
    if (catalog) for (const item of catalog.collections) map.set(item.id, item);
    return map;
  }, [catalog]);

  const value = useMemo<AppContextValue>(
    () => ({
      status: state.status,
      error: state.status === 'error' ? state.error : null,
      catalog,
      meta,
      collectionMap,
      retry,
      asnCatalog,
      asnError,
      loadAsn,
      selectedId,
      openCollection,
      closeCollection,
    }),
    [state, catalog, meta, collectionMap, retry, asnCatalog, asnError, loadAsn, selectedId, openCollection, closeCollection],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside <AppProvider>');
  return value;
}

/** Non-null catalog/meta helpers for pages rendered after the loading gate. */
export function useCatalog(): { catalog: Catalog; meta: Meta } {
  const { catalog, meta } = useApp();
  if (!catalog || !meta) throw new Error('Catalog is not ready');
  return { catalog, meta };
}
