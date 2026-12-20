import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  ContentSwitcher,
  ProgressBar,
  Switch,
  Tag,
  Tile,
} from '@carbon/react';
import {
  ArrowRight,
  Catalog,
  CheckmarkFilled,
  ConnectionSignal,
  Flash,
  Globe,
  Layers,
  List,
  Search,
  Time,
} from '@carbon/icons-react';
import { KindIcon } from '../components/KindIcon';
import { SmartSearch } from '../components/SmartSearch';
import { useApp, useCatalog } from '../context/AppContext';
import { collectionTitle, KIND_META } from '../lib/labels';
import { formatBytes, formatCompact, formatDate, formatNumber, percent } from '../lib/format';
import type { CollectionKind } from '../lib/types';

const HERO_EXAMPLES = [
  { label: 'google.com', hint: '域名', q: 'google.com' },
  { label: '8.8.8.8', hint: 'IP', q: '8.8.8.8' },
  { label: 'AS13335', hint: 'ASN', q: 'AS13335' },
];

const TYPE_CARDS: Array<{
  kind: CollectionKind;
  title: string;
  desc: string;
  examples: Array<{ label: string; id?: string; to?: string }>;
}> = [
  {
    kind: 'geosite',
    title: 'GeoSite 域名集合',
    desc: '从广告拦截、AI 服务到流媒体与地区规则，按域名精确或子域通配匹配。支持 @ads、@cn 等属性子集。',
    examples: [
      { label: 'google', id: 'geosite/google' },
      { label: 'openai', id: 'geosite/openai' },
      { label: 'cn', id: 'geosite/cn' },
      { label: 'category-ai-!cn', id: 'geosite/category-ai-!cn' },
    ],
  },
  {
    kind: 'geoip',
    title: 'GeoIP IP 网段集合',
    desc: '覆盖全球国家与地区的 CIDR 网段，并额外提供 Google、Telegram、Cloudflare 等常用服务的专属集合。',
    examples: [
      { label: 'cn', id: 'geoip/cn' },
      { label: 'us', id: 'geoip/us' },
      { label: 'telegram', id: 'geoip/telegram' },
      { label: 'cloudflare', id: 'geoip/cloudflare' },
    ],
  },
  {
    kind: 'asn',
    title: 'ASN 自治系统集合',
    desc: '按自治系统编号归档的 CIDR 网段，覆盖 8.4 万个 AS。可直接作为 mihomo rule-provider 或用于核对 IP 归属。',
    examples: [
      { label: 'AS13335', id: 'asn/AS13335' },
      { label: 'AS4134', id: 'asn/AS4134' },
      { label: 'AS15169', id: 'asn/AS15169' },
    ],
  },
];

const HOT_TABS: CollectionKind[] = ['geosite', 'geoip', 'asn'];

const KIND_DOT_COLOR: Record<CollectionKind, string> = {
  geosite: '#0f62fe',
  geoip: '#009d9a',
  asn: '#8a3ffc',
};

export function HomePage() {
  const { catalog, meta } = useCatalog();
  const { openCollection } = useApp();
  const navigate = useNavigate();
  const [hotTab, setHotTab] = useState<CollectionKind>('geosite');

  const counts = meta.counts;
  const entries = meta.entries;

  const hotLists = useMemo(() => {
    const byCount = (kind: 'geosite' | 'geoip') =>
      catalog.collections
        .filter((c) => c.kind === kind && c.variant === 'full')
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .slice(0, 8);
    const asn = meta.topAsn.slice(0, 8).map((item) => ({
      id: `asn/AS${item.num}`,
      name: item.name,
      title: '自治系统',
      sub: `CIDR 网段 · ${formatBytes(item.list)}`,
      count: item.count,
      size: item.mrs,
    }));
    return {
      geosite: byCount('geosite').map((c) => ({
        id: c.id,
        name: c.name,
        title: collectionTitle(c),
        sub: `${c.group === 'category' ? '类别规则' : c.group === 'region' ? '地区规则' : '服务与品牌'} · ${formatBytes(c.sizes.mrs)} MRS`,
        count: c.count,
        size: c.sizes.mrs ?? c.sizes.list,
      })),
      geoip: byCount('geoip').map((c) => ({
        id: c.id,
        name: c.name,
        title: c.group === 'country' ? `${c.base.toUpperCase()} 国家 / 地区网段` : `${collectionTitle(c)} 专属网段`,
        sub: `${c.group === 'country' ? '国家 / 地区' : '特殊用途'} · ${formatBytes(c.sizes.mrs)} MRS`,
        count: c.count,
        size: c.sizes.mrs ?? c.sizes.list,
      })),
      asn,
    };
  }, [catalog, meta]);

  const entryShares = useMemo(() => {
    const total = entries.all || 1;
    const gs = (entries.geosite / total) * 100;
    const gi = (entries.geoip / total) * 100;
    return [
      {
        key: 'geosite' as const,
        label: 'GeoSite 域名条目',
        value: entries.geosite,
        share: gs,
        color: KIND_DOT_COLOR.geosite,
      },
      {
        key: 'geoip' as const,
        label: 'GeoIP 网段条目',
        value: entries.geoip,
        share: gi,
        color: KIND_DOT_COLOR.geoip,
      },
      {
        key: 'asn' as const,
        label: 'ASN 网段条目',
        value: entries.asn,
        share: Math.max(0, 100 - gs - gi),
        color: KIND_DOT_COLOR.asn,
      },
    ];
  }, [entries]);

  const snapshotRows = [
    { kind: 'geosite' as const, label: 'GeoSite', count: counts.geosite, entries: entries.geosite },
    { kind: 'geoip' as const, label: 'GeoIP', count: counts.geoip, entries: entries.geoip },
    { kind: 'asn' as const, label: 'ASN', count: counts.asn, entries: entries.asn },
  ];

  const statCards: Array<{
    key: string;
    label: string;
    value: string;
    note: string;
    tone: string;
    icon: typeof Catalog;
  }> = [
    {
      key: 'collections',
      label: '集合总数',
      value: formatNumber(counts.collections),
      note: 'GeoSite · GeoIP · ASN 合计',
      tone: 'blue',
      icon: Catalog,
    },
    {
      key: 'entries',
      label: '规则条目',
      value: formatNumber(counts.entries),
      note: '域名与 CIDR 条目去重前合计',
      tone: 'purple',
      icon: List,
    },
    {
      key: 'geosite',
      label: 'GeoSite 域名集合',
      value: formatNumber(counts.geosite),
      note: `标准版 ${formatNumber(counts.geositeFull)} · Lite ${counts.geositeLite}`,
      tone: 'teal',
      icon: Globe,
    },
    {
      key: 'network',
      label: '网段集合',
      value: formatNumber(counts.geoip + counts.asn),
      note: `GeoIP ${formatNumber(counts.geoip)} · ASN ${formatNumber(counts.asn)}`,
      tone: 'magenta',
      icon: ConnectionSignal,
    },
  ];

  const hotRows = hotLists[hotTab];
  const hotTotalCollections = hotTab === 'asn' ? counts.asn : hotTab === 'geosite' ? counts.geosite : counts.geoip;

  return (
    <div className="page home-page">
      {/* ------------------------------ Hero ------------------------------ */}
      <section className="hero-grid">
        <div className="hero-copy">
          <Tag type="blue" size="lg" renderIcon={Layers} className="hero-eyebrow">
            MetaCubeX / meta-rules-dat · 规则集合图鉴
          </Tag>
          <h1 className="cds--heading-06 hero-title">
            看清每一个集合，
            <br />
            验证每一条规则
          </h1>
          <p className="cds--body-02 app-secondary hero-desc">
            GeoSite 域名、GeoIP 网段与 ASN 自治系统，一处搜索、筛选与核对。输入域名、IP 或 AS 号，立刻知道它被哪些规则集合收录。
          </p>

          <div className="hero-search">
            <SmartSearch variant="hero" />
          </div>

          <div className="hero-examples">
            <span className="cds--helper-text app-muted">试试</span>
            {HERO_EXAMPLES.map((item) => (
              <Button
                key={item.q}
                kind="ghost"
                size="sm"
                onClick={() => navigate(`/check?q=${encodeURIComponent(item.q)}&type=auto`)}
              >
                <span className="mono">{item.label}</span>
                <span className="cds--helper-text app-muted hero-example-hint">{item.hint}</span>
              </Button>
            ))}
            <span className="cds--helper-text app-muted">或搜索</span>
            <Button
              kind="ghost"
              size="sm"
              className="mono"
              onClick={() => navigate('/collections?q=category-ai-!cn')}
            >
              category-ai-!cn
            </Button>
          </div>

          <div className="hero-trust">
            <span className="inline-row hero-trust-item">
              <CheckmarkFilled size={16} className="hero-trust-icon hero-trust-icon--success" aria-hidden="true" />
              <span className="cds--helper-text app-muted">所有验证均在浏览器本地完成</span>
            </span>
            <span className="inline-row hero-trust-item">
              <Time size={16} className="hero-trust-icon" aria-hidden="true" />
              <span className="cds--helper-text app-muted">数据快照 {formatDate(meta.generatedAt)}</span>
            </span>
          </div>
        </div>

        <Tile className="snapshot-tile" aria-label="数据快照概览">
          <div className="row-between snapshot-head">
            <Tag type="green" size="sm">ATLAS SNAPSHOT</Tag>
            <span className="cds--helper-text mono app-muted">meta@{meta.commitShort}</span>
          </div>
          <div className="snapshot-rows">
            {snapshotRows.map((row) => (
              <div key={row.kind} className="snapshot-row">
                <KindIcon kind={row.kind} size="md" />
                <div className="flex-1">
                  <div className="row-between snapshot-row-head">
                    <span className="cds--heading-01">{row.label}</span>
                    <span className="cds--helper-text app-muted">{formatNumber(row.count)} 个集合</span>
                  </div>
                  <ProgressBar
                    label={`${row.label} 规则条目占比`}
                    hideLabel
                    value={entries.all ? (row.entries / entries.all) * 100 : 0}
                    max={100}
                    size="small"
                    className="snapshot-progress"
                  />
                  <span className="cds--helper-text app-muted">{formatNumber(row.entries)} 条规则</span>
                </div>
              </div>
            ))}
          </div>
          <hr className="app-divider" />
          <div className="row-between snapshot-total">
            <span className="cds--body-01 app-secondary">规则条目合计</span>
            <strong className="cds--heading-04 snapshot-total-value">{formatNumber(entries.all)}</strong>
          </div>
        </Tile>
      </section>

      {/* ------------------------------ Stats ------------------------------ */}
      <section className="stats-grid" aria-label="数据概览">
        {statCards.map((item) => {
          const Icon = item.icon;
          return (
            <Tile key={item.key} className="stat-tile">
              <span className={`icon-tile icon-tile--${item.tone}`} aria-hidden="true">
                <Icon size={20} />
              </span>
              <div className="stat-tile-copy">
                <span className="cds--label-01 app-muted">{item.label}</span>
                <strong className="cds--heading-04 stat-value">{item.value}</strong>
                <span className="cds--helper-text app-muted">{item.note}</span>
              </div>
            </Tile>
          );
        })}
      </section>

      {/* ------------------------------ Kinds ------------------------------ */}
      <section className="home-section">
        <div className="section-head">
          <div>
            <span className="cds--label-01 app-muted section-eyebrow">COLLECTIONS</span>
            <h2 className="cds--heading-04 section-title">三种集合，一张地图</h2>
          </div>
          <p className="cds--body-01 app-secondary section-intro">
            按匹配对象划分的三大规则集合，每一类都提供标准版与按需加载的验证索引，方便快速定位与核对。
          </p>
        </div>

        <div className="kind-grid">
          {TYPE_CARDS.map((card) => {
            const kindMeta = KIND_META[card.kind];
            const collectionCount = counts[card.kind];
            const entryCount = entries[card.kind];
            const fab =
              card.kind === 'geosite'
                ? `标准版 ${formatNumber(counts.geositeFull)} · Lite ${counts.geositeLite}`
                : card.kind === 'geoip'
                  ? `标准版 ${formatNumber(counts.geoipFull)} · Lite ${counts.geoipLite}`
                  : '每个 AS 一个独立集合';
            return (
              <Tile key={card.kind} className="kind-card">
                <div className="kind-card-body">
                  <div className="row-between">
                    <KindIcon kind={card.kind} size="lg" />
                    <div className="kind-card-count">
                      <strong className="cds--heading-04">{formatNumber(collectionCount)}</strong>
                      <span className="cds--helper-text app-muted">个集合</span>
                    </div>
                  </div>
                  <h3 className="cds--heading-03 kind-card-title">{card.title}</h3>
                  <p className="cds--body-01 app-secondary kind-card-desc">{card.desc}</p>
                  <div className="kind-card-meta">
                    <Tag type="gray" size="sm" renderIcon={List}>
                      {formatNumber(entryCount)} 条规则
                    </Tag>
                    <span className="cds--helper-text app-muted">{fab}</span>
                  </div>
                  <div className="kind-card-examples">
                    {card.examples.map((example) => (
                      <Button
                        key={example.label}
                        kind="tertiary"
                        size="sm"
                        className="mono"
                        onClick={() => example.id && openCollection(example.id)}
                      >
                        {example.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="kind-card-footer">
                  <Button
                    kind="tertiary"
                    size="sm"
                    renderIcon={ArrowRight}
                    className="kind-card-browse"
                    onClick={() => navigate(`/collections?tab=${card.kind}`)}
                  >
                    浏览全部 {kindMeta.label}
                  </Button>
                </div>
              </Tile>
            );
          })}
        </div>
      </section>

      {/* ------------------------------ Hot + Composition ------------------------------ */}
      <section className="hot-grid">
        <Tile className="hot-tile">
          <div className="card-head">
            <span className="inline-row section-eyebrow-row">
              <Flash size={16} className="app-icon-warning" aria-hidden="true" />
              <span className="cds--label-01 app-muted section-eyebrow">POPULAR SETS</span>
            </span>
            <h2 className="cds--heading-03 card-title">收录最多的集合</h2>
          </div>
          <div className="hot-switcher">
            <ContentSwitcher
              size="sm"
              selectedIndex={HOT_TABS.indexOf(hotTab)}
              onChange={({ index }) => setHotTab(HOT_TABS[index ?? 0])}
            >
              <Switch name="geosite" text="GeoSite" />
              <Switch name="geoip" text="GeoIP" />
              <Switch name="asn" text="ASN" />
            </ContentSwitcher>
          </div>
          <div className="hot-list">
            {hotRows.map((row, index) => (
              <button
                type="button"
                key={row.id}
                className="hot-row row-clickable"
                onClick={() => openCollection(row.id)}
              >
                <span className={`mono hot-rank ${index < 3 ? 'hot-rank--top' : ''}`}>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="hot-main">
                  <span className="inline-row hot-name-row">
                    <span className="mono hot-name">{row.name}</span>
                    <span className="cds--helper-text app-muted hot-title">{row.title}</span>
                  </span>
                  <span className="cds--helper-text app-muted hot-sub">{row.sub}</span>
                </span>
                <span className="hot-meta">
                  <strong className="hot-count">{formatNumber(row.count)}</strong>
                  <span className="cds--helper-text app-muted">条规则</span>
                </span>
                <ArrowRight size={16} className="app-icon-muted hot-arrow" aria-hidden="true" />
              </button>
            ))}
          </div>
          <div className="card-footer row-between hot-footer">
            <span className="cds--helper-text app-muted">
              当前共 {formatNumber(hotTotalCollections)} 个 {KIND_META[hotTab].label} 集合
            </span>
            <Button
              kind="ghost"
              size="sm"
              renderIcon={ArrowRight}
              onClick={() => navigate(`/collections?tab=${hotTab}`)}
            >
              查看全部
            </Button>
          </div>
        </Tile>

        <Tile className="composition-tile">
          <div className="card-head">
            <span className="cds--label-01 app-muted section-eyebrow">COMPOSITION</span>
            <h2 className="cds--heading-03 card-title">集合构成</h2>
          </div>
          <div className="composition-total">
            <strong className="cds--heading-03">{formatCompact(entries.all)}</strong>
            <span className="cds--helper-text app-muted">规则条目合计</span>
          </div>
          <div className="composition-bar" role="img" aria-label="规则条目构成">
            {entryShares.map((item) => (
              <span
                key={item.key}
                className="composition-seg"
                style={{ width: `${item.share}%`, backgroundColor: item.color }}
              />
            ))}
          </div>
          <div className="composition-legend">
            {entryShares.map((item) => (
              <div key={item.key} className="row-between composition-legend-row">
                <span className="inline-row">
                  <span
                    className="composition-dot"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="cds--body-01">{item.label}</span>
                </span>
                <span className="inline-row composition-legend-value">
                  <strong>{formatCompact(item.value)}</strong>
                  <span className="cds--helper-text app-muted">{percent(item.value, entries.all)}</span>
                </span>
              </div>
            ))}
          </div>
          <hr className="app-divider" />
          <div className="composition-attrs">
            <span className="cds--heading-01">GeoSite 属性子集</span>
            <span className="cds--helper-text app-muted">@ 后缀表示只保留某一类网络环境或用途的规则</span>
            <div className="composition-attr-buttons">
              {meta.attrs.map((attr) => (
                <Button
                  key={attr.key}
                  kind="tertiary"
                  size="sm"
                  onClick={() => navigate(`/collections?tab=geosite&attr=${encodeURIComponent(attr.key)}`)}
                >
                  <span className="mono">@{attr.key}</span>
                  <span className="cds--helper-text app-muted composition-attr-count">
                    {formatNumber(attr.collections)} 个集合
                  </span>
                </Button>
              ))}
            </div>
          </div>
        </Tile>
      </section>

      {/* ------------------------------ CTA ------------------------------ */}
      <Tile className="cta-tile">
        <div className="cta-top">
          <div className="cta-copy">
            <span className="cds--label-01 cta-eyebrow">VERIFIER</span>
            <h2 className="cds--heading-04 cta-title">它到底在不在里面？</h2>
            <p className="cds--body-01 app-secondary cta-desc">
              输入一个域名、IP、CIDR 网段或 AS 号，匹配引擎会遍历全部集合，告诉你命中了哪些集合，以及命中的是哪一条规则。
            </p>
          </div>
          <div className="cta-actions">
            <Button kind="primary" size="lg" renderIcon={Search} onClick={() => navigate('/check')}>
              打开包含验证
            </Button>
          </div>
        </div>
        <hr className="app-divider" />
        <ol className="cta-steps" aria-label="包含验证步骤">
          <li className="cta-step">
            <span className="cta-step-num">1</span>
            <div>
              <h3 className="cds--heading-01">输入目标</h3>
              <p className="cds--helper-text app-muted">域名、IP、CIDR 或 AS 号，自动识别并归一化。</p>
            </div>
          </li>
          <li className="cta-step">
            <span className="cta-step-num">2</span>
            <div>
              <h3 className="cds--heading-01">本地匹配</h3>
              <p className="cds--helper-text app-muted">浏览器内构建索引，逐条核对包含关系。</p>
            </div>
          </li>
          <li className="cta-step">
            <span className="cta-step-num">3</span>
            <div>
              <h3 className="cds--heading-01">查看结果</h3>
              <p className="cds--helper-text app-muted">分组展示命中规则，一键查看集合详情。</p>
            </div>
          </li>
        </ol>
      </Tile>
    </div>
  );
}

export default HomePage;
