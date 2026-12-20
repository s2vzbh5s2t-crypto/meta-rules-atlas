import type { AsnCatalog, Catalog } from './types';

export function dataUrl(file: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}data/${file}`;
}

export async function fetchJson<T>(file: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(dataUrl(file), { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`无法加载 ${file}（HTTP ${res.status}）`);
  return (await res.json()) as T;
}

export function loadCatalog(signal?: AbortSignal): Promise<Catalog> {
  return fetchJson<Catalog>('catalog.json', signal);
}

export function loadAsnCatalog(): Promise<AsnCatalog> {
  return fetchJson<AsnCatalog>('asn.json');
}
