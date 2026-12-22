/// <reference lib="webworker" />
import { DomainIndex, IpIndexV4, IpIndexV6 } from '../lib/matcher';
import type { ListRecord } from '../lib/matcher';
import type {
  DomainCheckResult,
  FuzzyCheckResult,
  IpCheckResult,
  ProgressKey,
  ProgressState,
  WorkerRequest,
  WorkerResponse,
} from '../lib/worker-types';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

let dataBase = '/data/';
let domainIndex: DomainIndex | null = null;
let domainsPromise: Promise<DomainIndex> | null = null;

let geoV4: IpIndexV4 | null = null;
let geoV4Promise: Promise<IpIndexV4> | null = null;
let geoV6: IpIndexV6 | null = null;
let geoV6Promise: Promise<IpIndexV6> | null = null;

let asnV4: IpIndexV4 | null = null;
let asnV4Promise: Promise<IpIndexV4> | null = null;
let asnV6: IpIndexV6 | null = null;
let asnV6Promise: Promise<IpIndexV6> | null = null;

function post(message: WorkerResponse): void {
  ctx.postMessage(message);
}

function progress(key: ProgressKey, state: ProgressState, message?: string): void {
  post({ type: 'progress', key, state, message });
}

async function fetchRecords(file: ProgressKey): Promise<ListRecord> {
  const res = await fetch(`${dataBase}${file}`);
  if (!res.ok) throw new Error(`加载 ${file} 失败（HTTP ${res.status}）`);
  return (await res.json()) as ListRecord;
}

async function loadResource<T>(file: ProgressKey, compile: (records: ListRecord) => T): Promise<T> {
  progress(file, 'start');
  try {
    const records = await fetchRecords(file);
    const compiled = compile(records);
    progress(file, 'done');
    return compiled;
  } catch (err) {
    progress(file, 'error', err instanceof Error ? err.message : String(err));
    throw err;
  }
}

function ensureDomains(): Promise<DomainIndex> {
  if (domainIndex) return Promise.resolve(domainIndex);
  if (!domainsPromise) {
    domainsPromise = loadResource('domains.json', (records) => new DomainIndex(records))
      .then((index) => {
        domainIndex = index;
        return index;
      })
      .catch((err) => {
        domainsPromise = null;
        throw err;
      });
  }
  return domainsPromise;
}

function ensureGeo(version: 4 | 6): Promise<IpIndexV4 | IpIndexV6> {
  if (version === 4) {
    if (geoV4) return Promise.resolve(geoV4);
    if (!geoV4Promise) {
      geoV4Promise = loadResource('ip-geo-v4.json', (records) => new IpIndexV4(records))
        .then((index) => {
          geoV4 = index;
          return index;
        })
        .catch((err) => {
          geoV4Promise = null;
          throw err;
        });
    }
    return geoV4Promise;
  }
  if (geoV6) return Promise.resolve(geoV6);
  if (!geoV6Promise) {
    geoV6Promise = loadResource('ip-geo-v6.json', (records) => new IpIndexV6(records))
      .then((index) => {
        geoV6 = index;
        return index;
      })
      .catch((err) => {
        geoV6Promise = null;
        throw err;
      });
  }
  return geoV6Promise;
}

function ensureAsn(version: 4 | 6): Promise<IpIndexV4 | IpIndexV6> {
  if (version === 4) {
    if (asnV4) return Promise.resolve(asnV4);
    if (!asnV4Promise) {
      asnV4Promise = loadResource('ip-asn-v4.json', (records) => new IpIndexV4(records))
        .then((index) => {
          asnV4 = index;
          return index;
        })
        .catch((err) => {
          asnV4Promise = null;
          throw err;
        });
    }
    return asnV4Promise;
  }
  if (asnV6) return Promise.resolve(asnV6);
  if (!asnV6Promise) {
    asnV6Promise = loadResource('ip-asn-v6.json', (records) => new IpIndexV6(records))
      .then((index) => {
        asnV6 = index;
        return index;
      })
      .catch((err) => {
        asnV6Promise = null;
        throw err;
      });
  }
  return asnV6Promise;
}

async function handleQueryDomain(id: number, domain: string): Promise<void> {
  const index = await ensureDomains();
  const result: DomainCheckResult = { hits: index.match(domain) };
  post({ type: 'result', id, ok: true, result });
}

async function handleQueryFuzzy(id: number, needle: string): Promise<void> {
  const index = await ensureDomains();
  const result: FuzzyCheckResult = { hits: index.search(needle) };
  post({ type: 'result', id, ok: true, result });
}

async function handleQueryIp(
  id: number,
  version: 4 | 6,
  startRaw: string,
  prefix: number,
  includeAsn: boolean,
): Promise<void> {
  if (version === 4) {
    const start = Number(startRaw) >>> 0;
    const [geoIndex, asnIndex] = await Promise.all([
      ensureGeo(4) as Promise<IpIndexV4>,
      includeAsn ? (ensureAsn(4) as Promise<IpIndexV4>) : Promise.resolve(null),
    ]);
    const result: IpCheckResult = {
      geo: geoIndex.match(start, prefix),
      asn: asnIndex ? asnIndex.match(start, prefix) : [],
      asnLoaded: Boolean(asnIndex),
    };
    post({ type: 'result', id, ok: true, result });
    return;
  }
  const start = BigInt(startRaw);
  const [geoIndex, asnIndex] = await Promise.all([
    ensureGeo(6) as Promise<IpIndexV6>,
    includeAsn ? (ensureAsn(6) as Promise<IpIndexV6>) : Promise.resolve(null),
  ]);
  const result: IpCheckResult = {
    geo: geoIndex.match(start, prefix),
    asn: asnIndex ? asnIndex.match(start, prefix) : [],
    asnLoaded: Boolean(asnIndex),
  };
  post({ type: 'result', id, ok: true, result });
}

async function handle(request: Exclude<WorkerRequest, { type: 'init' }>): Promise<void> {
  try {
    if (request.type === 'query-domain') {
      await handleQueryDomain(request.id, request.domain);
    } else if (request.type === 'query-fuzzy') {
      await handleQueryFuzzy(request.id, request.needle);
    } else if (request.type === 'query-ip') {
      await handleQueryIp(request.id, request.version, request.start, request.prefix, request.includeAsn);
    }
  } catch (err) {
    post({ type: 'result', id: request.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  if (message.type === 'init') {
    dataBase = message.dataBase;
    return;
  }
  void handle(message);
};
