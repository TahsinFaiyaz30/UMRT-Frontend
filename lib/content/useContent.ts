'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { hydrateMedia, isRemoteContentApi, listContent } from './client';
import { listLocal } from './local';
import type {
  CollectionQuery,
  ResourceMap,
  ResourceName,
} from './types';

export type CollectionStatus = 'loading' | 'ready' | 'error';

export interface CollectionState<T> {
  records: T[];
  /** Total across all pages when known, else null. */
  total: number | null;
  hasMore: boolean;
  status: CollectionStatus;
  error: Error | null;
}

export interface UseContentCollectionOptions {
  /** Records per page. */
  limit?: number;
  /** Extra filters forwarded to the API as query parameters. */
  params?: CollectionQuery;
  /** Keep requesting pages until the collection is exhausted. */
  loadAll?: boolean;
  /** Skip fetching entirely (used to defer work until a section is near). */
  enabled?: boolean;
}

/**
 * Synchronous first page, static adapter only. Returns null against a live
 * server so the hook falls back to its normal async path.
 */
function seedCollection<R extends ResourceName>(
  resource: R,
  query: CollectionQuery,
): { state: CollectionState<ResourceMap[R]>; nextCursor: string | null } | null {
  if (isRemoteContentApi) return null;
  const response = listLocal(resource, query);
  return {
    state: {
      records: hydrateMedia(resource, response.data),
      total: response.page.total,
      hasMore: response.page.hasMore,
      status: 'ready',
      error: null,
    },
    nextCursor: response.page.nextCursor,
  };
}

const EMPTY_PARAMS: CollectionQuery = {};

export function useContentCollection<R extends ResourceName>(
  resource: R,
  options: UseContentCollectionOptions = {},
): CollectionState<ResourceMap[R]> & { loadMore: () => void; reload: () => void } {
  const { limit = 12, params = EMPTY_PARAMS, loadAll = false, enabled = true } = options;

  const paramsKey = useMemo(() => JSON.stringify(params), [params]);
  const query = useMemo<CollectionQuery>(
    () => ({ ...(JSON.parse(paramsKey) as CollectionQuery), limit }),
    [limit, paramsKey],
  );

  const [generation, setGeneration] = useState(0);
  const seed = useMemo(
    () => (enabled ? seedCollection(resource, query) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, generation, query, resource],
  );

  const [state, setState] = useState<CollectionState<ResourceMap[R]>>(
    () => seed?.state ?? { records: [], total: null, hasMore: true, status: 'loading', error: null },
  );

  const cursorRef = useRef<string | null>(seed?.nextCursor ?? null);
  const loadingRef = useRef(false);
  const exhaustedRef = useRef(seed ? !seed.state.hasMore : false);
  const abortRef = useRef<AbortController | null>(null);
  const generationRef = useRef(generation);

  const appliedKey = `${resource}|${paramsKey}|${limit}|${generation}|${enabled}`;
  const appliedKeyRef = useRef(appliedKey);

  useEffect(() => {
    generationRef.current = generation;
    abortRef.current?.abort();
    abortRef.current = null;
    loadingRef.current = false;

    if (appliedKeyRef.current !== appliedKey) {
      appliedKeyRef.current = appliedKey;
      const nextSeed = enabled ? seedCollection(resource, query) : null;
      cursorRef.current = nextSeed?.nextCursor ?? null;
      exhaustedRef.current = nextSeed ? !nextSeed.state.hasMore : false;
      setState(
        nextSeed?.state
          ?? { records: [], total: null, hasMore: true, status: enabled ? 'loading' : 'ready', error: null },
      );
    }

    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [appliedKey, enabled, generation, limit, paramsKey, query, resource]);

  const loadMore = useCallback(() => {
    if (!enabled || loadingRef.current || exhaustedRef.current) return;
    loadingRef.current = true;

    const controller = new AbortController();
    abortRef.current = controller;
    const requestGeneration = generationRef.current;

    listContent(resource, { ...query, cursor: cursorRef.current }, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted || requestGeneration !== generationRef.current) return;
        cursorRef.current = response.page.nextCursor;
        exhaustedRef.current = !response.page.hasMore || !response.page.nextCursor;
        setState((current) => {
          const seen = new Set(current.records.map((record) => (record as { id: string }).id));
          const fresh = response.data.filter((record) => !seen.has((record as { id: string }).id));
          return {
            records: current.records.concat(fresh),
            total: response.page.total,
            hasMore: !exhaustedRef.current,
            status: 'ready',
            error: null,
          };
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || requestGeneration !== generationRef.current) return;
        setState((current) => ({
          ...current,
          status: 'error',
          error: error instanceof Error ? error : new Error(String(error)),
        }));
      })
      .finally(() => {
        if (requestGeneration === generationRef.current) loadingRef.current = false;
      });
  }, [enabled, query, resource]);

  useEffect(() => {
    if (!enabled || seed) return;
    loadMore();
  }, [enabled, loadMore, seed]);

  useEffect(() => {
    if (!loadAll || !enabled) return;
    if (state.status === 'ready' && state.hasMore) loadMore();
  }, [enabled, loadAll, loadMore, state.hasMore, state.status]);

  const reload = useCallback(() => setGeneration((value) => value + 1), []);

  return { ...state, loadMore, reload };
}

/** Small collections that are always wanted in full: crew, partners, events, projects, learning, submissions, sponsors. */
export function useContentRecords<R extends ResourceName>(
  resource: R,
  options: Omit<UseContentCollectionOptions, 'loadAll'> = {},
) {
  return useContentCollection(resource, { limit: 100, ...options, loadAll: true });
}
