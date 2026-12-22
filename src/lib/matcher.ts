/**
 * Pure, dependency-free membership indexes for domain and IP rule-sets.
 * Used inside the Web Worker and directly by unit tests.
 */
import { formatIPv4, formatIPv6, parseIPv4Fast, parseIPv6 } from './query';

export type DomainMatchType = 'exact' | 'suffix';

export interface DomainHit {
  id: string;
  rule: string;
  matchType: DomainMatchType;
}

export interface IpHit {
  id: string;
  rule: string;
  prefix: number;
}

export interface FuzzyListHit {
  id: string;
  /** total number of rules in the list containing the keyword */
  count: number;
  /** representative rules in raw form (e.g. `+.google.com`), best matches first */
  rules: string[];
}

export interface FuzzySearchOptions {
  /** how many sample rules to report per list (default 4) */
  perList?: number;
}

/** A rule-set ID → newline separated payload mapping, as stored in public/data. */
export type ListRecord = Record<string, string>;

function pushUnique(map: Map<string, number[]>, key: string, idx: number): void {
  const arr = map.get(key);
  if (!arr) {
    map.set(key, [idx]);
  } else if (arr[arr.length - 1] !== idx) {
    // Lines are grouped by list during compilation, so a simple last-element check avoids duplicates.
    arr.push(idx);
  }
}

/**
 * Domain rule-set index.
 * Upstream `.list` files use two forms:
 *   - `example.com`   exact match
 *   - `+.example.com` matches example.com and every subdomain
 * A leading-dot form (`.example.com`, subdomains only) is understood defensively.
 */
export class DomainIndex {
  private readonly exact = new Map<string, number[]>();
  private readonly suffix = new Map<string, number[]>();
  private readonly suffixOnly = new Map<string, number[]>();
  /** Raw + normalized rules per list, used by the fuzzy keyword search. */
  private readonly entries: Array<Array<{ rule: string; key: string }>> = [];
  private readonly ids: string[];
  private readonly listCount: number;

  constructor(lists: ListRecord) {
    this.ids = Object.keys(lists).sort();
    this.listCount = this.ids.length;
    for (let idx = 0; idx < this.ids.length; idx += 1) {
      const text = lists[this.ids[idx]];
      this.entries[idx] = [];
      if (!text) continue;
      for (const raw of text.split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        let key: string;
        if (line.startsWith('+.')) {
          key = line.slice(2).toLowerCase();
          pushUnique(this.suffix, key, idx);
        } else if (line.startsWith('.') && !line.startsWith('..')) {
          key = line.slice(1).toLowerCase();
          pushUnique(this.suffixOnly, key, idx);
        } else {
          key = line.toLowerCase();
          pushUnique(this.exact, key, idx);
        }
        this.entries[idx].push({ rule: line, key });
      }
    }
  }

  get size(): number {
    return this.listCount;
  }

  match(domain: string): DomainHit[] {
    const query = domain.toLowerCase();
    const hits: DomainHit[] = [];
    const seen = new Set<number>();

    const exactLists = this.exact.get(query);
    if (exactLists) {
      for (const idx of exactLists) {
        seen.add(idx);
        hits.push({ id: this.ids[idx], rule: query, matchType: 'exact' });
      }
    }

    // Walk from the full hostname up through every parent suffix (longest suffix first).
    let candidate = query;
    let isRootCandidate = true;
    while (candidate) {
      const suffixLists = this.suffix.get(candidate);
      if (suffixLists) {
        for (const idx of suffixLists) {
          if (seen.has(idx)) continue;
          seen.add(idx);
          hits.push({ id: this.ids[idx], rule: `+.${candidate}`, matchType: 'suffix' });
        }
      }
      if (!isRootCandidate) {
        const onlyLists = this.suffixOnly.get(candidate);
        if (onlyLists) {
          for (const idx of onlyLists) {
            if (seen.has(idx)) continue;
            seen.add(idx);
            hits.push({ id: this.ids[idx], rule: `.${candidate}`, matchType: 'suffix' });
          }
        }
      }
      const dot = candidate.indexOf('.');
      if (dot === -1) break;
      candidate = candidate.slice(dot + 1);
      isRootCandidate = false;
    }

    hits.sort(
      (a, b) =>
        (a.matchType === b.matchType ? 0 : a.matchType === 'exact' ? -1 : 1) ||
        b.rule.length - a.rule.length ||
        a.id.localeCompare(b.id),
    );
    return hits;
  }

  /**
   * Fuzzy keyword search across every rule of every list.
   * Used when the user only remembers part of a domain (`google`, `googleapis`, …)
   * and wants to know which collections carry matching rules.
   * Matching is a case-insensitive substring test against the normalized rule,
   * so `google` finds `+.google.com`, `google.co.jp`, `+.googleapis.com`, …
   */
  search(needle: string, options: FuzzySearchOptions = {}): FuzzyListHit[] {
    const query = needle.trim().toLowerCase();
    const perList = Math.max(1, options.perList ?? 4);
    if (!query) return [];
    const hits: FuzzyListHit[] = [];
    for (let idx = 0; idx < this.ids.length; idx += 1) {
      const entries = this.entries[idx];
      if (!entries || entries.length === 0) continue;
      let count = 0;
      const samples: Array<{ rule: string; key: string }> = [];
      for (const entry of entries) {
        if (!entry.key.includes(query)) continue;
        count += 1;
        samples.push(entry);
      }
      if (count === 0) continue;
      // Prefer the most representative rules: exact keyword → prefix match → shortest.
      samples.sort(
        (a, b) =>
          Number(b.key === query) - Number(a.key === query) ||
          Number(b.key.startsWith(query)) - Number(a.key.startsWith(query)) ||
          a.key.length - b.key.length ||
          a.key.localeCompare(b.key),
      );
      hits.push({ id: this.ids[idx], count, rules: samples.slice(0, perList).map((s) => s.rule) });
    }
    hits.sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
    return hits;
  }
}

/* ------------------------------------------------------------------ */
/* IPv4                                                                 */
/* ------------------------------------------------------------------ */

interface CompiledIpListV4 {
  id: string;
  starts: Float64Array;
  bits: Uint8Array;
}

function upperBoundV4(starts: Float64Array, value: number): number {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (starts[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export class IpIndexV4 {
  private readonly lists: CompiledIpListV4[] = [];

  constructor(records: ListRecord) {
    const ids = Object.keys(records).sort();
    for (const id of ids) {
      const text = records[id];
      if (!text) continue;
      const items: Array<[number, number]> = [];
      for (const raw of text.split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        const slash = line.indexOf('/');
        if (slash === -1) continue;
        const start = parseIPv4Fast(line.slice(0, slash));
        const bits = Number(line.slice(slash + 1));
        if (start === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
        items.push([start, bits]);
      }
      if (!items.length) continue;

      let sorted = true;
      for (let i = 1; i < items.length; i += 1) {
        const prev = items[i - 1];
        const cur = items[i];
        if (cur[0] < prev[0]) {
          sorted = false;
          break;
        }
      }
      if (!sorted) items.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

      // Canonicalise: keep only the first (broadest) entry when prefixes are nested.
      const starts: number[] = [];
      const bitsArr: number[] = [];
      let maxEnd = -1;
      for (const [start, bits] of items) {
        const end = bits === 0 ? 0xffffffff : start + 2 ** (32 - bits) - 1;
        if (end <= maxEnd && !(start > maxEnd)) continue;
        starts.push(start);
        bitsArr.push(bits);
        if (end > maxEnd) maxEnd = end;
      }
      this.lists.push({ id, starts: Float64Array.from(starts), bits: Uint8Array.from(bitsArr) });
    }
  }

  get size(): number {
    return this.lists.length;
  }

  /**
   * Match an address or a CIDR range (start + prefix). A collection matches when one of
   * its rules fully covers the queried IP / CIDR.
   */
  match(start: number, prefix: number): IpHit[] {
    const hits: IpHit[] = [];
    for (const list of this.lists) {
      const i = upperBoundV4(list.starts, start);
      if (i < 0) continue;
      const bits = list.bits[i];
      if (bits > prefix) continue;
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      if (((start & mask) >>> 0) === list.starts[i]) {
        hits.push({ id: list.id, rule: `${formatIPv4(list.starts[i])}/${bits}`, prefix: bits });
      }
    }
    return hits;
  }
}

/* ------------------------------------------------------------------ */
/* IPv6                                                                 */
/* ------------------------------------------------------------------ */

interface CompiledIpListV6 {
  id: string;
  starts: bigint[];
  bits: Uint8Array;
}

const V6_ALL = (1n << 128n) - 1n;

function upperBoundV6(starts: bigint[], value: bigint): number {
  let lo = 0;
  let hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (starts[mid] <= value) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export class IpIndexV6 {
  private readonly lists: CompiledIpListV6[] = [];

  constructor(records: ListRecord) {
    const ids = Object.keys(records).sort();
    for (const id of ids) {
      const text = records[id];
      if (!text) continue;
      const items: Array<[bigint, number]> = [];
      for (const raw of text.split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        const slash = line.indexOf('/');
        if (slash === -1) continue;
        const start = parseIPv6(line.slice(0, slash));
        const bits = Number(line.slice(slash + 1));
        if (start === null || !Number.isInteger(bits) || bits < 0 || bits > 128) continue;
        items.push([start, bits]);
      }
      if (!items.length) continue;

      let sorted = true;
      for (let i = 1; i < items.length; i += 1) {
        if (items[i][0] < items[i - 1][0]) {
          sorted = false;
          break;
        }
      }
      if (!sorted) items.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]));

      const starts: bigint[] = [];
      const bitsArr: number[] = [];
      let maxEnd = -1n;
      for (const [start, bits] of items) {
        const end = bits === 0 ? V6_ALL : start | ((1n << BigInt(128 - bits)) - 1n);
        if (end <= maxEnd && start <= maxEnd) continue;
        starts.push(start);
        bitsArr.push(bits);
        if (end > maxEnd) maxEnd = end;
      }
      this.lists.push({ id, starts, bits: Uint8Array.from(bitsArr) });
    }
  }

  get size(): number {
    return this.lists.length;
  }

  match(start: bigint, prefix: number): IpHit[] {
    const hits: IpHit[] = [];
    for (const list of this.lists) {
      const i = upperBoundV6(list.starts, start);
      if (i < 0) continue;
      const bits = list.bits[i];
      if (bits > prefix) continue;
      const mask = bits === 0 ? 0n : V6_ALL ^ ((1n << BigInt(128 - bits)) - 1n);
      if ((start & mask) === list.starts[i]) {
        hits.push({ id: list.id, rule: `${formatIPv6(list.starts[i])}/${bits}`, prefix: bits });
      }
    }
    return hits;
  }
}
