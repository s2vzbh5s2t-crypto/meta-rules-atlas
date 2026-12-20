export type CollectionKind = 'geosite' | 'geoip' | 'asn';
export type Variant = 'full' | 'lite';
export type GeositeGroup = 'category' | 'region' | 'service';
export type GeoipGroup = 'country' | 'special';

export interface CollectionSizes {
  list: number;
  mrs?: number;
  yaml?: number;
}

export interface Collection {
  id: string;
  kind: 'geosite' | 'geoip';
  variant: Variant;
  name: string;
  base: string;
  attrs: string[];
  group: GeositeGroup | GeoipGroup;
  count: number;
  sizes: CollectionSizes;
  suffixCount?: number;
  exactCount?: number;
  v4Count?: number;
  v6Count?: number;
}

export interface AsnCollection {
  id: string;
  kind: 'asn';
  variant: 'full';
  name: string;
  base: string;
  attrs: string[];
  group: 'asn';
  num: number;
  count: number;
  sizes: CollectionSizes;
}

export type AnyCollection = Collection | AsnCollection;

export interface GroupStat {
  key: string;
  label: string;
  collections: number;
  entries: number;
}

export interface AttrStat {
  key: string;
  label: string;
  collections: number;
  entries: number;
}

export interface TopAsn {
  name: string;
  num: number;
  count: number;
  list: number;
  mrs: number;
}

export interface Meta {
  repo: string;
  branch: string;
  commit: string;
  commitShort: string;
  updatedAt: string | null;
  generatedAt: string;
  counts: {
    collections: number;
    entries: number;
    geosite: number;
    geositeFull: number;
    geositeLite: number;
    geoip: number;
    geoipFull: number;
    geoipLite: number;
    asn: number;
  };
  entries: {
    all: number;
    geosite: number;
    geositeFull: number;
    geositeLite: number;
    geoip: number;
    geoipFull: number;
    geoipLite: number;
    asn: number;
  };
  bytes: {
    all: { list: number; mrs: number; yaml: number };
    geosite: { list: number; mrs: number; yaml: number };
    geoip: { list: number; mrs: number; yaml: number };
    asn: { list: number; mrs: number; yaml: number };
  };
  geositeGroups: GroupStat[];
  geoipGroups: GroupStat[];
  attrs: AttrStat[];
  topAsn: TopAsn[];
}

export interface Catalog {
  meta: Meta;
  collections: Collection[];
}

export interface AsnCatalog {
  count: number;
  nums: number[];
  counts: number[];
  list: number[];
  mrs: number[];
}

/** Row shape used by the ASN browser / detail drawer. */
export interface AsnRow {
  num: number;
  name: string;
  id: string;
  count: number;
  listSize: number;
  mrsSize: number;
}

export function asnName(num: number): string {
  return `AS${num}`;
}

export function asnCollectionId(num: number): string {
  return `asn/AS${num}`;
}

export function parseAsnCollectionId(id: string): number | null {
  const match = /^asn\/AS(\d+)$/.exec(id);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function asnRowsFromCatalog(catalog: AsnCatalog): AsnRow[] {
  const rows: AsnRow[] = new Array(catalog.count);
  for (let i = 0; i < catalog.count; i += 1) {
    const num = catalog.nums[i];
    rows[i] = {
      num,
      name: `AS${num}`,
      id: `asn/AS${num}`,
      count: catalog.counts[i],
      listSize: catalog.list[i],
      mrsSize: catalog.mrs[i],
    };
  }
  return rows;
}

export function asnRowFromCatalog(catalog: AsnCatalog, num: number): AsnRow | null {
  let lo = 0;
  let hi = catalog.count - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const cur = catalog.nums[mid];
    if (cur === num) {
      return {
        num,
        name: `AS${num}`,
        id: `asn/AS${num}`,
        count: catalog.counts[mid],
        listSize: catalog.list[mid],
        mrsSize: catalog.mrs[mid],
      };
    }
    if (cur < num) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

export function asnRowToCollection(row: AsnRow): AsnCollection {
  return {
    id: row.id,
    kind: 'asn',
    variant: 'full',
    name: row.name,
    base: row.name,
    attrs: [],
    group: 'asn',
    num: row.num,
    count: row.count,
    sizes: { list: row.listSize, mrs: row.mrsSize },
  };
}
