import { parseIpDetails, type DomainQuery, type IpQuery } from './query';
import type {
  DomainCheckResult,
  FuzzyCheckResult,
  IpCheckResult,
  ProgressKey,
  ProgressState,
  WorkerRequest,
  WorkerResponse,
} from './worker-types';

type ProgressListener = (key: ProgressKey, state: ProgressState, message?: string) => void;

type WorkerPayload =
  | Omit<Extract<WorkerRequest, { type: 'query-domain' }>, 'id'>
  | Omit<Extract<WorkerRequest, { type: 'query-fuzzy' }>, 'id'>
  | Omit<Extract<WorkerRequest, { type: 'query-ip' }>, 'id'>;

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
}

function resolveDataBase(): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return new URL(`${normalized}data/`, window.location.origin).href;
}

class MatcherClient {
  private worker: Worker | null = null;
  private sequence = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly listeners = new Set<ProgressListener>();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('../workers/matcher.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (message.type === 'progress') {
        for (const listener of this.listeners) listener(message.key, message.state, message.message);
        return;
      }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.ok) pending.resolve(message.result);
      else pending.reject(new Error(message.error));
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || '验证索引 Worker 运行失败');
      for (const pending of this.pending.values()) pending.reject(error);
      this.pending.clear();
      worker.terminate();
      if (this.worker === worker) this.worker = null;
    };
    worker.postMessage({ type: 'init', dataBase: resolveDataBase() } satisfies WorkerRequest);
    this.worker = worker;
    return worker;
  }

  private request<T>(payload: WorkerPayload): Promise<T> {
    const worker = this.ensureWorker();
    this.sequence += 1;
    const id = this.sequence;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      worker.postMessage({ ...payload, id } as WorkerRequest);
    });
  }

  onProgress(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  checkDomain(query: DomainQuery): Promise<DomainCheckResult> {
    return this.request<DomainCheckResult>({ type: 'query-domain', domain: query.value });
  }

  checkFuzzy(needle: string): Promise<FuzzyCheckResult> {
    return this.request<FuzzyCheckResult>({ type: 'query-fuzzy', needle });
  }

  checkIp(query: IpQuery, includeAsn: boolean): Promise<IpCheckResult> {
    const details = parseIpDetails(query.value);
    if (!details) return Promise.reject(new Error('IP 地址无效'));
    return this.request<IpCheckResult>({
      type: 'query-ip',
      version: details.version,
      start: details.start,
      prefix: details.prefix,
      includeAsn,
    });
  }
}

let client: MatcherClient | null = null;

export function getMatcherClient(): MatcherClient {
  if (!client) client = new MatcherClient();
  return client;
}
