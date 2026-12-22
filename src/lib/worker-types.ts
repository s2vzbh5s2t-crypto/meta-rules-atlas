import type { DomainHit, FuzzyListHit, IpHit } from './matcher';

export type ProgressKey =
  | 'domains.json'
  | 'ip-geo-v4.json'
  | 'ip-asn-v4.json'
  | 'ip-geo-v6.json'
  | 'ip-asn-v6.json';

export type ProgressState = 'start' | 'done' | 'error';

export type WorkerRequest =
  | { type: 'init'; dataBase: string }
  | { type: 'query-domain'; id: number; domain: string }
  | { type: 'query-fuzzy'; id: number; needle: string }
  | {
      type: 'query-ip';
      id: number;
      version: 4 | 6;
      /** stringified uint32 (v4) or uint128 (v6) start of the queried range */
      start: string;
      /** prefix length of the queried IP/CIDR (32/128 for a single address) */
      prefix: number;
      includeAsn: boolean;
    };

export interface DomainCheckResult {
  hits: DomainHit[];
}

export interface FuzzyCheckResult {
  /** lists carrying rules that contain the keyword, most rules first */
  hits: FuzzyListHit[];
}

export interface IpCheckResult {
  geo: IpHit[];
  asn: IpHit[];
  asnLoaded: boolean;
}

export type WorkerResponse =
  | { type: 'progress'; key: ProgressKey; state: ProgressState; message?: string }
  | {
      type: 'result';
      id: number;
      ok: true;
      result: DomainCheckResult | FuzzyCheckResult | IpCheckResult;
    }
  | { type: 'result'; id: number; ok: false; error: string };

export const PROGRESS_LABELS: Record<ProgressKey, string> = {
  'domains.json': 'GeoSite 域名规则索引',
  'ip-geo-v4.json': 'GeoIP · IPv4 网段索引',
  'ip-asn-v4.json': 'ASN · IPv4 网段索引',
  'ip-geo-v6.json': 'GeoIP · IPv6 网段索引',
  'ip-asn-v6.json': 'ASN · IPv6 网段索引',
};
