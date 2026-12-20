import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Avatar,
  Banner,
  Button,
  Card,
  Col,
  Empty,
  Input,
  List,
  RadioGroup,
  Row,
  Space,
  Switch,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import {
  IconAlertCircle,
  IconArrowRight,
  IconBolt,
  IconClock,
  IconConnectionPoint1,
  IconGlobe,
  IconInfoCircle,
  IconLoading,
  IconMapPin,
  IconRefresh,
  IconSearch,
  IconTickCircle,
} from '@douyinfe/semi-icons';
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

const KIND_TAG_COLOR: Record<CollectionKind, 'blue' | 'teal' | 'violet'> = {
  geosite: 'blue',
  geoip: 'teal',
  asn: 'violet',
};

const TYPE_AVATAR_COLOR: Record<QueryType, 'blue' | 'teal' | 'violet'> = {
  domain: 'blue',
  ip: 'teal',
  asn: 'violet',
};

const PROGRESS_ROW_STYLE = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 'var(--semi-border-radius-small)',
  backgroundColor: 'var(--semi-color-fill-0)',
  boxSizing: 'border-box' as const,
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
    <div className="inline-row" style={PROGRESS_ROW_STYLE}>
      {icon}
      <div className="flex-1">
        <Typography.Text strong style={{ display: 'block' }}>
          {label}
        </Typography.Text>
        <Typography.Text type="tertiary" size="small" className="mono">
          {file}
        </Typography.Text>
      </div>
      <Typography.Text type={stateType} size="small">
        {stateText}
      </Typography.Text>
    </div>
  );
}

function stateIcon(state: ProgressState | 'pending') {
  if (state === 'done') return <IconTickCircle style={{ color: 'var(--semi-color-success)' }} />;
  if (state === 'error') return <IconAlertCircle style={{ color: 'var(--semi-color-danger)' }} />;
  if (state === 'start') return <IconLoading spin style={{ color: 'var(--semi-color-primary)' }} />;
  return <IconClock style={{ color: 'var(--semi-color-text-3)' }} />;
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
    <Card bordered aria-live="polite" style={{ width: '100%' }}>
      <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
        <Space align="center" spacing={12}>
          <IconLoading size="large" spin style={{ color: 'var(--semi-color-primary)' }} />
          <Space vertical align="start" spacing={2}>
            <Typography.Title heading={5} style={{ margin: 0 }}>
              正在本地匹配索引
            </Typography.Title>
            <Typography.Text type="secondary">
              目标 <Typography.Text code>{query.value}</Typography.Text> · 首次验证需要下载并构建索引，之后会缓存在浏览器内，速度会快很多。
            </Typography.Text>
          </Space>
        </Space>
        <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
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
                stateType={state === 'done' ? 'success' : state === 'error' ? 'danger' : state === 'start' ? 'primary' : 'tertiary'}
              />
            );
          })}
        </Space>
      </Space>
    </Card>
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
    <Space vertical align="start" spacing={24} style={{ width: '100%' }}>
      <Row gutter={[16, 16]} style={{ width: '100%' }}>
        {(
          [
            {
              type: 'domain',
              icon: IconGlobe,
              title: '验证域名',
              desc: '检查域名是否被任一 GeoSite 集合收录，区分精确匹配与 +. 子域通配。',
              sample: 'google.com',
            },
            {
              type: 'ip',
              icon: IconMapPin,
              title: '验证 IP / CIDR',
              desc: '同时核对 GeoIP 与 ASN 集合，展示覆盖该地址或网段的具体 CIDR 规则。',
              sample: '8.8.8.8',
            },
            {
              type: 'asn',
              icon: IconConnectionPoint1,
              title: '查询 ASN 集合',
              desc: '确认某个自治系统是否拥有独立网段集合，并查看条目数量与接入方式。',
              sample: 'AS13335',
            },
          ] as const
        ).map((card) => {
          const Icon = card.icon;
          return (
            <Col key={card.type} xs={24} md={8}>
              <Card bordered style={{ height: '100%' }} bodyStyle={{ height: '100%', boxSizing: 'border-box' }}>
                <Space vertical align="start" spacing={10} style={{ width: '100%', height: '100%' }}>
                  <Avatar shape="square" color={TYPE_AVATAR_COLOR[card.type]} size="default">
                    <Icon />
                  </Avatar>
                  <Typography.Title heading={4} style={{ margin: 0 }}>
                    {card.title}
                  </Typography.Title>
                  <Typography.Paragraph type="secondary" style={{ margin: 0, flex: 1 }}>
                    {card.desc}
                  </Typography.Paragraph>
                  <Button
                    theme="light"
                    type="primary"
                    size="small"
                    icon={<IconArrowRight />}
                    iconPosition="right"
                    className="mono"
                    onClick={() => chooseExample(card.sample)}
                  >
                    试试 {card.sample}
                  </Button>
                </Space>
              </Card>
            </Col>
          );
        })}
      </Row>

      <Card bordered style={{ width: '100%' }}>
        <Row gutter={[24, 16]}>
          {[
            {
              n: '01',
              title: '输入自动归一化',
              desc: '可以直接粘贴完整网址、带端口的主机名、CIDR 或 AS 号，系统会自动提取主机名或网段后再匹配。',
              color: 'blue' as const,
            },
            {
              n: '02',
              title: '索引按需加载',
              desc: '域名索引约 4 MB、IPv4 / IPv6 网段索引按协议分别加载，全部在浏览器 Web Worker 中构建，不会上传任何查询内容。',
              color: 'teal' as const,
            },
            {
              n: '03',
              title: '结果可追溯',
              desc: '每条命中都会给出集合名称、命中的具体规则以及集合详情入口，可直接查看源列表与 mihomo 配置。',
              color: 'violet' as const,
            },
          ].map((note) => (
            <Col key={note.n} xs={24} md={8}>
              <Space align="start" spacing={10}>
                <Avatar shape="circle" color={note.color} size="small">
                  {note.n}
                </Avatar>
                <Space vertical align="start" spacing={2} style={{ flex: 1, minWidth: 0 }}>
                  <Typography.Text strong>{note.title}</Typography.Text>
                  <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                    {note.desc}
                  </Typography.Paragraph>
                </Space>
              </Space>
            </Col>
          ))}
        </Row>
      </Card>

      {history.length > 0 && (
        <Space wrap align="center" spacing={8}>
          <Space align="center" spacing={4}>
            <IconClock size="small" style={{ color: 'var(--semi-color-text-2)' }} />
            <Typography.Text type="tertiary" size="small">
              最近验证
            </Typography.Text>
          </Space>
          {history.map((item) => (
            <Button
              key={`${item.type}:${item.q}`}
              theme="light"
              type="tertiary"
              size="small"
              onClick={() => chooseExample(item.q)}
            >
              <span className="mono">{item.q}</span>
              <Typography.Text type="tertiary" size="small" style={{ marginLeft: 6 }}>
                {item.type === 'domain' ? '域名' : item.type === 'ip' ? 'IP' : 'ASN'}
              </Typography.Text>
            </Button>
          ))}
        </Space>
      )}
    </Space>
  );

  const renderInvalid = (message: string) => (
    <Card bordered>
      <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
        <Banner
          type="danger"
          fullMode={false}
          bordered
          closeIcon={null}
          title="无法识别这个输入"
          description={message}
          style={{ width: '100%', boxSizing: 'border-box' }}
        />
        <Space wrap align="center" spacing={8}>
          <Typography.Text type="secondary" size="small">
            可以试试：
          </Typography.Text>
          {['google.com', '8.8.8.8', '2001:4860:4860::8888', '1.1.1.0/24', 'AS13335'].map((sample) => (
            <Button
              key={sample}
              theme="light"
              type="tertiary"
              size="small"
              className="mono"
              onClick={() => chooseExample(sample)}
            >
              {sample}
            </Button>
          ))}
        </Space>
      </Space>
    </Card>
  );

  const renderAsn = () => {
    if (!query || query.type !== 'asn') return null;
    if (!asnCatalog && !asnError) {
      return (
        <Card bordered aria-live="polite" style={{ width: '100%' }}>
          <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
            <Space align="center" spacing={12}>
              <IconLoading size="large" spin style={{ color: 'var(--semi-color-primary)' }} />
              <Space vertical align="start" spacing={2}>
                <Typography.Title heading={5} style={{ margin: 0 }}>
                  正在加载 ASN 目录
                </Typography.Title>
                <Typography.Text type="secondary">
                  目标 <Typography.Text code>{query.value}</Typography.Text> · ASN 目录包含 8 万余个集合，首次查询时需要下载约 1.2 MB 的压缩索引，之后会缓存在内存中。
                </Typography.Text>
              </Space>
            </Space>
            <ProgressRow
              icon={<IconLoading spin style={{ color: 'var(--semi-color-primary)' }} />}
              label="ASN 集合目录"
              file="asn.json"
              stateText="下载中…"
              stateType="primary"
            />
          </Space>
        </Card>
      );
    }
    if (!asnCatalog && asnError) {
      return (
        <Banner
          type="danger"
          fullMode={false}
          bordered
          closeIcon={null}
          title="ASN 目录加载失败"
          description={asnError}
          style={{ width: '100%', boxSizing: 'border-box' }}
        >
          <Button
            theme="solid"
            type="primary"
            icon={<IconRefresh />}
            onClick={() => void loadAsn().catch(() => undefined)}
            style={{ marginTop: 12 }}
          >
            重新加载
          </Button>
        </Banner>
      );
    }
    if (asnRow) {
      const topIndex = meta.topAsn.findIndex((item) => item.num === asnRow.num);
      return (
        <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
          <Card bordered style={{ width: '100%' }}>
            <div className="row-between" style={{ width: '100%', alignItems: 'flex-start' }}>
              <Space align="start" spacing={12}>
                <Avatar shape="circle" color="green" size="default">
                  <IconTickCircle />
                </Avatar>
                <Space vertical align="start" spacing={4}>
                  <Typography.Text type="tertiary" size="small" strong>
                    ASN 查询结果
                  </Typography.Text>
                  <Typography.Title heading={3} style={{ margin: 0 }}>
                    <span className="mono">{asnRow.name}</span> 拥有独立的网段集合
                  </Typography.Title>
                  <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                    在 ASN 目录中找到该自治系统，共收录 <Typography.Text strong>{formatNumber(asnRow.count)}</Typography.Text>{' '}
                    条 CIDR 网段
                    {topIndex >= 0 && (
                      <>
                        {' '}
                        ·{' '}
                        <Tag color="orange" type="light" size="small" prefixIcon={<IconBolt size="small" />}>
                          条目数排名第 {topIndex + 1}
                        </Tag>
                      </>
                    )}
                  </Typography.Paragraph>
                </Space>
              </Space>
              <Button
                theme="solid"
                type="primary"
                icon={<IconArrowRight />}
                iconPosition="right"
                onClick={() => openCollection(asnRow.id)}
              >
                查看集合详情
              </Button>
            </div>
          </Card>

          <Row gutter={[12, 12]} style={{ width: '100%' }}>
            {[
              { label: 'CIDR 条目', value: formatNumber(asnRow.count), sub: 'IPv4 + IPv6 网段' },
              { label: 'LIST 体积', value: formatBytes(asnRow.listSize), sub: `asn/${asnRow.name}.list` },
              { label: 'MRS 体积', value: formatBytes(asnRow.mrsSize), sub: `asn/${asnRow.name}.mrs` },
              { label: 'AS 编号', value: `#${asnRow.num}`, sub: '自治系统' },
            ].map((item) => (
              <Col key={item.label} xs={12} md={6}>
                <Card bordered style={{ height: '100%' }}>
                  <Space vertical align="start" spacing={2}>
                    <Typography.Text type="tertiary" size="small">
                      {item.label}
                    </Typography.Text>
                    <Typography.Title heading={4} style={{ margin: 0 }}>
                      {item.value}
                    </Typography.Title>
                    <Typography.Text type="tertiary" size="small">
                      {item.sub}
                    </Typography.Text>
                  </Space>
                </Card>
              </Col>
            ))}
          </Row>

          <Banner
            type="info"
            fullMode={false}
            bordered
            closeIcon={null}
            style={{ width: '100%', boxSizing: 'border-box' }}
            description={
              <>
                想确认某个 IP 是否属于 <Typography.Text code>{asnRow.name}</Typography.Text>？在「IP / CIDR」模式下验证该 IP，结果中会列出覆盖它的 ASN 集合与具体网段。
              </>
            }
          />
        </Space>
      );
    }
    return (
      <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
        <Card bordered style={{ width: '100%' }}>
          <Space align="start" spacing={12}>
            <Avatar shape="circle" color="grey" size="default">
              <IconSearch />
            </Avatar>
            <Space vertical align="start" spacing={4}>
              <Typography.Text type="tertiary" size="small" strong>
                ASN 查询结果
              </Typography.Text>
              <Typography.Title heading={3} style={{ margin: 0 }}>
                ASN 目录中没有 <span className="mono">{query.value}</span>
              </Typography.Title>
              <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                当前快照的 {formatNumber(meta.counts.asn)} 个 ASN 集合均未匹配该编号。可能是编号输入有误，或该自治系统暂无网段数据。
              </Typography.Paragraph>
            </Space>
          </Space>
        </Card>
        {nearest.length > 0 && (
          <Space wrap align="center" spacing={8}>
            <Typography.Text type="secondary">编号最接近的已有集合：</Typography.Text>
            {nearest.map((num) => (
              <Button
                key={num}
                theme="light"
                type="primary"
                size="small"
                className="mono"
                onClick={() => chooseExample(`AS${num}`)}
              >
                AS{num}
              </Button>
            ))}
          </Space>
        )}
      </Space>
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
        <Banner
          type="danger"
          fullMode={false}
          bordered
          closeIcon={null}
          title="索引加载或匹配失败"
          description={activeRun.message}
          style={{ width: '100%', boxSizing: 'border-box' }}
        >
          <Button
            theme="outline"
            type="tertiary"
            icon={<IconRefresh />}
            onClick={() => setNonce((n) => n + 1)}
            style={{ marginTop: 12 }}
          >
            重试
          </Button>
        </Banner>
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

    return (
      <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
        <Card bordered style={{ width: '100%' }}>
          <div className="row-between" style={{ width: '100%', alignItems: 'flex-start' }}>
            <Space align="start" spacing={12}>
              <Avatar shape="circle" color={total > 0 ? 'green' : 'grey'} size="default">
                {total > 0 ? <IconTickCircle /> : <IconSearch />}
              </Avatar>
              <Space vertical align="start" spacing={4}>
                <Typography.Text type="tertiary" size="small" strong>
                  {isDomain
                    ? 'GeoSite 域名匹配'
                    : `GeoIP / ASN · IPv${activeRun.query.type === 'ip' ? activeRun.query.version : ''} 网段匹配`}
                </Typography.Text>
                <Typography.Title heading={3} style={{ margin: 0 }}>
                  {total > 0 ? (
                    <>
                      <span className="mono">{queryLabel}</span> 命中{' '}
                      <Typography.Text type="success" strong>
                        {formatNumber(total)}
                      </Typography.Text>{' '}
                      个集合
                    </>
                  ) : (
                    <>
                      未在任何{isDomain ? ' GeoSite ' : ' GeoIP / ASN '}集合中找到{' '}
                      <span className="mono">{queryLabel}</span>
                    </>
                  )}
                </Typography.Title>
                <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                  {isDomain ? (
                    <>
                      按 mihomo 域名规则语义匹配：普通域名行精确匹配，<Typography.Text code>+.</Typography.Text> 行匹配自身及所有子域。
                    </>
                  ) : (
                    <>
                      网段包含关系：集合中任意一条 CIDR 规则完整覆盖目标地址或网段时即视为命中。
                      {asnSkipped && <> · 本次未检查 ASN 集合</>}
                    </>
                  )}
                </Typography.Paragraph>
              </Space>
            </Space>
            <Space spacing={8} wrap>
              {total > 0 && (
                <CopyButton text={copyText} label="复制命中清单" message={`已复制 ${total} 条命中记录`} />
              )}
              <Button theme="outline" type="tertiary" icon={<IconRefresh />} onClick={() => setNonce((n) => n + 1)}>
                重新验证
              </Button>
            </Space>
          </div>
        </Card>

        {total === 0 ? (
          <Card bordered style={{ width: '100%' }}>
            <div style={{ width: '100%', padding: '16px 0' }}>
              <Empty
                title="没有集合收录这个目标"
                description={
                  isDomain
                    ? `当前快照中的 ${formatNumber(meta.counts.geosite)} 个 GeoSite 集合没有精确匹配或通配覆盖该域名。可以尝试去掉子域（验证主域名），或确认是否选错了输入类型。`
                    : '当前快照中的 GeoIP 集合没有覆盖该地址或网段的 CIDR 规则；私有地址仅在 private 等特殊集合中出现。'
                }
              >
                <Space spacing={8} wrap style={{ justifyContent: 'center' }}>
                  {isDomain ? (
                    <>
                      {queryLabel.split('.').length > 2 && (
                        <Button
                          size="small"
                          theme="outline"
                          type="tertiary"
                          onClick={() => {
                            const parent = queryLabel.split('.').slice(1).join('.');
                            setInputValue(parent);
                            applyQuery(parent, forced, { push: true });
                          }}
                        >
                          验证上级域名 {queryLabel.split('.').slice(1).join('.')}
                        </Button>
                      )}
                      <Button size="small" theme="outline" type="tertiary" onClick={() => handleTypeChange('domain')}>
                        切换输入类型
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="small" theme="outline" type="tertiary" onClick={() => setNonce((n) => n + 1)}>
                        重新验证
                      </Button>
                      <Button
                        size="small"
                        theme="outline"
                        type="tertiary"
                        onClick={() => applyQuery('11.0.0.1', 'auto', { push: true })}
                      >
                        试试示例 IP
                      </Button>
                    </>
                  )}
                </Space>
              </Empty>
            </div>
          </Card>
        ) : (
          <Card bordered style={{ width: '100%' }}>
            <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
              <div className="row-between" style={{ width: '100%' }}>
                <RadioGroup
                  type="button"
                  buttonSize="small"
                  aria-label="命中类型"
                  value={hitKind}
                  onChange={(event) => {
                    setHitKind(event.target.value as 'all' | CollectionKind);
                    setVisibleCount(HIT_PAGE);
                  }}
                  options={kindChips.map((chip) => ({
                    value: chip.key,
                    label: (
                      <span>
                        {chip.label}{' '}
                        <span style={{ opacity: 0.65 }}>{formatNumber(chip.count)}</span>
                      </span>
                    ),
                  }))}
                />
                <div className="hits-search">
                  <Input
                    value={hitQuery}
                    onChange={(value) => {
                      setHitQuery(value);
                      setVisibleCount(HIT_PAGE);
                    }}
                    showClear
                    prefix={<IconSearch />}
                    placeholder="在命中结果中筛选集合名或规则"
                    aria-label="筛选命中结果"
                  />
                </div>
              </div>

              {filteredHits.length === 0 ? (
                <div style={{ width: '100%', padding: '16px 0' }}>
                  <Empty title="没有满足筛选条件的命中" description="试试清空结果内搜索或切换命中类型。">
                    <Button
                      size="small"
                      theme="outline"
                      type="tertiary"
                      onClick={() => {
                        setHitQuery('');
                        setHitKind('all');
                      }}
                    >
                      清空筛选
                    </Button>
                  </Empty>
                </div>
              ) : (
                <>
                  <List
                    split={false}
                    style={{ width: '100%' }}
                    dataSource={filteredHits.slice(0, visibleCount)}
                    renderItem={(hit) => (
                      <List.Item
                        key={hit.key}
                        className="row-clickable"
                        style={{ padding: '12px 8px', borderRadius: 'var(--semi-border-radius-small)' }}
                        onClick={() => openCollection(hit.collectionId)}
                        header={<KindIcon kind={hit.kind} size="md" />}
                        main={
                          <Space vertical align="start" spacing={4} style={{ width: '100%', minWidth: 0 }}>
                            <Space align="center" spacing={8} wrap>
                              <Button
                                theme="borderless"
                                type="primary"
                                size="small"
                                className="mono"
                                style={{ padding: 0, height: 'auto' }}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openCollection(hit.collectionId);
                                }}
                              >
                                {hit.name}
                              </Button>
                              {hit.variant === 'lite' && (
                                <Tag color="orange" type="light" size="small">
                                  LITE
                                </Tag>
                              )}
                              {hit.title && hit.title.toLowerCase() !== hit.name.toLowerCase() && (
                                <Typography.Text type="secondary" size="small">
                                  {hit.title}
                                </Typography.Text>
                              )}
                              <AttrChips attrs={hit.attrs} size="sm" />
                            </Space>
                            <Space align="center" spacing={8} wrap>
                              <Typography.Text type="tertiary" size="small">
                                命中规则
                              </Typography.Text>
                              <Typography.Text code className="mono">
                                {hit.rule}
                              </Typography.Text>
                              <Typography.Text type="tertiary" size="small">
                                {hit.detail}
                              </Typography.Text>
                            </Space>
                          </Space>
                        }
                        extra={
                          <Space align="center" spacing={8}>
                            <Tag color={KIND_TAG_COLOR[hit.kind]} type="light" size="small">
                              {hit.kind === 'geosite' && hit.matchType === 'exact'
                                ? '精确'
                                : hit.kind === 'geosite'
                                  ? '通配'
                                  : KIND_META[hit.kind].label}
                            </Tag>
                            <IconArrowRight style={{ color: 'var(--semi-color-text-3)' }} />
                          </Space>
                        }
                      />
                    )}
                  />
                  {filteredHits.length > visibleCount && (
                    <div className="row-between" style={{ width: '100%' }}>
                      <Button
                        theme="outline"
                        type="tertiary"
                        onClick={() => setVisibleCount((n) => n + HIT_PAGE)}
                      >
                        显示更多（剩余 {formatNumber(filteredHits.length - visibleCount)} 条）
                      </Button>
                      <Typography.Text type="tertiary" size="small">
                        已显示 {formatNumber(Math.min(visibleCount, filteredHits.length))} / {formatNumber(filteredHits.length)} 条
                      </Typography.Text>
                    </div>
                  )}
                </>
              )}
            </Space>
          </Card>
        )}
      </Space>
    );
  };

  const effectiveType: ForcedType = forced;
  const activeDetectedType: QueryType | null = query?.type ?? null;
  const showAsnSwitch = activeDetectedType === 'ip' || (forced === 'ip' && Boolean(inputValue.trim()));

  return (
    <div className="page">
      <Row gutter={[24, 16]} align="bottom" justify="space-between">
        <Col xs={24} lg={14}>
          <Space vertical align="start" spacing={8}>
            <Typography.Text type="tertiary" size="small" strong>
              VERIFIER
            </Typography.Text>
            <Typography.Title heading={1} style={{ margin: 0 }}>
              包含验证
            </Typography.Title>
            <Typography.Paragraph type="secondary" style={{ margin: 0, maxWidth: 680 }}>
              输入域名、IP / CIDR 或 AS 号，在全部 {formatNumber(meta.counts.collections)} 个集合中核对是否被收录，并定位到具体命中的规则行。
            </Typography.Paragraph>
          </Space>
        </Col>
        <Col xs={24} lg={10}>
          <Card bordered bodyStyle={{ padding: '12px 16px' }}>
            <Row>
              {(
                [
                  { label: 'GeoSite 域名条目', value: meta.entries.geosite },
                  { label: 'GeoIP 网段条目', value: meta.entries.geoip },
                  { label: 'ASN 网段条目', value: meta.entries.asn },
                ] as const
              ).map((item) => (
                <Col key={item.label} span={8}>
                  <Space vertical align="center" spacing={0} style={{ width: '100%' }}>
                    <Typography.Title heading={4} style={{ margin: 0 }}>
                      {formatNumber(item.value)}
                    </Typography.Title>
                    <Typography.Text type="tertiary" size="small">
                      {item.label}
                    </Typography.Text>
                  </Space>
                </Col>
              ))}
            </Row>
          </Card>
        </Col>
      </Row>

      <Card bordered>
        <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
          <div className="row-between" style={{ width: '100%' }}>
            <RadioGroup
              type="button"
              aria-label="输入类型"
              value={effectiveType}
              onChange={(event) => handleTypeChange(event.target.value as ForcedType)}
              options={TYPE_OPTIONS}
            />
            <Space align="center" spacing={6}>
              <IconInfoCircle size="small" style={{ color: 'var(--semi-color-text-2)' }} />
              <Typography.Text type="tertiary" size="small">
                查询内容不会离开浏览器
              </Typography.Text>
            </Space>
          </div>

          <form
            style={{ width: '100%' }}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
              <div className="checker-form-row">
                <Input
                  ref={inputRef}
                  style={{ width: '100%' }}
                  size="large"
                  value={inputValue}
                  onChange={setInputValue}
                  showClear
                  validateStatus={detected.error && q ? 'error' : 'default'}
                  prefix={
                    forced === 'domain' || (forced === 'auto' && activeDetectedType === 'domain') ? (
                      <IconGlobe />
                    ) : forced === 'ip' || (forced === 'auto' && activeDetectedType === 'ip') ? (
                      <IconMapPin />
                    ) : forced === 'asn' || (forced === 'auto' && activeDetectedType === 'asn') ? (
                      <IconConnectionPoint1 />
                    ) : (
                      <IconSearch />
                    )
                  }
                  placeholder={PLACEHOLDER[effectiveType]}
                  aria-label="要验证的域名、IP、CIDR 或 AS 号"
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button theme="solid" type="primary" size="large" htmlType="submit" icon={<IconBolt />}>
                  开始验证
                </Button>
              </div>

              <div className="row-between" style={{ width: '100%' }}>
                <Space wrap align="center" spacing={8}>
                  <Typography.Text type="tertiary" size="small">
                    示例
                  </Typography.Text>
                  {(Object.keys(EXAMPLES) as QueryType[]).flatMap((type) =>
                    EXAMPLES[type].map((sample) => (
                      <Button
                        key={`${type}:${sample}`}
                        theme="light"
                        type="tertiary"
                        size="small"
                        className="mono"
                        onClick={() => chooseExample(sample)}
                      >
                        {sample}
                      </Button>
                    )),
                  )}
                </Space>
                {showAsnSwitch && (
                  <Space align="center" spacing={8}>
                    <Switch
                      size="small"
                      checked={includeAsn}
                      aria-label="同时检查 ASN 集合"
                      onChange={(checked) => applyQuery(inputValue, forced, { push: false, asn: checked })}
                    />
                    <Typography.Text type="secondary" size="small">
                      同时检查 ASN 集合
                    </Typography.Text>
                  </Space>
                )}
              </div>
            </Space>
          </form>

          {detected.error && q && (
            <Banner
              type="danger"
              fullMode={false}
              bordered
              closeIcon={null}
              description={detected.error}
              style={{ width: '100%', boxSizing: 'border-box' }}
            />
          )}
          {!q && nonce > 0 && (
            <Banner
              type="danger"
              fullMode={false}
              bordered
              closeIcon={null}
              description="请输入要验证的内容"
              style={{ width: '100%', boxSizing: 'border-box' }}
            />
          )}
        </Space>
      </Card>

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
