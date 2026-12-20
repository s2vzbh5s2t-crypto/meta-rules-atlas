import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Column,
  ContentSwitcher,
  Grid,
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
  ConnectionSignal,
  Flash,
  Globe,
  Information,
  Location,
  Renew,
  Search as SearchIcon,
  Time,
  WarningFilled,
} from '@carbon/icons-react';
import { AttrChips } from '../components/AttrChips';
import { CopyButton } from '../components/CopyButton';
import { KindIcon } from '../components/KindIcon';
import { useApp, useCatalog } from '../context/AppContext';
import { formatBytes, formatNumber } from '../lib/format';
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
  | { status: 'done'; key: string; query: ParsedQuery; domain?: DomainCheckResult; ip?: IpCheckResult }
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
];

const EXAMPLES: Record<QueryType, string[]> = {
  domain: ['google.com', 'api.openai.com', 'www.bilibili.com', 'github.com'],
  ip: ['8.8.8.8', '1.1.1.1', '2001:4860:4860::8888', '10.0.0.1', '1.1.1.0/24'],
  asn: ['AS13335', 'AS15169', 'AS4134', 'AS9808', 'AS7922'],
};

const PLACEHOLDER: Record<ForcedType, string> = {
  auto: '输入域名、IP / CIDR 或 AS 号，例如 google.com、8.8.8.8、AS13335',
  domain: '输入域名或网址，例如 google.com 或 https://mail.google.com',
  ip: '输入 IPv4 / IPv6 地址或 CIDR，例如 8.8.8.8、1.1.1.0/24、2001:4860:4860::8888',
  asn: '输入 AS 号，例如 AS13335 或 13335',
};

const KIND_ORDER: Record<CollectionKind, number> = { geosite: 0, geoip: 1, asn: 2 };

const KIND_TAG_COLOR: Record<CollectionKind, 'blue' | 'teal' | 'purple'> = {
  geosite: 'blue',
  geoip: 'teal',
  asn: 'purple',
};

const TYPE_TONE: Record<QueryType, 'blue' | 'teal' | 'purple'> = {
  domain: 'blue',
  ip: 'teal',
  asn: 'purple',
};

function parseForced(value: string | null): ForcedType {
  return value === 'domain' || value === 'ip' || value === 'asn' ? value : 'auto';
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
        return typeof record.q === 'string' && (record.type === 'domain' || record.type === 'ip' || record.type === 'asn');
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
        <span className="cds--heading-01 progress-row-label">{label}</span>
        <span className="cds--helper-text app-muted mono progress-row-file">{file}</span>
      </div>
      <span className={`cds--helper-text progress-row-state progress-row-state--${stateType}`}>{stateText}</span>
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
            <h3 className="cds--heading-03">正在本地匹配索引</h3>
            <p className="cds--body-01 app-secondary">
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
      const canonical = result.query.type === 'asn' ? result.query.value : value;
      applyQuery(canonical, nextForced, { push: true });
    } else {
      applyQuery(value, nextForced, { push: true });
    }
  };

  const chooseExample = (value: string) => {
    setInputValue(value);
    const parsed = detectQuery(value, 'auto').query;
    if (parsed) rememberQuery(value, parsed.type);
    applyQuery(parsed?.type === 'asn' ? parsed.value : value, 'auto', { push: true });
  };

  const handleTypeChange = (next: ForcedType) => {
    if (next === forced) return;
    const value = inputValue.trim();
    const parsed = value ? detectQuery(value, next).query : undefined;
    if (parsed) rememberQuery(value, parsed.type);
    applyQuery(parsed?.type === 'asn' ? parsed.value : value, next, { push: false });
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

    const promise: Promise<DomainCheckResult | IpCheckResult> =
      query.type === 'domain' ? client.checkDomain(query) : client.checkIp(query, includeAsn);

    promise
      .then((result) => {
        if (cancelled) return;
        window.clearTimeout(timer);
        if (query.type === 'domain') {
          setRunState({ status: 'done', key, query, domain: result as DomainCheckResult });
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
      const hay = `${hit.name} ${hit.title} ${hit.rule} ${hit.collectionId} ${hit.attrs.map((a) => `@${a}`).join(' ')}`.toLowerCase();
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

  const renderEmpty = () => (
    <div className="checker-stack">
      <div className="card-grid-3">
        {(
          [
            {
              type: 'domain',
              icon: Globe,
              title: '验证域名',
              desc: '检查域名是否被任一 GeoSite 集合收录，区分精确匹配与 +. 子域通配。',
              sample: 'google.com',
            },
            {
              type: 'ip',
              icon: Location,
              title: '验证 IP / CIDR',
              desc: '同时核对 GeoIP 与 ASN 集合，展示覆盖该地址或网段的具体 CIDR 规则。',
              sample: '8.8.8.8',
            },
            {
              type: 'asn',
              icon: ConnectionSignal,
              title: '查询 ASN 集合',
              desc: '确认某个自治系统是否拥有独立网段集合，并查看条目数量与接入方式。',
              sample: 'AS13335',
            },
          ] as const
        ).map((card) => {
          const Icon = card.icon;
          return (
            <Tile key={card.type} className="checker-feature-card">
              <span className={`checker-badge checker-badge--${TYPE_TONE[card.type]}`} aria-hidden="true">
                <Icon size={20} />
              </span>
              <h3 className="cds--heading-02">{card.title}</h3>
              <p className="cds--body-01 app-secondary checker-feature-desc">{card.desc}</p>
              <Button
                kind="tertiary"
                size="sm"
                renderIcon={ArrowRight}
                className="mono"
                onClick={() => chooseExample(card.sample)}
              >
                试试 {card.sample}
              </Button>
            </Tile>
          );
        })}
      </div>

      <Tile className="checker-panel">
        <div className="checker-notes-grid">
          {[
            {
              n: '01',
              title: '输入自动归一化',
              desc: '可以直接粘贴完整网址、带端口的主机名、CIDR 或 AS 号，系统会自动提取主机名或网段后再匹配。',
              tone: 'blue' as const,
            },
            {
              n: '02',
              title: '索引按需加载',
              desc: '域名索引约 4 MB、IPv4 / IPv6 网段索引按协议分别加载，全部在浏览器 Web Worker 中构建，不会上传任何查询内容。',
              tone: 'teal' as const,
            },
            {
              n: '03',
              title: '结果可追溯',
              desc: '每条命中都会给出集合名称、命中的具体规则以及集合详情入口，可直接查看源列表与 mihomo 配置。',
              tone: 'purple' as const,
            },
          ].map((note) => (
            <div key={note.n} className="checker-note">
              <span className={`checker-note-num checker-note-num--${note.tone}`} aria-hidden="true">{note.n}</span>
              <div className="flex-1">
                <span className="cds--heading-01 checker-note-title">{note.title}</span>
                <p className="cds--helper-text app-secondary checker-note-desc">{note.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </Tile>

      {history.length > 0 && (
        <div className="inline-row checker-history">
          <span className="inline-row checker-history-label">
            <Time size={16} className="app-icon-muted" aria-hidden="true" />
            <span className="cds--helper-text app-muted">最近验证</span>
          </span>
          {history.map((item) => (
            <Button
              key={`${item.type}:${item.q}`}
              kind="tertiary"
              size="sm"
              onClick={() => chooseExample(item.q)}
            >
              <span className="mono">{item.q}</span>
              <span className="cds--helper-text app-muted checker-history-type">
                {item.type === 'domain' ? '域名' : item.type === 'ip' ? 'IP' : 'ASN'}
              </span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );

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
          <span className="cds--helper-text app-muted">可以试试：</span>
          {['google.com', '8.8.8.8', '2001:4860:4860::8888', '1.1.1.0/24', 'AS13335'].map((sample) => (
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
                <h3 className="cds--heading-03">正在加载 ASN 目录</h3>
                <p className="cds--body-01 app-secondary">
                  目标 <code className="inline-code">{query.value}</code> · ASN
                  目录包含 8 万余个集合，首次查询时需要下载约 1.2 MB 的压缩索引，之后会缓存在内存中。
                </p>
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
      const topIndex = meta.topAsn.findIndex((item) => item.num === asnRow.num);
      return (
        <div className="checker-stack">
          <Tile className="checker-panel">
            <div className="row-between checker-result-head">
              <div className="inline-row checker-result-heading">
                <span className="checker-badge checker-badge--green" aria-hidden="true">
                  <CheckmarkFilled size={20} />
                </span>
                <div>
                  <span className="cds--label-01 app-muted checker-result-eyebrow">ASN 查询结果</span>
                  <h3 className="cds--heading-03 checker-result-title">
                    <span className="mono">{asnRow.name}</span> 拥有独立的网段集合
                  </h3>
                  <p className="cds--body-01 app-secondary checker-result-desc">
                    在 ASN 目录中找到该自治系统，共收录 <strong>{formatNumber(asnRow.count)}</strong> 条 CIDR 网段
                    {topIndex >= 0 && (
                      <>
                        {' '}
                        ·{' '}
                        <Tag type="magenta" size="sm" renderIcon={Flash}>
                          条目数排名第 {topIndex + 1}
                        </Tag>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <Button kind="primary" renderIcon={ArrowRight} onClick={() => openCollection(asnRow.id)}>
                查看集合详情
              </Button>
            </div>
          </Tile>

          <div className="card-grid-4">
            {[
              { label: 'CIDR 条目', value: formatNumber(asnRow.count), sub: 'IPv4 + IPv6 网段' },
              { label: 'LIST 体积', value: formatBytes(asnRow.listSize), sub: `asn/${asnRow.name}.list` },
              { label: 'MRS 体积', value: formatBytes(asnRow.mrsSize), sub: `asn/${asnRow.name}.mrs` },
              { label: 'AS 编号', value: `#${asnRow.num}`, sub: '自治系统' },
            ].map((item) => (
              <Tile key={item.label} className="metric-tile">
                <span className="cds--label-01 app-muted">{item.label}</span>
                <strong className="cds--heading-04 metric-tile-value">{item.value}</strong>
                <span className="cds--helper-text app-muted">{item.sub}</span>
              </Tile>
            ))}
          </div>

          <InlineNotification
            kind="info"
            lowContrast
            hideCloseButton
            className="checker-notification"
          >
            <span className="cds--helper-text">
              想确认某个 IP 是否属于 <code className="inline-code">{asnRow.name}</code>？在「IP /
              CIDR」模式下验证该 IP，结果中会列出覆盖它的 ASN 集合与具体网段。
            </span>
          </InlineNotification>
        </div>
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
              <span className="cds--label-01 app-muted checker-result-eyebrow">ASN 查询结果</span>
              <h3 className="cds--heading-03 checker-result-title">
                ASN 目录中没有 <span className="mono">{query.value}</span>
              </h3>
              <p className="cds--body-01 app-secondary checker-result-desc">
                当前快照的 {formatNumber(meta.counts.asn)} 个 ASN
                集合均未匹配该编号。可能是编号输入有误，或该自治系统暂无网段数据。
              </p>
            </div>
          </div>
        </Tile>
        {nearest.length > 0 && (
          <div className="inline-row checker-sample-row">
            <span className="cds--body-01 app-secondary">编号最接近的已有集合：</span>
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
      query.type === 'domain'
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
    const ipResult = activeRun.ip;
    const total = hits.length;
    const queryLabel = activeRun.query.value;
    const copyText = hits.map((hit) => `${KIND_META[hit.kind].label}\t${hit.collectionId}\t${hit.rule}`).join('\n');

    const asnSkipped = Boolean(ipResult && !ipResult.asnLoaded && !includeAsn);
    const kindChips: Array<{ key: 'all' | CollectionKind; label: string; count: number }> = [
      { key: 'all', label: '全部', count: hits.length },
      ...(isDomain
        ? [{ key: 'geosite' as const, label: 'GeoSite', count: kindCounts.geosite }]
        : [
            { key: 'geoip' as const, label: 'GeoIP', count: kindCounts.geoip },
            { key: 'asn' as const, label: 'ASN', count: kindCounts.asn },
          ]),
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
                <span className="cds--label-01 app-muted checker-result-eyebrow">
                  {isDomain
                    ? 'GeoSite 域名匹配'
                    : `GeoIP / ASN · IPv${activeRun.query.type === 'ip' ? activeRun.query.version : ''} 网段匹配`}
                </span>
                <h3 className="cds--heading-03 checker-result-title">
                  {total > 0 ? (
                    <>
                      <span className="mono">{queryLabel}</span> 命中{' '}
                      <span className="checker-success-count">{formatNumber(total)}</span> 个集合
                    </>
                  ) : (
                    <>
                      未在任何{isDomain ? ' GeoSite ' : ' GeoIP / ASN '}集合中找到{' '}
                      <span className="mono">{queryLabel}</span>
                    </>
                  )}
                </h3>
                <p className="cds--body-01 app-secondary checker-result-desc">
                  {isDomain ? (
                    <>
                      按 mihomo 域名规则语义匹配：普通域名行精确匹配，<code className="inline-code">+.</code>{' '}
                      行匹配自身及所有子域。
                    </>
                  ) : (
                    <>
                      网段包含关系：集合中任意一条 CIDR 规则完整覆盖目标地址或网段时即视为命中。
                      {asnSkipped && <> · 本次未检查 ASN 集合</>}
                    </>
                  )}
                </p>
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
              <h3 className="cds--heading-02">没有集合收录这个目标</h3>
              <p className="cds--body-01 app-muted empty-state-copy">
                {isDomain
                  ? `当前快照中的 ${formatNumber(meta.counts.geosite)} 个 GeoSite 集合没有精确匹配或通配覆盖该域名。可以尝试去掉子域（验证主域名），或确认是否选错了输入类型。`
                  : '当前快照中的 GeoIP 集合没有覆盖该地址或网段的 CIDR 规则；私有地址仅在 private 等特殊集合中出现。'}
              </p>
              <div className="inline-row empty-state-actions">
                {isDomain ? (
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
                  <h3 className="cds--heading-02">没有满足筛选条件的命中</h3>
                  <p className="cds--body-01 app-muted empty-state-copy">试试清空结果内搜索或切换命中类型。</p>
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
                          className="hit-row row-clickable"
                          aria-label={`查看集合 ${hit.name} 的详情`}
                          onClick={() => openCollection(hit.collectionId)}
                        >
                          <KindIcon kind={hit.kind} size="md" />
                          <span className="flex-1 hit-main">
                            <span className="hit-title-line">
                              <span className="mono hit-name">{hit.name}</span>
                              {hit.variant === 'lite' && (
                                <Tag type="magenta" size="sm">
                                  LITE
                                </Tag>
                              )}
                              {hit.title && hit.title.toLowerCase() !== hit.name.toLowerCase() && (
                                <span className="cds--helper-text app-secondary">{hit.title}</span>
                              )}
                              <AttrChips attrs={hit.attrs} size="sm" />
                            </span>
                            <span className="hit-rule-line">
                              <span className="cds--helper-text app-muted">命中规则</span>
                              <code className="inline-code mono">{hit.rule}</code>
                              <span className="cds--helper-text app-muted">{hit.detail}</span>
                            </span>
                          </span>
                          <span className="inline-row hit-right">
                            <Tag type={KIND_TAG_COLOR[hit.kind]} size="sm">
                              {hit.kind === 'geosite' && hit.matchType === 'exact'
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
                      <span className="cds--helper-text app-muted">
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
    <div className="page">
      <Grid condensed className="page-head-grid">
        <Column sm={4} md={5} lg={10}>
          <div className="page-head-copy">
            <span className="cds--label-01 app-muted section-eyebrow">VERIFIER</span>
            <h1 className="cds--heading-04 page-title">包含验证</h1>
            <p className="cds--body-01 app-secondary page-desc">
              输入域名、IP / CIDR 或 AS 号，在全部 {formatNumber(meta.counts.collections)}{' '}
              个集合中核对是否被收录，并定位到具体命中的规则行。
            </p>
          </div>
        </Column>
        <Column sm={4} md={3} lg={6}>
          <Tile className="summary-strip" aria-label="规则条目概览">
            {(
              [
                { label: 'GeoSite 域名条目', value: meta.entries.geosite },
                { label: 'GeoIP 网段条目', value: meta.entries.geoip },
                { label: 'ASN 网段条目', value: meta.entries.asn },
              ] as const
            ).map((item) => (
              <div key={item.label} className="summary-strip-item">
                <strong className="cds--heading-04">{formatNumber(item.value)}</strong>
                <span className="cds--helper-text app-muted">{item.label}</span>
              </div>
            ))}
          </Tile>
        </Column>
      </Grid>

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
              <span className="cds--helper-text app-muted">查询内容不会离开浏览器</span>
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
                labelText="要验证的域名、IP、CIDR 或 AS 号"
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
                <span className="cds--helper-text app-muted">示例</span>
                {(Object.keys(EXAMPLES) as QueryType[]).flatMap((type) =>
                  EXAMPLES[type].map((sample) => (
                    <Button
                      key={`${type}:${sample}`}
                      kind="ghost"
                      size="sm"
                      className="mono checker-example-btn"
                      onClick={() => chooseExample(sample)}
                    >
                      {sample}
                    </Button>
                  )),
                )}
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
