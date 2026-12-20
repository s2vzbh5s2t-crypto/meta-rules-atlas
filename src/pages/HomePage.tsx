import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Avatar,
  Button,
  Card,
  Col,
  Divider,
  List,
  Progress,
  RadioGroup,
  Row,
  Space,
  Steps,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import {
  IconApps,
  IconArrowRight,
  IconBolt,
  IconConnectionPoint1,
  IconGlobe,
  IconLayers,
  IconOrderedList,
  IconSafe,
  IconSearch,
} from '@douyinfe/semi-icons';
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

type KindColor = 'blue' | 'teal' | 'violet';
type AvatarColor = KindColor | 'orange' | 'cyan';

const KIND_AVATAR_COLOR: Record<CollectionKind, KindColor> = {
  geosite: 'blue',
  geoip: 'teal',
  asn: 'violet',
};

const KIND_DOT_COLOR: Record<CollectionKind, string> = {
  geosite: 'rgb(var(--semi-blue-5))',
  geoip: 'rgb(var(--semi-teal-5))',
  asn: 'rgb(var(--semi-violet-5))',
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
        end: gs,
        color: 'blue' as KindColor,
      },
      {
        key: 'geoip' as const,
        label: 'GeoIP 网段条目',
        value: entries.geoip,
        share: gi,
        end: gs + gi,
        color: 'teal' as KindColor,
      },
      {
        key: 'asn' as const,
        label: 'ASN 网段条目',
        value: entries.asn,
        share: Math.max(0, 100 - gs - gi),
        end: 100,
        color: 'violet' as KindColor,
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
    color: AvatarColor;
    icon: typeof IconApps;
  }> = [
    {
      key: 'collections',
      label: '集合总数',
      value: formatNumber(counts.collections),
      note: 'GeoSite · GeoIP · ASN 合计',
      color: 'blue',
      icon: IconApps,
    },
    {
      key: 'entries',
      label: '规则条目',
      value: formatNumber(counts.entries),
      note: '域名与 CIDR 条目去重前合计',
      color: 'violet',
      icon: IconOrderedList,
    },
    {
      key: 'geosite',
      label: 'GeoSite 域名集合',
      value: formatNumber(counts.geosite),
      note: `标准版 ${formatNumber(counts.geositeFull)} · Lite ${counts.geositeLite}`,
      color: 'teal',
      icon: IconGlobe,
    },
    {
      key: 'network',
      label: '网段集合',
      value: formatNumber(counts.geoip + counts.asn),
      note: `GeoIP ${formatNumber(counts.geoip)} · ASN ${formatNumber(counts.asn)}`,
      color: 'orange',
      icon: IconConnectionPoint1,
    },
  ];

  const hotRows = hotLists[hotTab];
  const hotTotalCollections = hotTab === 'asn' ? counts.asn : hotTab === 'geosite' ? counts.geosite : counts.geoip;

  return (
    <div className="page">
      {/* ------------------------------ Hero ------------------------------ */}
      <Row gutter={[32, 24]} align="middle">
        <Col xs={24} lg={14}>
          <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
            <Tag color="blue" type="light" size="large" prefixIcon={<IconLayers size="small" />}>
              MetaCubeX / meta-rules-dat · 规则集合图鉴
            </Tag>
            <Typography.Title heading={1} style={{ margin: 0 }}>
              看清每一个集合，
              <br />
              验证每一条规则
            </Typography.Title>
            <Typography.Paragraph type="secondary" style={{ fontSize: 16, lineHeight: '26px', maxWidth: 640 }}>
              GeoSite 域名、GeoIP 网段与 ASN 自治系统，一处搜索、筛选与核对。输入域名、IP 或 AS 号，立刻知道它被哪些规则集合收录。
            </Typography.Paragraph>

            <div style={{ width: '100%', maxWidth: 640 }}>
              <SmartSearch variant="hero" />
            </div>

            <Space wrap align="center" spacing={8}>
              <Typography.Text type="tertiary" size="small">
                试试
              </Typography.Text>
              {HERO_EXAMPLES.map((item) => (
                <Button
                  key={item.q}
                  theme="light"
                  type="primary"
                  size="small"
                  onClick={() => navigate(`/check?q=${encodeURIComponent(item.q)}&type=auto`)}
                >
                  <span className="mono">{item.label}</span>
                  <Typography.Text type="tertiary" size="small" style={{ marginLeft: 6 }}>
                    {item.hint}
                  </Typography.Text>
                </Button>
              ))}
              <Typography.Text type="tertiary" size="small">
                或搜索
              </Typography.Text>
              <Button
                theme="borderless"
                type="primary"
                size="small"
                className="mono"
                onClick={() => navigate('/collections?q=category-ai-!cn')}
              >
                category-ai-!cn
              </Button>
            </Space>

            <Space wrap align="center" spacing={16}>
              <Space align="center" spacing={6}>
                <IconSafe style={{ color: 'var(--semi-color-success)' }} />
                <Typography.Text type="tertiary" size="small">
                  所有验证均在浏览器本地完成
                </Typography.Text>
              </Space>
              <Space align="center" spacing={6}>
                <IconBolt style={{ color: 'var(--semi-color-warning)' }} />
                <Typography.Text type="tertiary" size="small">
                  数据快照 {formatDate(meta.generatedAt)}
                </Typography.Text>
              </Space>
            </Space>
          </Space>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            shadows="hover"
            aria-label="数据快照概览"
            title={
              <Space align="center" spacing={8} wrap>
                <Tag color="green" type="light" size="small">
                  ATLAS SNAPSHOT
                </Tag>
                <Typography.Text type="tertiary" size="small" className="mono">
                  meta@{meta.commitShort}
                </Typography.Text>
              </Space>
            }
          >
            <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
              {snapshotRows.map((row) => (
                <Space key={row.kind} align="center" spacing={12} style={{ width: '100%' }}>
                  <KindIcon kind={row.kind} size="md" />
                  <div className="flex-1">
                    <div className="row-between" style={{ flexWrap: 'nowrap' }}>
                      <Typography.Text strong>{row.label}</Typography.Text>
                      <Typography.Text type="secondary" size="small">
                        {formatNumber(row.count)} 个集合
                      </Typography.Text>
                    </div>
                    <Progress
                      percent={Math.max(8, (row.entries / entries.all) * 100)}
                      stroke={KIND_AVATAR_COLOR[row.kind]}
                      showInfo={false}
                      size="small"
                      aria-label={`${row.label} 规则条目占比`}
                    />
                    <Typography.Text type="tertiary" size="small">
                      {formatNumber(row.entries)} 条规则
                    </Typography.Text>
                  </div>
                </Space>
              ))}
              <Divider style={{ margin: 0 }} />
              <div className="row-between" style={{ width: '100%' }}>
                <Typography.Text type="secondary">规则条目合计</Typography.Text>
                <Typography.Title heading={4} style={{ margin: 0 }}>
                  {formatNumber(entries.all)}
                </Typography.Title>
              </div>
            </Space>
          </Card>
        </Col>
      </Row>

      {/* ------------------------------ Stats ------------------------------ */}
      <Row gutter={[16, 16]} aria-label="数据概览">
        {statCards.map((item) => {
          const Icon = item.icon;
          return (
            <Col key={item.key} xs={12} lg={6}>
              <Card bordered style={{ height: '100%' }}>
                <Space align="center" spacing={12} style={{ width: '100%' }}>
                  <Avatar shape="square" color={item.color} size="default">
                    <Icon />
                  </Avatar>
                  <Space vertical align="start" spacing={0} style={{ minWidth: 0 }}>
                    <Typography.Text type="tertiary" size="small">
                      {item.label}
                    </Typography.Text>
                    <Typography.Title heading={3} style={{ margin: 0 }}>
                      {item.value}
                    </Typography.Title>
                    <Typography.Text type="tertiary" size="small">
                      {item.note}
                    </Typography.Text>
                  </Space>
                </Space>
              </Card>
            </Col>
          );
        })}
      </Row>

      {/* ------------------------------ Kinds ------------------------------ */}
      <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
        <div className="row-between" style={{ alignItems: 'flex-end' }}>
          <Space vertical align="start" spacing={4}>
            <Typography.Text type="tertiary" size="small" strong>
              COLLECTIONS
            </Typography.Text>
            <Typography.Title heading={2} style={{ margin: 0 }}>
              三种集合，一张地图
            </Typography.Title>
          </Space>
          <Typography.Paragraph type="secondary" style={{ maxWidth: 520, margin: 0 }}>
            按匹配对象划分的三大规则集合，每一类都提供标准版与按需加载的验证索引，方便快速定位与核对。
          </Typography.Paragraph>
        </div>

        <Row gutter={[16, 16]}>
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
              <Col key={card.kind} xs={24} md={8}>
                <Card
                  bordered
                  style={{ height: '100%' }}
                  footerLine
                  footer={
                    <Button
                      theme="borderless"
                      type="primary"
                      block
                      icon={<IconArrowRight />}
                      iconPosition="right"
                      onClick={() => navigate(`/collections?tab=${card.kind}`)}
                    >
                      浏览全部 {kindMeta.label}
                    </Button>
                  }
                >
                  <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
                    <div className="row-between" style={{ width: '100%' }}>
                      <KindIcon kind={card.kind} size="lg" />
                      <Space vertical align="end" spacing={0}>
                        <Typography.Title heading={3} style={{ margin: 0 }}>
                          {formatNumber(collectionCount)}
                        </Typography.Title>
                        <Typography.Text type="tertiary" size="small">
                          个集合
                        </Typography.Text>
                      </Space>
                    </div>
                    <Typography.Title heading={4} style={{ margin: 0 }}>
                      {card.title}
                    </Typography.Title>
                    <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                      {card.desc}
                    </Typography.Paragraph>
                    <Space wrap align="center" spacing={8}>
                      <Tag color="grey" type="light" size="small" prefixIcon={<IconOrderedList size="small" />}>
                        {formatNumber(entryCount)} 条规则
                      </Tag>
                      <Typography.Text type="tertiary" size="small">
                        {fab}
                      </Typography.Text>
                    </Space>
                    <Space wrap spacing={8}>
                      {card.examples.map((example) => (
                        <Button
                          key={example.label}
                          theme="light"
                          type="tertiary"
                          size="small"
                          className="mono"
                          onClick={() => example.id && openCollection(example.id)}
                        >
                          {example.label}
                        </Button>
                      ))}
                    </Space>
                  </Space>
                </Card>
              </Col>
            );
          })}
        </Row>
      </Space>

      {/* ------------------------------ Hot + Composition ------------------------------ */}
      <Row gutter={[24, 24]}>
        <Col xs={24} lg={14}>
          <Card
            style={{ height: '100%' }}
            title={
              <Space vertical align="start" spacing={2}>
                <Space align="center" spacing={4}>
                  <IconBolt size="small" style={{ color: 'var(--semi-color-warning)' }} />
                  <Typography.Text type="tertiary" size="small" strong>
                    POPULAR SETS
                  </Typography.Text>
                </Space>
                <Typography.Title heading={4} style={{ margin: 0 }}>
                  收录最多的集合
                </Typography.Title>
              </Space>
            }
            footer={
              <div className="row-between" style={{ width: '100%' }}>
                <Typography.Text type="tertiary" size="small">
                  当前共 {formatNumber(hotTotalCollections)} 个 {KIND_META[hotTab].label} 集合
                </Typography.Text>
                <Button
                  theme="borderless"
                  type="primary"
                  size="small"
                  icon={<IconArrowRight />}
                  iconPosition="right"
                  onClick={() => navigate(`/collections?tab=${hotTab}`)}
                >
                  查看全部
                </Button>
              </div>
            }
          >
            <div style={{ marginBottom: 8 }}>
              <RadioGroup
                type="button"
                buttonSize="small"
                aria-label="热门集合类型"
                value={hotTab}
                onChange={(event) => setHotTab(event.target.value as CollectionKind)}
                options={[
                  { value: 'geosite', label: KIND_META.geosite.label },
                  { value: 'geoip', label: KIND_META.geoip.label },
                  { value: 'asn', label: KIND_META.asn.label },
                ]}
              />
            </div>
            <List
              split={false}
              dataSource={hotRows}
              renderItem={(row, index) => (
                <List.Item
                  className="row-clickable"
                  style={{ padding: '10px 8px', borderRadius: 'var(--semi-border-radius-small)' }}
                  onClick={() => openCollection(row.id)}
                  header={
                    <Typography.Text
                      type={index !== undefined && index < 3 ? 'primary' : 'tertiary'}
                      strong={index !== undefined && index < 3}
                      className="mono"
                      style={{ width: 24 }}
                    >
                      {String((index ?? 0) + 1).padStart(2, '0')}
                    </Typography.Text>
                  }
                  main={
                    <div style={{ minWidth: 0 }}>
                      <Space align="center" spacing={8} wrap>
                        <Button
                          theme="borderless"
                          type="primary"
                          size="small"
                          className="mono"
                          style={{ padding: 0, height: 'auto' }}
                          onClick={(event) => {
                            event.stopPropagation();
                            openCollection(row.id);
                          }}
                        >
                          {row.name}
                        </Button>
                        <Typography.Text type="secondary" size="small">
                          {row.title}
                        </Typography.Text>
                      </Space>
                      <div>
                        <Typography.Text type="tertiary" size="small">
                          {row.sub}
                        </Typography.Text>
                      </div>
                    </div>
                  }
                  extra={
                    <Space align="center" spacing={8}>
                      <Space vertical align="end" spacing={0}>
                        <Typography.Text strong>{formatNumber(row.count)}</Typography.Text>
                        <Typography.Text type="tertiary" size="small">
                          条规则
                        </Typography.Text>
                      </Space>
                      <IconArrowRight style={{ color: 'var(--semi-color-text-3)' }} />
                    </Space>
                  }
                />
              )}
            />
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            style={{ height: '100%' }}
            title={
              <Space vertical align="start" spacing={2}>
                <Typography.Text type="tertiary" size="small" strong>
                  COMPOSITION
                </Typography.Text>
                <Typography.Title heading={4} style={{ margin: 0 }}>
                  集合构成
                </Typography.Title>
              </Space>
            }
          >
            <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
              <Space vertical align="start" spacing={2}>
                <Typography.Title heading={3} style={{ margin: 0 }}>
                  {formatCompact(entries.all)}
                </Typography.Title>
                <Typography.Text type="tertiary" size="small">
                  规则条目合计
                </Typography.Text>
              </Space>

              <Progress
                percent={100}
                showInfo={false}
                size="large"
                stroke={entryShares.map((item) => ({ percent: item.end, color: item.color }))}
                aria-label="规则条目构成"
                style={{ width: '100%' }}
              />

              <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
                {entryShares.map((item) => (
                  <div key={item.key} className="row-between" style={{ width: '100%', flexWrap: 'nowrap' }}>
                    <Space align="center" spacing={8}>
                      <span
                        aria-hidden="true"
                        style={{
                          display: 'inline-block',
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: KIND_DOT_COLOR[item.key],
                        }}
                      />
                      <Typography.Text>{item.label}</Typography.Text>
                    </Space>
                    <Space align="center" spacing={8}>
                      <Typography.Text strong>{formatCompact(item.value)}</Typography.Text>
                      <Typography.Text type="tertiary" size="small">
                        {percent(item.value, entries.all)}
                      </Typography.Text>
                    </Space>
                  </div>
                ))}
              </Space>

              <Divider style={{ margin: 0 }} />

              <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
                <Typography.Text strong>GeoSite 属性子集</Typography.Text>
                <Typography.Text type="tertiary" size="small">
                  @ 后缀表示只保留某一类网络环境或用途的规则
                </Typography.Text>
                <Space wrap spacing={8}>
                  {meta.attrs.map((attr) => (
                    <Button
                      key={attr.key}
                      theme="light"
                      type="tertiary"
                      size="small"
                      onClick={() => navigate(`/collections?tab=geosite&attr=${encodeURIComponent(attr.key)}`)}
                    >
                      <span className="mono">@{attr.key}</span>
                      <Typography.Text type="tertiary" size="small" style={{ marginLeft: 6 }}>
                        {formatNumber(attr.collections)} 个集合
                      </Typography.Text>
                    </Button>
                  ))}
                </Space>
              </Space>
            </Space>
          </Card>
        </Col>
      </Row>

      {/* ------------------------------ CTA ------------------------------ */}
      <Card shadows="hover" bodyStyle={{ padding: 32 }}>
        <Space vertical align="start" spacing={24} style={{ width: '100%' }}>
          <Row gutter={[24, 16]} align="middle" style={{ width: '100%' }}>
            <Col xs={24} lg={14}>
              <Space vertical align="start" spacing={8}>
                <Typography.Text type="primary" size="small" strong>
                  VERIFIER
                </Typography.Text>
                <Typography.Title heading={2} style={{ margin: 0 }}>
                  它到底在不在里面？
                </Typography.Title>
                <Typography.Paragraph type="secondary" style={{ margin: 0, maxWidth: 640 }}>
                  输入一个域名、IP、CIDR 网段或 AS 号，匹配引擎会遍历全部集合，告诉你命中了哪些集合，以及命中的是哪一条规则。
                </Typography.Paragraph>
              </Space>
            </Col>
            <Col xs={24} lg={10}>
              <div className="cta-actions">
                <Button
                  theme="solid"
                  type="primary"
                  size="large"
                  icon={<IconSearch />}
                  onClick={() => navigate('/check')}
                >
                  打开包含验证
                </Button>
              </div>
            </Col>
          </Row>

          <Divider style={{ margin: 0 }} />

          <Steps type="basic" current={-1} aria-label="包含验证步骤">
            <Steps.Step title="输入目标" description="域名、IP、CIDR 或 AS 号，自动识别并归一化。" />
            <Steps.Step title="本地匹配" description="浏览器内构建索引，逐条核对包含关系。" />
            <Steps.Step title="查看结果" description="分组展示命中规则，一键查看集合详情。" />
          </Steps>
        </Space>
      </Card>
    </div>
  );
}

export default HomePage;
