/**
 * Input parsing / normalization for the verifier.
 * Everything here is pure and shared by the UI, the Web Worker and unit tests.
 */

export type QueryType = 'domain' | 'ip' | 'asn' | 'fuzzy';

export interface DomainQuery {
  type: 'domain';
  input: string;
  /** normalized, lower-case, punycode hostname */
  value: string;
}

export interface IpQuery {
  type: 'ip';
  input: string;
  version: 4 | 6;
  /** normalized IP, or network address/prefix for CIDR input */
  value: string;
  address: string;
  isCidr: boolean;
  prefix: number;
}

export interface AsnQuery {
  type: 'asn';
  input: string;
  asn: number;
  /** AS13335 */
  value: string;
}

export interface FuzzyQuery {
  type: 'fuzzy';
  input: string;
  /** trimmed keyword used for substring search across rule-sets */
  value: string;
}

export type ParsedQuery = DomainQuery | IpQuery | AsnQuery | FuzzyQuery;

export interface DetectResult {
  query?: ParsedQuery;
  error?: string;
}

const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;

export function parseIPv4(input: string): number | null {
  const parts = input.split('.');
  if (parts.length !== 4) return null;
  let out = 0;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    out = out * 256 + n;
  }
  return out;
}

/** Lenient + fast variant used for trusted upstream data inside the worker. */
export function parseIPv4Fast(input: string): number | null {
  let out = 0;
  let part = 0;
  let digits = 0;
  let dots = 0;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    if (c === 46) {
      if (digits === 0 || part > 255) return null;
      out = out * 256 + part;
      part = 0;
      digits = 0;
      dots += 1;
    } else if (c >= 48 && c <= 57) {
      part = part * 10 + (c - 48);
      digits += 1;
      if (digits > 3) return null;
    } else {
      return null;
    }
  }
  if (dots !== 3 || digits === 0 || part > 255) return null;
  return out * 256 + part;
}

export function formatIPv4(value: number): string {
  return `${(value >>> 24) & 255}.${(value >>> 16) & 255}.${(value >>> 8) & 255}.${value & 255}`;
}

function parseIPv6Groups(input: string): number[] | null {
  if (input === '') return [];
  const parts = input.split(':');
  const groups: number[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part) return null;
    if (part.includes('.')) {
      if (i !== parts.length - 1) return null;
      const v4 = parseIPv4(part);
      if (v4 === null) return null;
      groups.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
    } else {
      if (part.length > 4 || !/^[0-9a-f]+$/.test(part)) return null;
      groups.push(parseInt(part, 16));
    }
  }
  return groups;
}

/** Parse an IPv6 address into an unsigned 128-bit BigInt. Returns null when invalid. */
export function parseIPv6(raw: string): bigint | null {
  if (!raw || !raw.includes(':')) return null;
  const input = raw.toLowerCase();
  // Zone identifiers such as fe80::1%eth0 are not valid DNS-rule targets.
  if (input.includes('%') || input.includes('[') || input.includes(']')) return null;
  const doubleColon = input.indexOf('::');
  let groups: number[];
  if (doubleColon !== -1) {
    if (input.indexOf('::', doubleColon + 1) !== -1) return null;
    const head = parseIPv6Groups(input.slice(0, doubleColon));
    const tail = parseIPv6Groups(input.slice(doubleColon + 2));
    if (!head || !tail) return null;
    const missing = 8 - head.length - tail.length;
    if (missing < 1) return null;
    groups = [...head, ...new Array<number>(missing).fill(0), ...tail];
  } else {
    const parsed = parseIPv6Groups(input);
    if (!parsed || parsed.length !== 8) return null;
    groups = parsed;
  }
  let value = 0n;
  for (const group of groups) value = (value << 16n) | BigInt(group);
  return value;
}

/** RFC 5952 style canonical text form (lower-case, longest zero run compressed). */
export function formatIPv6(value: bigint): string {
  const groups: number[] = [];
  for (let i = 7; i >= 0; i -= 1) {
    groups.push(Number((value >> BigInt(i * 16)) & 0xffffn));
  }
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (groups[i] !== 0) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < 8 && groups[j] === 0) j += 1;
    if (j - i > bestLen && j - i >= 2) {
      bestStart = i;
      bestLen = j - i;
    }
    i = j;
  }
  if (bestStart === -1) return groups.map((g) => g.toString(16)).join(':');
  const left = groups.slice(0, bestStart).map((g) => g.toString(16)).join(':');
  const right = groups.slice(bestStart + bestLen).map((g) => g.toString(16)).join(':');
  return `${left}::${right}`;
}

export interface IpDetails {
  version: 4 | 6;
  /** normalized address (network address when CIDR) */
  address: string;
  isCidr: boolean;
  prefix: number;
  /** inclusive start / end of the queried range, as stringified integers */
  start: string;
  end: string;
}

/** Parse an IP or CIDR. Returns normalized details, or null when invalid. */
export function parseIpDetails(raw: string): IpDetails | null {
  const input = raw.trim();
  if (!input) return null;
  const slash = input.indexOf('/');
  const addrPart = slash === -1 ? input : input.slice(0, slash);
  const prefixPart = slash === -1 ? null : input.slice(slash + 1);
  const isV6 = addrPart.includes(':');
  if (prefixPart !== null && !/^\d{1,3}$/.test(prefixPart)) return null;
  const bits = isV6 ? 128 : 32;
  const prefix = prefixPart === null ? bits : Number(prefixPart);
  if (prefix < 0 || prefix > bits) return null;

  if (!isV6) {
    const ip = parseIPv4(addrPart);
    if (ip === null) return null;
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const start = (ip & mask) >>> 0;
    const end = (start | (~mask >>> 0)) >>> 0;
    return {
      version: 4,
      address: formatIPv4(start),
      isCidr: prefixPart !== null,
      prefix,
      start: String(start),
      end: String(end),
    };
  }

  const ip = parseIPv6(addrPart);
  if (ip === null) return null;
  const all = (1n << 128n) - 1n;
  const mask = prefix === 0 ? 0n : all ^ ((1n << BigInt(128 - prefix)) - 1n);
  const start = ip & mask;
  const end = start | (all ^ mask);
  return {
    version: 6,
    address: formatIPv6(start),
    isCidr: prefixPart !== null,
    prefix,
    start: start.toString(),
    end: end.toString(),
  };
}

export function parseIpQuery(raw: string): IpQuery | null {
  const details = parseIpDetails(raw);
  if (!details) return null;
  return {
    type: 'ip',
    input: raw,
    version: details.version,
    value: `${details.address}/${details.prefix}`,
    address: details.address,
    isCidr: details.isCidr,
    prefix: details.prefix,
  };
}

export function parseAsnQuery(raw: string, allowBare = false): AsnQuery | null {
  const input = raw.trim();
  const match = allowBare ? /^(?:as\s*)?(\d{1,10})$/i.exec(input) : /^as\s*(\d{1,10})$/i.exec(input);
  if (!match) return null;
  const asn = Number(match[1]);
  if (!Number.isSafeInteger(asn) || asn < 1 || asn > 4294967295) return null;
  return { type: 'asn', input: raw, asn, value: `AS${asn}` };
}

/** Longest keyword accepted by the fuzzy search (guards against pasted junk). */
const FUZZY_MAX_LENGTH = 100;

/**
 * Parse a fuzzy keyword. Used when the user only remembers part of a domain
 * (`google`, `googleapis`, …). Leading rule syntax (`+.`, `*.`, `.`) is stripped
 * so pasted rule fragments work as keywords too.
 */
export function parseFuzzyQuery(raw: string): FuzzyQuery | null {
  let input = raw.trim();
  if (!input) return null;
  input = input.replace(/^(\+\.|\*\.|\.)/, '').trim();
  if (!input || input.length > FUZZY_MAX_LENGTH) return null;
  return { type: 'fuzzy', input: raw, value: input };
}

function toAsciiHostname(host: string): string | null {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Turn user input such as `https://Mail.Google.com:443/inbox`, `+.google.com` or `例子.中国`
 * into a normalized ASCII hostname. Returns null when the input is not a valid hostname.
 */
export function parseDomainQuery(raw: string): DomainQuery | null {
  let input = raw.trim();
  if (!input) return null;
  const hadScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(input);
  if (!hadScheme) {
    // Strip rule syntax users may paste from a rule-set.
    input = input.replace(/^(\+\.|\*\.|\.)/, '');
  }
  let host: string | null;
  if (hadScheme) {
    try {
      host = new URL(input).hostname.toLowerCase();
    } catch {
      return null;
    }
  } else {
    host = toAsciiHostname(input);
  }
  if (!host) return null;
  host = host.replace(/\.+$/, '');
  if (!host || host.startsWith('[') || host.includes(']') || host.includes('%')) return null;
  if (host.length > 253) return null;
  if (parseIPv4(host) !== null) return null;
  const labels = host.split('.');
  for (const label of labels) {
    if (!label || label.length > 63) return null;
    if (!/^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?$/.test(label)) return null;
  }
  return { type: 'domain', input: raw, value: host };
}

export type ForcedType = 'auto' | QueryType;

/** Detect the query type and parse/normalize the input. */
export function detectQuery(raw: string, forced: ForcedType = 'auto'): DetectResult {
  const input = raw.trim();
  if (!input) return { error: '请输入要验证的内容' };

  if (forced === 'domain') {
    const query = parseDomainQuery(input);
    return query ? { query } : { error: '请输入有效的域名或网址，例如 google.com' };
  }
  if (forced === 'ip') {
    const query = parseIpQuery(input);
    return query ? { query } : { error: '请输入有效的 IPv4 / IPv6 地址或 CIDR 网段，例如 8.8.8.8 或 1.1.1.0/24' };
  }
  if (forced === 'asn') {
    const query = parseAsnQuery(input, true);
    return query ? { query } : { error: '请输入有效的 AS 号，例如 AS13335 或 13335' };
  }
  if (forced === 'fuzzy') {
    const query = parseFuzzyQuery(input);
    return query ? { query } : { error: '请输入要模糊查找的关键词，例如 google' };
  }

  if (/\s/.test(input) && !/^as\s*\d+$/i.test(input)) {
    return { error: '输入中包含空格，请输入单个域名、IP、CIDR 或 AS 号；如需按关键词查找，请切换到「模糊查找」' };
  }
  if (/^as\s*\d+$/i.test(input)) {
    const query = parseAsnQuery(input);
    return query ? { query } : { error: 'AS 号格式不正确，示例：AS13335' };
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    // Looks like an IPv4 / CIDR but is invalid → give a precise message instead of treating it as a domain.
    if (/^\d+(?:\.\d+){3}(?:\/\d+)?$/.test(input) && !parseIpQuery(input)) {
      return { error: 'IPv4 地址或前缀长度无效，示例：8.8.8.8 或 1.1.1.0/24' };
    }
    const ip = parseIpQuery(input);
    if (ip) return { query: ip };
  }
  if (input.includes('://') || input.includes('.') || input.startsWith('+.')) {
    const domain = parseDomainQuery(input);
    if (domain) return { query: domain };
  }
  // Not a domain / IP / ASN — fall back to a fuzzy keyword search so partial
  // names like `google` still lead somewhere useful.
  if (!input.includes('://') && !/\s/.test(input)) {
    const fuzzy = parseFuzzyQuery(input);
    if (fuzzy) return { query: fuzzy };
  }
  return { error: '无法识别该输入，支持域名 / URL、IPv4 / IPv6 / CIDR、AS 号（如 AS13335），或切换到「模糊查找」按关键词搜索' };
}

/** Check whether an arbitrary string looks like a domain / IP / ASN (used by quick search). */
export function quickDetect(raw: string): QueryType | null {
  const input = raw.trim();
  if (!input) return null;
  if (/^as\s*\d+$/i.test(input)) return parseAsnQuery(input) ? 'asn' : null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) return parseDomainQuery(input) ? 'domain' : null;
  if (input.includes('.') || input.includes(':')) {
    if (parseIpQuery(input)) return 'ip';
    if (IPV4_RE.test(input)) return parseIpQuery(input) ? 'ip' : null;
    if (parseDomainQuery(input)) return 'domain';
  }
  return null;
}
