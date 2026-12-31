import achievementsData from '@/data/content/achievements.json';
import certificatesData from '@/data/content/certificates.json';
import crewData from '@/data/content/crew.json';
import divisionsData from '@/data/content/divisions.json';
import eventsData from '@/data/content/events.json';
import learningData from '@/data/content/learning.json';
import partnersData from '@/data/content/partners.json';
import projectsData from '@/data/content/projects.json';
import sectionsData from '@/data/content/sections.json';
import sponsorsData from '@/data/content/sponsors.json';
import submissionsData from '@/data/content/submissions.json';
import teamTiersData from '@/data/content/team-tiers.json';

import { listMediaAssets } from './media';
import type {
  CollectionQuery,
  CollectionResponse,
  ResourceMap,
  ResourceName,
} from './types';

/**
 * Static adapter: serves the committed JSON under `data/content/` through the
 * exact envelope a real server would return, including cursor pagination.
 */

type Dataset = {
  revision: string;
  records: unknown[];
};

const datasets: Record<Exclude<ResourceName, 'media'>, Dataset> = {
  achievements: achievementsData as Dataset,
  events: eventsData as Dataset,
  crew: crewData as Dataset,
  partners: partnersData as Dataset,
  sections: sectionsData as Dataset,
  divisions: divisionsData as Dataset,
  teamTiers: teamTiersData as Dataset,
  certificates: certificatesData as Dataset,
  projects: projectsData as Dataset,
  learning: learningData as Dataset,
  submissions: submissionsData as Dataset,
  sponsors: sponsorsData as Dataset,
};

const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 100;

/** Cursors are opaque to callers; the static adapter encodes an offset. */
function encodeCursor(offset: number) {
  return `o:${offset}`;
}

function decodeCursor(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const match = /^o:(\d+)$/.exec(cursor);
  if (!match) return 0;
  return Number(match[1]);
}

/** Reserved query keys are transport concerns, not record filters. */
const TRANSPORT_KEYS = new Set(['cursor', 'limit']);

/**
 * REST reads better in the singular for a containment filter (`?tag=rover`)
 * than as the plural field it matches against.
 */
const FILTER_ALIASES: Record<string, string> = {
  tag: 'tags',
};

function matchesFilters(record: unknown, query: CollectionQuery) {
  if (typeof record !== 'object' || record === null) return false;
  const source = record as Record<string, unknown>;

  for (const [key, value] of Object.entries(query)) {
    if (TRANSPORT_KEYS.has(key) || value === undefined || value === null) continue;

    const field = source[FILTER_ALIASES[key] ?? key];
    if (Array.isArray(field)) {
      if (!field.some((entry) => String(entry) === String(value))) return false;
    } else if (String(field) !== String(value)) {
      return false;
    }
  }

  return true;
}

function recordsFor(resource: ResourceName): unknown[] {
  if (resource === 'media') return [...listMediaAssets()];
  return datasets[resource].records;
}

function revisionFor(resource: ResourceName): string {
  if (resource === 'media') return 'media';
  return datasets[resource].revision;
}

export function listLocal<R extends ResourceName>(
  resource: R,
  query: CollectionQuery = {},
): CollectionResponse<ResourceMap[R]> {
  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, Number(query.limit ?? DEFAULT_LIMIT) || DEFAULT_LIMIT),
  );
  const offset = decodeCursor(query.cursor);

  const matched = recordsFor(resource).filter((record) => matchesFilters(record, query));
  const slice = matched.slice(offset, offset + limit) as ResourceMap[R][];
  const nextOffset = offset + slice.length;
  const hasMore = nextOffset < matched.length;

  return {
    data: slice,
    page: {
      cursor: query.cursor ?? null,
      nextCursor: hasMore ? encodeCursor(nextOffset) : null,
      limit,
      total: matched.length,
      hasMore,
    },
    meta: {
      resource,
      schemaVersion: 1,
      revision: revisionFor(resource),
      static: true,
    },
  };
}

export function getLocal<R extends ResourceName>(
  resource: R,
  id: string,
): ResourceMap[R] | null {
  const match = recordsFor(resource).find(
    (record) => (record as { id?: unknown }).id === id,
  );
  return (match as ResourceMap[R] | undefined) ?? null;
}
