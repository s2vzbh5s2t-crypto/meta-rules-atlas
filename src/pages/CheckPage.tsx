import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Checkbox,
  ContentSwitcher,
  InlineLoading,
  InlineNotification,
  Search,
  Switch,
  Tag,
  Tile,
} from '@carbon/react';
import {
  ArrowRight,
  CheckmarkFilled,
  Flash,
  Information,
  Renew,
  Search as SearchIcon,
  Time,
  WarningFilled,
} from '@carbon/icons-react';
import { AttrChips } from '../components/AttrChips';
import { CopyButton } from '../components/CopyButton';
import { KindIcon } from '../components/KindIcon';
import { useApp, useCatalog } from '../context/AppContext';
import { formatNumber } from '../lib/format';
import { KIND_META, collectionTitle } from '../lib/labels';
import { getMatcherClient } from '../lib/matcherClient';
import {
  detectQuery,
  type ForcedType,
  type ParsedQuery,
  type QueryType,
} from '../lib/query';
import {
  asnRowFromCatalog,
  type AsnRow,
  type Collection,
  type CollectionKind,
} from '../lib/types';
import {
  PROGRESS_LABELS,
  type DomainCheckResult,
  type FuzzyCheckResult,
  type IpCheckResult,
  type ProgressKey,
  type ProgressState,
} from '../lib/worker-types';

/* ------------------------------------------------------------------ */
/* Types & constants                                                    */
/* ------------------------------------------------------------------ */

type ProgressMap = Partial<Record<ProgressKey, { state: ProgressState; message?: string }>>;

type RunState =
  | { status: 'idle' }
  | { status: 'running'; key: string; query: ParsedQuery; progress: ProgressMap }
  | {
      status: 'done';
      key: string;
      query: ParsedQuery;
      domain?: DomainCheckResult;
      fuzzy?: FuzzyCheckResult;
      ip?: IpCheckResult;
    }
  | { status: 'error'; key: string; query: ParsedQuery; message: string };

interface NormalizedHit {
  key: string;
  kind: CollectionKind;
  /** collection id used to open the detail drawer */
  collectionId: string;
  name: string;
  title: string;
  rule: string;
  detail: string;
  variant: 'full' | 'lite';
  attrs: string[];
  matchType?: 'exact' | 'suffix';
  prefix?: number;
  collection?: Collection;
  /** fuzzy: how many rules of the collection contain the keyword */
  ruleCount?: number;
  /** fuzzy: representative matching rules (raw form) */
  rules?: string[];
  /** fuzzy: whether the keyword matched rules or just the collection name */
  matchKind?: 'rule' | 'name';
}

interface HistoryItem {
  q: string;
  type: QueryType;
}

const HISTORY_KEY = 'meta-rules-atlas:history';
const HIT_PAGE = 60;

const TYPE_OPTIONS: Array<{ value: ForcedType; label: string }> = [
  { value: 'auto', label: '自动识别' },
  { value: 'domain', label: '域名' },
  { value: 'ip', label: 'IP / CIDR' },
  { value: 'asn', label: 'ASN' },
  { value: 'fuzzy', label: '模糊查找' },
];

const SAMPLES = ['google.com', 'google', '8.8.8.8', '1.1.1.0/24', 'AS13335'];

const PLACEHOLDER: Record<ForcedType, string> = {
  auto: '输入域名、IP / CIDR 或 AS 号，例如 google.com、8.8.8.8、AS13335',
  domain: '输入域名或网址，例如 google.com 或 https://mail.google.com',
  ip: '输入 IPv4 / IPv6 地址或 CIDR，例如 8.8.8.8、1.1.1.0/24、2001:4860:4860::8888',
  asn: '输入 AS 号，例如 AS13335 或 13335',
  fuzzy: '输入记不全的关键词，例如 google、googleapis、bilibili',
};

const KIND_ORDER: Record<CollectionKind, number> = { geosite: 0, geoip: 1, asn: 2 };

const QUERY_TYPE_LABEL: Record<QueryType, string> = {
  domain: '域名',
  ip: 'IP',
  asn: 'ASN',
  fuzzy: '模糊',
};

const KIND_TAG_COLOR: Record<CollectionKind, 'blue' | 'teal' | 'purple'> = {
  geosite: 'blue',
  geoip: 'teal',
  asn: 'purple',
};

function parseForced(value: string | null): ForcedType {
  return value === 'domain' || value === 'ip' || value === 'asn' || value === 'fuzzy' ? value : 'auto';
}

function readHistory(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is HistoryItem => {
        if (!item || typeof item !== 'object') return false;
        const record = item as Record<string, unknown>;
        return (
          typeof record.q === 'string' &&
          (record.type === 'domain' || record.type === 'ip' || record.type === 'asn' || record.type === 'fuzzy')
        );
      })
      .slice(0, 6);
  } catch {
    return [];
  }
}

function writeHistory(items: HistoryItem[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 6)));
  } catch {
    /* storage may be unavailable (private mode) — ignore */
  }
}

function nearestAsns(nums: number[], target: number): number[] {
  let lo = 0;
  let hi = nums.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (nums[mid] === target) return [nums[mid]];
    if (nums[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  const out: number[] = [];
  if (lo < nums.length) out.push(nums[lo]);
  if (lo - 1 >= 0) out.push(nums[lo - 1]);
  return out;
}

/* ------------------------------------------------------------------ */
/* Small presentational helpers                                         */
/* ------------------------------------------------------------------ */

function ProgressRow({
  icon,
  label,
  file,
  stateText,
  stateType,
}: {
  icon: ReactNode;
  label: string;
  file: string;
  stateText: string;
  stateType: 'primary' | 'success' | 'danger' | 'tertiary';
}) {
  return (
    <div className="progress-row">
      <span className="progress-row-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="flex-1">
        <span className="cds--type-heading-01 progress-row-label">{label}</span>
        <span className="cds--type-helper-text-01 app-muted mono progress-row-file">{file}</span>
      </div>
      <span className={`cds--type-helper-text-01 progress-row-state progress-row-state--${stateType}`}>{stateText}</span>
    </div>
  );
}

function stateIcon(state: ProgressState | 'pending') {
  if (state === 'done') return <CheckmarkFilled size={16} className="status-icon status-icon--success" />;
  if (state === 'error') return <WarningFilled size={16} className="status-icon status-icon--danger" />;
  if (state === 'start') {
    return (
      <InlineLoading
        status="active"
        iconDescription="加载中"
        description=""
        className="progress-inline-loading"
      />
    );
  }
  return <Time size={16} className="app-icon-muted" />;
}

/** Renders `text` with every occurrence of `needle` wrapped in a highlight mark. */
function Highlighted({ text, needle }: { text: string; needle: string }) {
  const query = needle.trim().toLowerCase();
  if (!query) return <>{text}</>;
  const lower = text.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let key = 0;
  while (cursor < text.length) {
    const idx = lower.indexOf(query, cursor);
    if (idx === -1) {
      parts.push(text.slice(cursor));
      break;
    }
    if (idx > cursor) parts.push(text.slice(cursor, idx));
    parts.push(
      <mark key={key} className="hit-mark">
        {text.slice(idx, idx + query.length)}
      </mark>,
    );
    key += 1;
    cursor = idx + query.length;
  }
  return <>{parts}</>;
}

function ProgressPanel({
  query,
  progress,
  keys,
}: {
  query: ParsedQuery;
  progress: ProgressMap;
  keys: ProgressKey[];
}) {
  return (
    <Tile className="checker-panel" aria-live="polite">
      <div className="checker-panel-stack">
        <div className="inline-row checker-loading-head">
          <InlineLoading status="active" iconDescription="加载中" description="" className="checker-spinner" />
          <div className="flex-1">
            <h3 className="cds--type-heading-03">正在本地匹配索引</h3>
            <p className="cds--type-body-01 app-secondary">
              目标 <code className="inline-code">{query.value}</code> ·
              首次验证需要下载并构建索引，之后会缓存在浏览器内，速度会快很多。
            </p>
          </div>
        </div>
        <div className="progress-list">
          {keys.map((key) => {
            const item = progress[key];
            const state: ProgressState | 'pending' = item?.state ?? 'pending';
            return (
              <ProgressRow
                key={key}
                icon={stateIcon(state)}
                label={PROGRESS_LABELS[key]}
                file={key}
                stateText={
                  state === 'done'
                    ? '已就绪'
                    : state === 'error'
                      ? '加载失败'
                      : state === 'start'
                        ? '加载并构建索引中…'
                        : '等待中'
                }
                stateType={
                  state === 'done'
                    ? 'success'
                    : state === 'error'
                      ? 'danger'
                      : state === 'start'
                        ? 'primary'
                        : 'tertiary'
                }
              />
            );
          })}
        </div>
      </div>
    </Tile>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                 */
/* ------------------------------------------------------------------ */

export function CheckPage() {
  const { collectionMap, asnCatalog, asnError, loadAsn, openCollection } = useApp();
  const { meta } = useCatalog();
  const [searchParams, setSearchParams] = useSearchParams();

  const q = (searchParams.get('q') ?? '').trim();
  const forced = parseForced(searchParams.get('type'));
  const includeAsn = searchParams.get('asn') !== '0';

  const [inputValue, setInputValue] = useState(q);
  const [nonce, setNonce] = useState(0);
  const [runState, setRunState] = useState<RunState>({ status: 'idle' });
  const [history, setHistory] = useState<HistoryItem[]>(() => readHistory());
  const [hitKind, setHitKind] = useState<'all' | CollectionKind>('all');
  const [hitQuery, setHitQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(HIT_PAGE);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setInputValue(q);
  }, [q]);

  const detected = useMemo(() => detectQuery(q, forced), [q, forced]);
  const query = detected.query;
  const runKey = query ? `${query.type}:${query.value}${query.type === 'ip' && includeAsn ? ':asn' : ''}` : '';

  const applyQuery = useCallback(
    (raw: string, nextForced: ForcedType = forced, opts: { push?: boolean; asn?: boolean } = {}) => {
      const value = raw.trim();
      const next = new URLSearchParams(searchParams);
      if (value) {
        next.set('q', value);
      } else {
        next.delete('q');
        next.delete('asn');
      }
      if (nextForced === 'auto') next.delete('type');
      else next.set('type', nextForced);
      if (value && opts.asn !== undefined) {
        if (opts.asn) next.delete('asn');
        else next.set('asn', '0');
      }
      setSearchParams(next, { replace: !opts.push });
      if (value && value === q) setNonce((n) => n + 1);
    },
    [forced, q, searchParams, setSearchParams],
  );

  const rememberQuery = useCallback((raw: string, type: QueryType) => {
    const value = raw.trim();
    if (!value) return;
    setHistory((prev) => {
      const next = [{ q: value, type }, ...prev.filter((item) => item.q.toLowerCase() !== value.toLowerCase())].slice(0, 6);
      writeHistory(next);
      return next;
    });
  }, []);

  const submit = (raw?: string, nextForced: ForcedType = forced) => {
    const value = (raw ?? inputValue).trim();
    if (!value) {
      inputRef.current?.focus();
      setNonce((n) => n + 1);
      const next = new URLSearchParams(searchParams);
      next.delete('q');
      setSearchParams(next, { replace: false });
      return;
    }
    const result = detectQuery(value, nextForced);
    if (result.query) {
      rememberQuery(value, result.query.type);
      // Normalize the stored query so the URL is clean and shareable.
      const canonical = result.query.type === 'domain' ? value : result.query.value;
      applyQuery(canonical, nextForced, { push: true });
    } else {
      applyQuery(value, nextForced, { push: true });
    }
  };

  const chooseExample = (value: string) => {
    setInputValue(value);
    const parsed = detectQuery(value, 'auto').query;
    if (parsed) rememberQuery(value, parsed.type);
    applyQuery(parsed && parsed.type !== 'domain' ? parsed.value : value, 'auto', { push: true });
  };

  const handleTypeChange = (next: ForcedType) => {
    if (next === forced) return;
    const value = inputValue.trim();
    const parsed = value ? detectQuery(value, next).query : undefined;
    if (parsed) rememberQuery(value, parsed.type);
    applyQuery(parsed && parsed.type !== 'domain' ? parsed.value : value, next, { push: false });
  };

  /* ----------------------------- Worker run ----------------------------- */

  useEffect(() => {
    if (!query || query.type === 'asn') {
      setRunState({ status: 'idle' });
      return undefined;
    }
    const key = `${query.type}:${query.value}${query.type === 'ip' && includeAsn ? ':asn' : ''}`;
    let cancelled = false;
    let started = false;
    const progress: Partial<Record<ProgressKey, { state: ProgressState; message?: string }>> = {};
    const client = getMatcherClient();
    const off = client.onProgress((progressKey, state, message) => {
      progress[progressKey] = { state, message };
      if (started && !cancelled) {
        setRunState({ status: 'running', key, query, progress: { ...progress } });
      }
    });
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      started = true;
      setRunState({ status: 'running', key, query, progress: { ...progress } });
    }, 200);

    const promise: Promise<DomainCheckResult | FuzzyCheckResult | IpCheckResult> =
      query.type === 'domain'
        ? client.checkDomain(query)
        : query.type === 'fuzzy'
          ? client.checkFuzzy(query.value)
          : client.checkIp(query, includeAsn);

    promise
      .then((result) => {
        if (cancelled) return;
        window.clearTimeout(timer);
        if (query.type === 'domain') {
          setRunState({ status: 'done', key, query, domain: result as DomainCheckResult });
        } else if (query.type === 'fuzzy') {
          setRunState({ status: 'done', key, query, fuzzy: result as FuzzyCheckResult });
        } else {
          setRunState({ status: 'done', key, query, ip: result as IpCheckResult });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        window.clearTimeout(timer);
        setRunState({ status: 'error', key, query, message: err instanceof Error ? err.message : '验证失败，请稍后重试' });
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      off();
    };
    // `detected` is derived from q + forced; depending on it keeps the run in sync with the URL.
  }, [q, forced, includeAsn, nonce, detected]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------- ASN load ------------------------------ */

  const asnQueryNum = query?.type === 'asn' ? query.asn : null;
  useEffect(() => {
    if (asnQueryNum === null || asnCatalog) return;
    void loadAsn().catch(() => undefined);
  }, [asnQueryNum, asnCatalog, loadAsn, nonce]);

  const asnRow: AsnRow | null = useMemo(() => {
    if (asnQueryNum === null || !asnCatalog) return null;
    return asnRowFromCatalog(asnCatalog, asnQueryNum);
  }, [asnQueryNum, asnCatalog]);

  const nearest = useMemo(() => {
    if (asnQueryNum === null || !asnCatalog || asnRow) return [];
    return nearestAsns(asnCatalog.nums, asnQueryNum);
  }, [asnQueryNum, asnCatalog, asnRow]);

  /* --------------------------- Normalize hits --------------------------- */

  const activeRun = runState.status !== 'idle' && runState.key === runKey ? runState : null;

  const hits = useMemo<NormalizedHit[]>(() => {
    if (!query || !activeRun || activeRun.status !== 'done') return [];
    if (activeRun.query.type === 'domain' && activeRun.domain) {
      const out: NormalizedHit[] = activeRun.domain.hits.map((hit) => {
        const collection = collectionMap.get(hit.id);
        return {
          key: `${hit.id}:${hit.rule}:${hit.matchType}`,
          kind: 'geosite',
          collectionId: hit.id,
          name: collection?.name ?? hit.id.replace(/^geosite(-lite)?\//, ''),
          title: collection ? collectionTitle(collection) : '',
          rule: hit.rule,
          detail: hit.matchType === 'exact' ? '精确匹配 · 仅命中该域名本身' : '子域通配 · 命中该域名及其全部子域',
          variant: collection?.variant ?? 'full',
          attrs: collection?.attrs ?? [],
          matchType: hit.matchType,
          collection,
        };
      });
      out.sort(compareHits);
      return out;
    }
    if (activeRun.query.type === 'fuzzy' && activeRun.fuzzy) {
      const needle = activeRun.query.value.toLowerCase();
      const out: NormalizedHit[] = activeRun.fuzzy.hits.map((hit) => {
        const collection = collectionMap.get(hit.id);
        return {
          key: `fuzzy:${hit.id}`,
          kind: 'geosite',
          collectionId: hit.id,
          name: collection?.name ?? hit.id.replace(/^geosite(-lite)?\//, ''),
          title: collection ? collectionTitle(collection) : '',
          rule: hit.rules[0] ?? '',
          detail: `共 ${formatNumber(hit.count)} 条规则包含该关键词`,
          variant: collection?.variant ?? (hit.id.startsWith('geosite-lite/') ? 'lite' : 'full'),
          attrs: collection?.attrs ?? [],
          collection,
          ruleCount: hit.count,
          rules: hit.rules,
          matchKind: 'rule',
        };
      });
      out.sort((a, b) => (b.ruleCount ?? 0) - (a.ruleCount ?? 0) || a.name.localeCompare(b.name, 'en', { numeric: true }));

      // Collections whose name / title carries the keyword but whose rules do not.
      const seen = new Set(out.map((hit) => hit.collectionId));
      const nameHits: NormalizedHit[] = [];
      for (const [id, collection] of collectionMap) {
        if (seen.has(id) || nameHits.length >= 50) continue;
        const hay = `${id} ${collection.name} ${collectionTitle(collection)}`.toLowerCase();
        if (!hay.includes(needle)) continue;
        nameHits.push({
          key: `fuzzy-name:${id}`,
          kind: collection.kind,
          collectionId: id,
          name: collection.name,
          title: collectionTitle(collection),
          rule: '',
          detail: '集合名称包含该关键词',
          variant: collection.variant,
          attrs: collection.attrs,
          collection,
          matchKind: 'name',
        });
      }
      nameHits.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
      return [...out, ...nameHits];
    }
    if (activeRun.query.type === 'ip' && activeRun.ip) {
      const version = activeRun.query.version;
      const fullBits = version === 4 ? 32 : 128;
      const geo: NormalizedHit[] = activeRun.ip.geo.map((hit) => {
        const collection = collectionMap.get(hit.id);
        return {
          key: `${hit.id}:${hit.rule}`,
          kind: 'geoip',
          collectionId: hit.id,
          name: collection?.name ?? hit.id.replace(/^geoip(-lite)?\//, ''),
          title: collection ? collectionTitle(collection) : '',
          rule: hit.rule,
          detail: hit.prefix === fullBits ? '完整包含该地址' : `网段包含 · 覆盖 /${hit.prefix} 网段`,
          variant: collection?.variant ?? 'full',
          attrs: [],
          prefix: hit.prefix,
          collection,
        };
      });
      const asn: NormalizedHit[] = activeRun.ip.asn.map((hit) => ({
        key: `asn:${hit.id}:${hit.rule}`,
        kind: 'asn',
        collectionId: `asn/${hit.id}`,
        name: hit.id,
        title: '自治系统',
        rule: hit.rule,
        detail: hit.prefix === fullBits ? 'ASN 网段包含该地址' : `ASN 网段包含 · 覆盖 /${hit.prefix}`,
        variant: 'full',
        attrs: [],
        prefix: hit.prefix,
      }));
      return [...geo.sort(compareHits), ...asn.sort(compareHits)];
    }
    return [];
  }, [query, activeRun, collectionMap]);

  const kindCounts = useMemo(() => {
    const counts: Record<CollectionKind, number> = { geosite: 0, geoip: 0, asn: 0 };
    for (const hit of hits) counts[hit.kind] += 1;
    return counts;
  }, [hits]);

  const filteredHits = useMemo(() => {
    const tokens = hitQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return hits.filter((hit) => {
      if (hitKind !== 'all' && hit.kind !== hitKind) return false;
      if (!tokens.length) return true;
      const hay = `${hit.name} ${hit.title} ${hit.rule} ${(hit.rules ?? []).join(' ')} ${hit.collectionId} ${hit.attrs.map((a) => `@${a}`).join(' ')}`.toLowerCase();
      return tokens.every((token) => hay.includes(token));
    });
  }, [hits, hitKind, hitQuery]);

  // Reset view controls whenever a new result arrives.
  useEffect(() => {
    setHitKind('all');
    setHitQuery('');
    setVisibleCount(HIT_PAGE);
  }, [runKey]);

  /* ------------------------------ Render ------------------------------- */

  const renderEmpty = () => {
    if (!history.length) return null;
    return (
      <div className="inline-row checker-history">
        <span className="inline-row checker-history-label">
          <Time size={16} className="app-icon-muted" aria-hidden="true" />
          <span className="cds--type-helper-text-01 app-muted">最近验证</span>
        </span>
        {history.map((item) => (
          <Button
            key={`${item.type}:${item.q}`}
            kind="tertiary"
            size="sm"
            onClick={() => chooseExample(item.q)}
          >
            <span className="mono">{item.q}</span>
            <span className="cds--type-helper-text-01 app-muted checker-history-type">
              {QUERY_TYPE_LABEL[item.type]}
            </span>
          </Button>
        ))}
      </div>
    );
  };

  const renderInvalid = (message: string) => (
    <Tile className="checker-panel">
      <div className="checker-panel-stack">
        <InlineNotification
          kind="error"
          title="无法识别这个输入"
          subtitle={message}
          lowContrast
          hideCloseButton
          className="checker-notification"
        />
        <div className="inline-row checker-sample-row">
          <span className="cds--type-helper-text-01 app-muted">可以试试：</span>
          {SAMPLES.map((sample) => (
            <Button
              key={sample}
              kind="tertiary"
              size="sm"
              className="mono"
              onClick={() => chooseExample(sample)}
            >
              {sample}
            </Button>
          ))}
        </div>
      </div>
    </Tile>
  );

  const renderAsn = () => {
    if (!query || query.type !== 'asn') return null;
    if (!asnCatalog && !asnError) {
      return (
        <Tile className="checker-panel" aria-live="polite">
          <div className="checker-panel-stack">
            <div className="inline-row checker-loading-head">
              <InlineLoading status="active" iconDescription="加载中" description="" className="checker-spinner" />
              <div className="flex-1">
                <h3 className="cds--type-heading-03">正在加载 ASN 目录</h3>
                <p className="cds--type-body-01 app-secondary">首次查询需加载约 1.2 MB 的 ASN 目录。</p>
              </div>
            </div>
            <ProgressRow
              icon={<InlineLoading status="active" iconDescription="加载中" description="" className="progress-inline-loading" />}
              label="ASN 集合目录"
              file="asn.json"
              stateText="下载中…"
              stateType="primary"
            />
          </div>
        </Tile>
      );
    }
    if (!asnCatalog && asnError) {
      return (
        <Tile className="checker-panel">
          <div className="checker-panel-stack">
            <InlineNotification
              kind="error"
              title="ASN 目录加载失败"
              subtitle={asnError}
              lowContrast
              hideCloseButton
              className="checker-notification"
            />
            <div>
              <Button kind="primary" renderIcon={Renew} onClick={() => void loadAsn().catch(() => undefined)}>
                重新加载
              </Button>
            </div>
          </div>
        </Tile>
      );
    }
    if (asnRow) {
      return (
        <Tile className="checker-panel">
          <div className="row-between checker-result-head">
            <div className="inline-row checker-result-heading">
              <span className="checker-badge checker-badge--green" aria-hidden="true">
                <CheckmarkFilled size={20} />
              </span>
              <div>
                <h3 className="cds--type-heading-03 checker-result-title">
                  <span className="mono">{asnRow.name}</span> 拥有独立的网段集合
                </h3>
                <p className="cds--type-body-01 app-secondary checker-result-desc">
                  共收录 <strong>{formatNumber(asnRow.count)}</strong> 条 CIDR 网段
                </p>
              </div>
            </div>
            <Button kind="primary" renderIcon={ArrowRight} onClick={() => openCollection(asnRow.id)}>
              查看集合详情
            </Button>
          </div>
        </Tile>
      );
    }
    return (
      <div className="checker-stack">
        <Tile className="checker-panel">
          <div className="inline-row checker-result-heading">
            <span className="checker-badge checker-badge--gray" aria-hidden="true">
              <SearchIcon size={20} />
            </span>
            <div>
              <h3 className="cds--type-heading-03 checker-result-title">
                ASN 目录中没有 <span className="mono">{query.value}</span>
              </h3>
              <p className="cds--type-body-01 app-secondary checker-result-desc">
                当前快照的 {formatNumber(meta.counts.asn)} 个 ASN 集合均未匹配该编号。
              </p>
            </div>
          </div>
        </Tile>
        {nearest.length > 0 && (
          <div className="inline-row checker-sample-row">
            <span className="cds--type-body-01 app-secondary">编号最接近的已有集合：</span>
            {nearest.map((num) => (
              <Button
                key={num}
                kind="tertiary"
                size="sm"
                className="mono"
                onClick={() => chooseExample(`AS${num}`)}
              >
                AS{num}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderWorkerState = () => {
    if (!query || query.type === 'asn') return null;
    const keys: ProgressKey[] =
      query.type === 'domain' || query.type === 'fuzzy'
        ? ['domains.json']
        : query.version === 4
          ? includeAsn
            ? ['ip-geo-v4.json', 'ip-asn-v4.json']
            : ['ip-geo-v4.json']
          : includeAsn
            ? ['ip-geo-v6.json', 'ip-asn-v6.json']
            : ['ip-geo-v6.json'];

    if (!activeRun || activeRun.status === 'running') {
      return (
        <ProgressPanel
          query={query}
          keys={keys}
          progress={activeRun?.status === 'running' ? activeRun.progress : {}}
        />
      );
    }
    if (activeRun.status === 'error') {
      return (
        <Tile className="checker-panel">
          <div className="checker-panel-stack">
            <InlineNotification
              kind="error"
              title="索引加载或匹配失败"
              subtitle={activeRun.message}
              lowContrast
              hideCloseButton
              className="checker-notification"
            />
            <div>
              <Button kind="tertiary" renderIcon={Renew} onClick={() => setNonce((n) => n + 1)}>
                重试
              </Button>
            </div>
          </div>
        </Tile>
      );
    }

    // Done
    const isDomain = activeRun.query.type === 'domain';
    const isFuzzy = activeRun.query.type === 'fuzzy';
    const ipResult = activeRun.ip;
    const total = hits.length;
    const queryLabel = activeRun.query.value;
    const copyText = hits
      .map((hit) =>
        hit.matchKind
          ? `${KIND_META[hit.kind].label}\t${hit.collectionId}\t${
              hit.matchKind === 'name' ? '名称匹配' : `${hit.ruleCount ?? 0} 条规则`
            }\t${(hit.rules ?? []).join(' ')}`
          : `${KIND_META[hit.kind].label}\t${hit.collectionId}\t${hit.rule}`,
      )
      .join('\n');

    const fuzzyRuleHits = isFuzzy ? hits.filter((hit) => hit.matchKind === 'rule') : [];
    const fuzzyNameHits = isFuzzy ? hits.filter((hit) => hit.matchKind === 'name') : [];
    const fuzzyRuleTotal = fuzzyRuleHits.reduce((sum, hit) => sum + (hit.ruleCount ?? 0), 0);

    const asnSkipped = Boolean(ipResult && !ipResult.asnLoaded && !includeAsn);
    const kindChips: Array<{ key: 'all' | CollectionKind; label: string; count: number }> = [
      { key: 'all', label: '全部', count: hits.length },
      ...(['geosite', 'geoip', 'asn'] as const)
        .filter((kind) => kindCounts[kind] > 0)
        .map((kind) => ({ key: kind as 'all' | CollectionKind, label: KIND_META[kind].label, count: kindCounts[kind] })),
    ];
    const hitKindIndex = Math.max(
      0,
      kindChips.findIndex((chip) => chip.key === hitKind),
    );

    return (
      <div className="checker-stack">
        <Tile className="checker-panel">
          <div className="row-between checker-result-head">
            <div className="inline-row checker-result-heading">
              <span className={`checker-badge ${total > 0 ? 'checker-badge--green' : 'checker-badge--gray'}`} aria-hidden="true">
                {total > 0 ? <CheckmarkFilled size={20} /> : <SearchIcon size={20} />}
              </span>
              <div>
                <h3 className="cds--type-heading-03 checker-result-title">
                  {total > 0 ? (
                    isFuzzy ? (
                      <>
                        <span className="mono">{queryLabel}</span> 模糊匹配到{' '}
                        <span className="checker-success-count">{formatNumber(total)}</span> 个集合
                      </>
                    ) : (
                      <>
                        <span className="mono">{queryLabel}</span> 命中{' '}
                        <span className="checker-success-count">{formatNumber(total)}</span> 个集合
                      </>
                    )
                  ) : isFuzzy ? (
                    <>
                      没有集合包含关键词 <span className="mono">{queryLabel}</span>
                    </>
                  ) : (
                    <>
                      未找到收录 <span className="mono">{queryLabel}</span> 的集合
                    </>
                  )}
                </h3>
                {isFuzzy && total > 0 && (
                  <p className="cds--type-body-01 app-secondary checker-result-desc">
                    共 <strong>{formatNumber(fuzzyRuleTotal)}</strong> 条规则包含该关键词，分布于{' '}
                    <strong>{formatNumber(fuzzyRuleHits.length)}</strong> 个集合
                    {fuzzyNameHits.length > 0 && (
                      <>，另有 <strong>{formatNumber(fuzzyNameHits.length)}</strong> 个集合名称匹配</>
                    )}
                  </p>
                )}
                {asnSkipped && (
                  <p className="cds--type-body-01 app-secondary checker-result-desc">本次未检查 ASN 集合</p>
                )}
              </div>
            </div>
            <div className="inline-row checker-result-actions">
              {total > 0 && (
                <CopyButton text={copyText} label="复制命中清单" message={`已复制 ${total} 条命中记录`} />
              )}
              <Button kind="tertiary" renderIcon={Renew} onClick={() => setNonce((n) => n + 1)}>
                重新验证
              </Button>
            </div>
          </div>
        </Tile>

        {total === 0 ? (
          <Tile className="checker-panel">
            <div className="empty-state">
              <h3 className="cds--type-heading-02">
                {isFuzzy ? '没有找到包含这个关键词的集合' : '没有集合收录这个目标'}
              </h3>
              <p className="cds--type-body-01 app-muted empty-state-copy">
                {isFuzzy
                  ? '换个更短或更常见的关键词试试，例如只输入 googleapis；也可以切换到精确验证。'
                  : isDomain
                    ? '可以尝试去掉子域，或切换输入类型。'
                    : '可以切换输入类型或试试示例。'}
              </p>
              <div className="inline-row empty-state-actions">
                {isFuzzy ? (
                  <>
                    <Button size="sm" kind="tertiary" onClick={() => handleTypeChange('domain')}>
                      按域名精确验证
                    </Button>
                    <Button size="sm" kind="tertiary" onClick={() => setNonce((n) => n + 1)}>
                      重新验证
                    </Button>
                  </>
                ) : isDomain ? (
                  <>
                    {queryLabel.split('.').length > 2 && (
                      <Button
                        size="sm"
                        kind="tertiary"
                        onClick={() => {
                          const parent = queryLabel.split('.').slice(1).join('.');
                          setInputValue(parent);
                          applyQuery(parent, forced, { push: true });
                        }}
                      >
                        验证上级域名 {queryLabel.split('.').slice(1).join('.')}
                      </Button>
                    )}
                    <Button size="sm" kind="tertiary" onClick={() => handleTypeChange('domain')}>
                      切换输入类型
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" kind="tertiary" onClick={() => setNonce((n) => n + 1)}>
                      重新验证
                    </Button>
                    <Button
                      size="sm"
                      kind="tertiary"
                      onClick={() => applyQuery('11.0.0.1', 'auto', { push: true })}
                    >
                      试试示例 IP
                    </Button>
                  </>
                )}
              </div>
            </div>
          </Tile>
        ) : (
          <Tile className="checker-panel">
            <div className="checker-panel-stack">
              <div className="row-between checker-hits-toolbar">
                <ContentSwitcher
                  size="sm"
                  selectedIndex={hitKindIndex}
                  onChange={({ index }) => {
                    const chip = kindChips[index ?? 0];
                    setHitKind(chip.key);
                    setVisibleCount(HIT_PAGE);
                  }}
                  aria-label="命中类型"
                >
                  {kindChips.map((chip) => (
                    <Switch key={chip.key} name={chip.key}>
                      <span>
                        {chip.label}{' '}
                        <span className="hit-tab-count">{formatNumber(chip.count)}</span>
                      </span>
                    </Switch>
                  ))}
                </ContentSwitcher>
                <div className="hits-search">
                  <Search
                    id="hits-filter"
                    size="md"
                    labelText="在命中结果中筛选集合名或规则"
                    placeholder="在命中结果中筛选集合名或规则"
                    value={hitQuery}
                    onChange={(event) => {
                      setHitQuery(event.target.value);
                      setVisibleCount(HIT_PAGE);
                    }}
                    onClear={() => {
                      setHitQuery('');
                      setVisibleCount(HIT_PAGE);
                    }}
                    closeButtonLabelText="清空结果内搜索"
                  />
                </div>
              </div>

              {filteredHits.length === 0 ? (
                <div className="empty-state">
                  <h3 className="cds--type-heading-02">没有满足筛选条件的命中</h3>
                  <p className="cds--type-body-01 app-muted empty-state-copy">试试清空结果内搜索或切换命中类型。</p>
                  <div className="inline-row empty-state-actions">
                    <Button
                      size="sm"
                      kind="tertiary"
                      onClick={() => {
                        setHitQuery('');
                        setHitKind('all');
                      }}
                    >
                      清空筛选
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <ul className="hit-list">
                    {filteredHits.slice(0, visibleCount).map((hit) => (
                      <li key={hit.key}>
                        <button
                          type="button"
                          className="hit-row"
                          aria-label={`查看集合 ${hit.name} 的详情`}
                          onClick={() => openCollection(hit.collectionId)}
                        >
                          <KindIcon kind={hit.kind} size="md" />
                          <span className="flex-1 hit-main">
                            <span className="hit-title-line">
                              <span className="mono hit-name">
                                {hit.matchKind === 'name' ? (
                                  <Highlighted text={hit.name} needle={activeRun.query.value} />
                                ) : (
                                  hit.name
                                )}
                              </span>
                              {hit.variant === 'lite' && (
                                <Tag type="magenta" size="sm">
                                  LITE
                                </Tag>
                              )}
                              {hit.title && hit.title.toLowerCase() !== hit.name.toLowerCase() && (
                                <span className="cds--type-helper-text-01 app-secondary">{hit.title}</span>
                              )}
                              <AttrChips attrs={hit.attrs} size="sm" />
                            </span>
                            {hit.matchKind ? (
                              <span className="hit-rule-line">
                                <span className="cds--type-helper-text-01 app-muted">
                                  {hit.matchKind === 'name'
                                    ? '集合名称包含该关键词'
                                    : `包含 ${formatNumber(hit.ruleCount ?? 0)} 条相关规则`}
                                </span>
                                {hit.matchKind === 'rule' && (hit.rules ?? []).length > 0 && (
                                  <span className="hit-samples">
                                    {(hit.rules ?? []).slice(0, 3).map((rule) => (
                                      <code key={rule} className="inline-code mono">
                                        <Highlighted text={rule} needle={activeRun.query.value} />
                                      </code>
                                    ))}
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="hit-rule-line">
                                <span className="cds--type-helper-text-01 app-muted">命中规则</span>
                                <code className="inline-code mono">{hit.rule}</code>
                                <span className="cds--type-helper-text-01 app-muted">{hit.detail}</span>
                              </span>
                            )}
                          </span>
                          <span className="inline-row hit-right">
                            <Tag type={KIND_TAG_COLOR[hit.kind]} size="sm">
                              {hit.matchKind === 'rule'
                                ? `${formatNumber(hit.ruleCount ?? 0)} 条`
                                : hit.matchKind === 'name'
                                  ? '名称'
                                  : hit.kind === 'geosite' && hit.matchType === 'exact'
                                    ? '精确'
                                    : hit.kind === 'geosite'
                                      ? '通配'
                                      : KIND_META[hit.kind].label}
                            </Tag>
                            <ArrowRight size={16} className="app-icon-muted" aria-hidden="true" />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {filteredHits.length > visibleCount && (
                    <div className="row-between checker-more">
                      <Button
                        kind="tertiary"
                        onClick={() => setVisibleCount((n) => n + HIT_PAGE)}
                      >
                        显示更多（剩余 {formatNumber(filteredHits.length - visibleCount)} 条）
                      </Button>
                      <span className="cds--type-helper-text-01 app-muted">
                        已显示 {formatNumber(Math.min(visibleCount, filteredHits.length))} / {formatNumber(filteredHits.length)} 条
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          </Tile>
        )}
      </div>
    );
  };

  const effectiveType: ForcedType = forced;
  const activeDetectedType: QueryType | null = query?.type ?? null;
  const showAsnSwitch = activeDetectedType === 'ip' || (forced === 'ip' && Boolean(inputValue.trim()));
  const typeIndex = Math.max(
    0,
    TYPE_OPTIONS.findIndex((item) => item.value === effectiveType),
  );

  return (
    <div className="page check-page">
      <header className="page-head-copy">
        <h1 className="cds--type-heading-04 page-title">包含验证</h1>
        <p className="cds--type-body-01 app-secondary page-desc">
          输入域名、IP / CIDR 或 ASN 精确验证；记不住完整域名时，输入部分关键词即可模糊查找相关集合。
        </p>
      </header>

      <Tile className="checker-panel checker-form-panel">
        <div className="checker-panel-stack">
          <div className="row-between checker-type-row">
            <ContentSwitcher
              className="checker-type-switcher"
              size="md"
              selectedIndex={typeIndex}
              onChange={({ index }) => handleTypeChange(TYPE_OPTIONS[index ?? 0].value)}
              aria-label="输入类型"
            >
              {TYPE_OPTIONS.map((item) => (
                <Switch key={item.value} name={item.value} text={item.label} />
              ))}
            </ContentSwitcher>
            <span className="inline-row checker-privacy">
              <Information size={16} className="app-icon-muted" aria-hidden="true" />
              <span className="cds--type-helper-text-01 app-muted">仅在浏览器本地查询</span>
            </span>
          </div>

          <form
            className="checker-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="checker-form-row">
              <Search
                ref={inputRef}
                id="checker-input"
                size="lg"
                className="checker-search"
                labelText="要验证的域名、IP、CIDR、AS 号或关键词"
                placeholder={PLACEHOLDER[effectiveType]}
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
                onClear={() => setInputValue('')}
                closeButtonLabelText="清空输入"
                autoComplete="off"
                spellCheck={false}
              />
              <Button kind="primary" size="lg" type="submit" renderIcon={Flash}>
                开始验证
              </Button>
            </div>

            <div className="row-between checker-form-meta">
              <div className="inline-row checker-examples">
                <span className="cds--type-helper-text-01 app-muted">示例</span>
                {SAMPLES.map((sample) => (
                  <Button
                    key={sample}
                    kind="ghost"
                    size="sm"
                    className="mono checker-example-btn"
                    onClick={() => chooseExample(sample)}
                  >
                    {sample}
                  </Button>
                ))}
              </div>
              {showAsnSwitch && (
                <Checkbox
                  id="include-asn-toggle"
                  labelText="同时检查 ASN 集合"
                  checked={includeAsn}
                  onChange={(_event, { checked }) =>
                    applyQuery(inputValue, forced, { push: false, asn: checked })
                  }
                />
              )}
            </div>
          </form>

          {detected.error && q && (
            <InlineNotification
              kind="error"
              title="无法识别这个输入"
              subtitle={detected.error}
              lowContrast
              hideCloseButton
              className="checker-notification"
            />
          )}
          {!q && nonce > 0 && (
            <InlineNotification
              kind="error"
              title="请输入要验证的内容"
              subtitle="请输入要验证的域名、IP / CIDR 或 AS 号。"
              lowContrast
              hideCloseButton
              className="checker-notification"
            />
          )}
        </div>
      </Tile>

      <div>
        {!q
          ? renderEmpty()
          : detected.error || !query
            ? renderInvalid(detected.error ?? '无法识别该输入')
            : query.type === 'asn'
              ? renderAsn()
              : renderWorkerState()}
      </div>
    </div>
  );
}

function compareHits(a: NormalizedHit, b: NormalizedHit): number {
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  if (a.matchType && b.matchType && a.matchType !== b.matchType) return a.matchType === 'exact' ? -1 : 1;
  if (a.variant !== b.variant) return a.variant === 'full' ? -1 : 1;
  if (a.matchType === 'suffix' && b.matchType === 'suffix' && a.rule.length !== b.rule.length) {
    return b.rule.length - a.rule.length;
  }
  if (a.prefix !== undefined && b.prefix !== undefined && a.prefix !== b.prefix) return b.prefix - a.prefix;
  return a.name.localeCompare(b.name, 'en', { numeric: true }) || a.collectionId.localeCompare(b.collectionId);
}

export default CheckPage;
