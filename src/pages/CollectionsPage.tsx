import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Avatar,
  Banner,
  Button,
  Card,
  Col,
  Divider,
  Empty,
  Input,
  List,
  Pagination,
  RadioGroup,
  Row,
  Select,
  Skeleton,
  Space,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import {
  IconArrowRight,
  IconFilter,
  IconRefresh,
  IconSearch,
} from '@douyinfe/semi-icons';
import { AttrChips } from '../components/AttrChips';
import { KindIcon } from '../components/KindIcon';
import { useApp, useCatalog } from '../context/AppContext';
import { formatBytes, formatNumber } from '../lib/format';
import {
  GEOIP_GROUP_LABELS,
  GEOSITE_GROUP_LABELS,
  KIND_META,
  attrMeta,
  collectionSubtitle,
  collectionTitle,
} from '../lib/labels';
import {
  asnRowsFromCatalog,
  type AsnRow,
  type Collection,
  type CollectionKind,
} from '../lib/types';

const PAGE_SIZE = 20;
const ALL_VALUE = '__all__';
const TABS: CollectionKind[] = ['geosite', 'geoip', 'asn'];

type SortKey = 'count-desc' | 'count-asc' | 'name-asc' | 'size-desc' | 'num-asc' | 'num-desc';

const SORT_OPTIONS: Record<CollectionKind, Array<{ value: SortKey; label: string }>> = {
  geosite: [
    { value: 'count-desc', label: '条目数：从多到少' },
    { value: 'count-asc', label: '条目数：从少到多' },
    { value: 'name-asc', label: '名称：A → Z' },
    { value: 'size-desc', label: 'MRS 体积：从大到小' },
  ],
  geoip: [
    { value: 'count-desc', label: '条目数：从多到少' },
    { value: 'count-asc', label: '条目数：从少到多' },
    { value: 'name-asc', label: '名称：A → Z' },
    { value: 'size-desc', label: 'MRS 体积：从大到小' },
  ],
  asn: [
    { value: 'count-desc', label: '条目数：从多到少' },
    { value: 'count-asc', label: '条目数：从少到多' },
    { value: 'num-asc', label: 'AS 编号：从小到大' },
    { value: 'num-desc', label: 'AS 编号：从大到小' },
  ],
};

const MIN_OPTIONS = [
  { value: ALL_VALUE, label: '不限条目数' },
  { value: '10', label: '≥ 10 条' },
  { value: '100', label: '≥ 100 条' },
  { value: '1000', label: '≥ 1,000 条' },
  { value: '10000', label: '≥ 10,000 条' },
];

const TAB_DESC: Record<CollectionKind, string> = {
  geosite: '按域名匹配网站与服务。标准版收录全部规则，Lite 版只保留常用分类，体积更小。',
  geoip: '按 CIDR 网段匹配 IP。涵盖国家 / 地区与 Cloudflare、Telegram 等常用服务的专属网段。',
  asn: '按自治系统（AS）编号归档的 CIDR 网段，共 8 万余个集合，首次切换到本页时按需加载目录。',
};

function parseTab(value: string | null): CollectionKind {
  return value === 'geoip' || value === 'asn' ? value : 'geosite';
}

function parseSort(kind: CollectionKind, value: string | null): SortKey {
  const allowed = SORT_OPTIONS[kind].map((item) => item.value) as string[];
  return value && allowed.includes(value) ? (value as SortKey) : 'count-desc';
}

function sortCollections(list: Collection[], sort: SortKey): Collection[] {
  const out = [...list];
  switch (sort) {
    case 'count-asc':
      out.sort((a, b) => a.count - b.count || a.name.localeCompare(b.name));
      break;
    case 'name-asc':
      out.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
      break;
    case 'size-desc':
      out.sort((a, b) => (b.sizes.mrs ?? b.sizes.list) - (a.sizes.mrs ?? a.sizes.list) || b.count - a.count);
      break;
    default:
      out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }
  return out;
}

function sortAsnRows(rows: AsnRow[], sort: SortKey): AsnRow[] {
  const out = [...rows];
  switch (sort) {
    case 'count-asc':
      out.sort((a, b) => a.count - b.count || a.num - b.num);
      break;
    case 'num-asc':
      out.sort((a, b) => a.num - b.num);
      break;
    case 'num-desc':
      out.sort((a, b) => b.num - a.num);
      break;
    default:
      out.sort((a, b) => b.count - a.count || b.num - a.num);
  }
  return out;
}

function matchesQuery(collection: Collection, tokens: string[]): boolean {
  if (!tokens.length) return true;
  const haystack = `${collection.name} ${collection.base} ${collectionTitle(collection)} ${collectionTitle(collection).toLowerCase()} ${collection.attrs
    .map((a) => `@${a}`)
    .join(' ')} ${collection.id}`.toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

function Metric({
  value,
  label,
  className,
}: {
  value: string;
  label: string;
  className?: string;
}) {
  return (
    <Space vertical align="end" spacing={0} className={className}>
      <Typography.Text strong>{value}</Typography.Text>
      <Typography.Text type="tertiary" size="small">
        {label}
      </Typography.Text>
    </Space>
  );
}

function RowNameButton({ label, onClick, ariaLabel }: { label: string; onClick: () => void; ariaLabel: string }) {
  return (
    <Button
      theme="borderless"
      type="primary"
      size="small"
      className="mono"
      style={{ padding: 0, height: 'auto' }}
      aria-label={ariaLabel}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {label}
    </Button>
  );
}

function CollectionRow({ collection, onOpen }: { collection: Collection; onOpen: (id: string) => void }) {
  const subtitle = collectionSubtitle(collection);
  const title = collectionTitle(collection);
  const details: string[] = [];
  if (collection.kind === 'geosite' && collection.count > 0) {
    const parts = [
      (collection.exactCount ?? 0) > 0 ? `精确 ${formatNumber(collection.exactCount ?? 0)}` : null,
      (collection.suffixCount ?? 0) > 0 ? `通配 ${formatNumber(collection.suffixCount ?? 0)}` : null,
    ].filter(Boolean);
    if (parts.length) details.push(parts.join(' / '));
  }
  if (collection.kind === 'geoip') {
    details.push(`IPv4 ${formatNumber(collection.v4Count ?? 0)} / IPv6 ${formatNumber(collection.v6Count ?? 0)}`);
  }
  const subText = details.length ? `${subtitle} · ${details.join(' · ')}` : subtitle;
  return (
    <List.Item
      className="row-clickable"
      style={{ padding: '12px 8px', borderRadius: 'var(--semi-border-radius-small)' }}
      onClick={() => onOpen(collection.id)}
      header={<KindIcon kind={collection.kind} size="md" />}
      main={
        <div style={{ minWidth: 0 }}>
          <Space align="center" spacing={8} wrap>
            <RowNameButton
              label={collection.name}
              ariaLabel={`查看集合 ${collection.name} 的详情`}
              onClick={() => onOpen(collection.id)}
            />
            {collection.variant === 'lite' && (
              <Tag color="orange" type="light" size="small">
                LITE
              </Tag>
            )}
            {title.toLowerCase() !== collection.name.toLowerCase() && (
              <Typography.Text type="secondary" size="small">
                {title}
              </Typography.Text>
            )}
            <AttrChips attrs={collection.attrs} size="sm" />
          </Space>
          <div>
            <Typography.Text type="tertiary" size="small">
              {subText}
            </Typography.Text>
          </div>
        </div>
      }
      extra={
        <Space align="center" spacing={12}>
          <Metric value={formatNumber(collection.count)} label="条规则" />
          <Metric
            value={formatBytes(collection.sizes.mrs ?? collection.sizes.list)}
            label={collection.sizes.mrs ? 'MRS' : 'LIST'}
            className="row-metric-optional"
          />
          <IconArrowRight style={{ color: 'var(--semi-color-text-3)' }} />
        </Space>
      }
    />
  );
}

function AsnRowItem({ row, onOpen }: { row: AsnRow; onOpen: (id: string) => void }) {
  return (
    <List.Item
      className="row-clickable"
      style={{ padding: '12px 8px', borderRadius: 'var(--semi-border-radius-small)' }}
      onClick={() => onOpen(row.id)}
      header={<KindIcon kind="asn" size="md" />}
      main={
        <div style={{ minWidth: 0 }}>
          <Space align="center" spacing={8} wrap>
            <RowNameButton
              label={row.name}
              ariaLabel={`查看 ASN 集合 ${row.name} 的详情`}
              onClick={() => onOpen(row.id)}
            />
            <Typography.Text type="secondary" size="small">
              自治系统网段集合
            </Typography.Text>
          </Space>
          <div>
            <Typography.Text type="tertiary" size="small">
              CIDR 网段 · asn/{row.name}.list
            </Typography.Text>
          </div>
        </div>
      }
      extra={
        <Space align="center" spacing={12}>
          <Metric value={formatNumber(row.count)} label="条规则" />
          <Metric value={formatBytes(row.mrsSize)} label="MRS" className="row-metric-optional" />
          <IconArrowRight style={{ color: 'var(--semi-color-text-3)' }} />
        </Space>
      }
    />
  );
}

export function CollectionsPage() {
  const { asnCatalog, asnError, loadAsn, openCollection } = useApp();
  const { catalog, meta } = useCatalog();
  const [searchParams, setSearchParams] = useSearchParams();

  const tab = parseTab(searchParams.get('tab'));
  const q = searchParams.get('q') ?? '';
  const variant = searchParams.get('variant') ?? 'all';
  const group = searchParams.get('group') ?? '';
  const attr = searchParams.get('attr') ?? '';
  const min = searchParams.get('min') ?? '';
  const sort = parseSort(tab, searchParams.get('sort'));
  const rawPage = Number(searchParams.get('page') || '1');
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const [searchInput, setSearchInput] = useState(q);
  const [asnLoading, setAsnLoading] = useState(false);

  const updateParams = useCallback(
    (patch: Record<string, string | undefined>, resetPage = true) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value === undefined || value === '') next.delete(key);
            else next.set(key, value);
          }
          if (resetPage) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  // Sync URL → input (back/forward navigation, external links).
  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  // Debounced input → URL.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === q) return undefined;
    const timer = window.setTimeout(() => {
      updateParams({ q: trimmed || undefined, page: undefined }, true);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput, q, updateParams]);

  // Lazy-load the ASN catalogue when the ASN tab is active.
  useEffect(() => {
    if (tab !== 'asn' || asnCatalog) return undefined;
    let cancelled = false;
    setAsnLoading(true);
    loadAsn()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setAsnLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, asnCatalog, loadAsn]);

  const switchTab = (next: CollectionKind) => {
    if (next === tab) return;
    updateParams(
      {
        tab: next === 'geosite' ? undefined : next,
        group: undefined,
        attr: undefined,
        variant: undefined,
        sort: undefined,
        min: undefined,
        page: undefined,
      },
      true,
    );
  };

  const resetFilters = () => {
    setSearchInput('');
    updateParams(
      { q: undefined, variant: undefined, group: undefined, attr: undefined, min: undefined, sort: undefined, page: undefined },
      true,
    );
  };

  const minValue = min ? Number(min) : 0;
  const tokens = useMemo(() => q.toLowerCase().split(/\s+/).filter(Boolean), [q]);

  const asnRows = useMemo(() => (asnCatalog ? asnRowsFromCatalog(asnCatalog) : []), [asnCatalog]);

  const listResult = useMemo(() => {
    if (tab === 'asn') {
      const digits = q.replace(/^as\s*/i, '').replace(/[^\d]/g, '');
      if (q.trim() && !digits) return { rows: [] as AsnRow[], totalEntries: 0 };
      const filtered = asnRows.filter((row) => {
        if (digits && !String(row.num).includes(digits)) return false;
        if (minValue && row.count < minValue) return false;
        return true;
      });
      const sorted = sortAsnRows(filtered, sort);
      return { rows: sorted, totalEntries: sorted.reduce((sum, row) => sum + row.count, 0) };
    }
    const filtered = catalog.collections.filter((collection) => {
      if (collection.kind !== tab) return false;
      if (variant !== 'all' && collection.variant !== variant) return false;
      if (group && collection.group !== group) return false;
      if (attr && !collection.attrs.includes(attr)) return false;
      if (minValue && collection.count < minValue) return false;
      return matchesQuery(collection, tokens);
    });
    const sorted = sortCollections(filtered, sort);
    return {
      rows: sorted,
      totalEntries: sorted.reduce((sum, item) => sum + item.count, 0),
    };
  }, [tab, q, variant, group, attr, minValue, tokens, sort, catalog, asnRows]);

  const totalRows = listResult.rows.length;
  const pageCount = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);

  // Keep the URL page within bounds when the result set shrinks.
  useEffect(() => {
    if (page !== safePage) updateParams({ page: safePage > 1 ? String(safePage) : undefined }, false);
  }, [page, safePage, updateParams]);

  const pagedCollections = useMemo(() => {
    if (tab === 'asn') return [];
    const start = (safePage - 1) * PAGE_SIZE;
    return (listResult.rows as Collection[]).slice(start, start + PAGE_SIZE);
  }, [tab, listResult, safePage]);

  const pagedAsn = useMemo(() => {
    if (tab !== 'asn') return [];
    const start = (safePage - 1) * PAGE_SIZE;
    return (listResult.rows as AsnRow[]).slice(start, start + PAGE_SIZE);
  }, [tab, listResult, safePage]);

  const groupOptions = useMemo(() => {
    if (tab === 'geosite') {
      return [
        { value: ALL_VALUE, label: '全部分组' },
        ...(meta.geositeGroups || []).map((item) => ({ value: item.key, label: item.label })),
      ];
    }
    if (tab === 'geoip') {
      return [
        { value: ALL_VALUE, label: '全部分组' },
        ...(meta.geoipGroups || []).map((item) => ({ value: item.key, label: item.label })),
      ];
    }
    return [];
  }, [tab, meta]);

  const hasActiveFilters = Boolean(q || variant !== 'all' || group || attr || min || sort !== 'count-desc');
  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (q) activeChips.push({ key: 'q', label: `关键词：${q}`, onRemove: () => setSearchInput('') });
  if (variant !== 'all' && tab !== 'asn')
    activeChips.push({
      key: 'variant',
      label: variant === 'lite' ? 'Lite 精简版' : '标准版',
      onRemove: () => updateParams({ variant: undefined }),
    });
  if (group) {
    const label = tab === 'geosite' ? GEOSITE_GROUP_LABELS[group] : GEOIP_GROUP_LABELS[group];
    activeChips.push({ key: 'group', label: `分组：${label || group}`, onRemove: () => updateParams({ group: undefined }) });
  }
  if (attr)
    activeChips.push({
      key: 'attr',
      label: `属性：@${attr}`,
      onRemove: () => updateParams({ attr: undefined }),
    });
  if (min)
    activeChips.push({
      key: 'min',
      label: `≥ ${formatNumber(Number(min))} 条`,
      onRemove: () => updateParams({ min: undefined }),
    });
  if (sort !== 'count-desc')
    activeChips.push({
      key: 'sort',
      label: `排序：${SORT_OPTIONS[tab].find((item) => item.value === sort)?.label ?? sort}`,
      onRemove: () => updateParams({ sort: undefined }),
    });

  const tabCounts: Record<CollectionKind, number> = {
    geosite: meta.counts.geosite,
    geoip: meta.counts.geoip,
    asn: meta.counts.asn,
  };

  const asnLoadingState = tab === 'asn' && !asnCatalog && !asnError;
  const showSkeleton = asnLoadingState || (asnLoading && !asnCatalog && tab === 'asn');
  const asnFailed = tab === 'asn' && Boolean(asnError) && !asnCatalog;

  return (
    <div className="page">
      <Row gutter={[24, 16]} align="bottom" justify="space-between">
        <Col xs={24} lg={14}>
          <Space vertical align="start" spacing={8}>
            <Typography.Text type="tertiary" size="small" strong>
              COLLECTIONS
            </Typography.Text>
            <Typography.Title heading={1} style={{ margin: 0 }}>
              集合浏览
            </Typography.Title>
            <Typography.Paragraph type="secondary" style={{ margin: 0, maxWidth: 680 }}>
              浏览并筛选 meta-rules-dat 中的全部 {formatNumber(meta.counts.collections)} 个规则集合，点击任意一行查看详情、实时预览与接入配置。
            </Typography.Paragraph>
          </Space>
        </Col>
        <Col xs={24} lg={10}>
          <Card bordered bodyStyle={{ padding: '12px 16px' }}>
            <Row>
              {(
                [
                  { label: 'GeoSite 集合', value: meta.counts.geosite },
                  { label: 'GeoIP 集合', value: meta.counts.geoip },
                  { label: 'ASN 集合', value: meta.counts.asn },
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

      <div>
        <RadioGroup
          type="button"
          buttonSize="large"
          aria-label="集合类型"
          value={tab}
          onChange={(event) => switchTab(event.target.value as CollectionKind)}
          options={TABS.map((item) => ({
            value: item,
            label: (
              <Space align="center" spacing={6}>
                <KindIcon kind={item} size="xs" />
                <span>{KIND_META[item].label}</span>
                <Typography.Text type="tertiary" size="small">
                  {KIND_META[item].cn}
                </Typography.Text>
                <Typography.Text type="tertiary" size="small" className="mono">
                  {formatNumber(tabCounts[item])}
                </Typography.Text>
              </Space>
            ),
          }))}
        />
      </div>

      <Card className="browse-panel" bordered>
        <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
          <div className="row-between" style={{ alignItems: 'flex-start', width: '100%' }}>
            <Typography.Paragraph type="secondary" style={{ margin: 0, maxWidth: 640 }}>
              {TAB_DESC[tab]}
            </Typography.Paragraph>
            <div className="browse-search">
              <Input
                value={searchInput}
                onChange={setSearchInput}
                showClear
                prefix={<IconSearch />}
                placeholder={
                  tab === 'asn'
                    ? '输入 AS 编号搜索，例如 13335'
                    : tab === 'geosite'
                      ? '搜索名称、说明或属性，例如 google、@cn'
                      : '搜索名称或说明，例如 cn、telegram'
                }
                aria-label="搜索集合"
                size="large"
              />
            </div>
          </div>

          <Space wrap align="end" spacing={12}>
            {tab !== 'asn' && (
              <Space vertical align="start" spacing={4}>
                <Typography.Text type="tertiary" size="small">
                  版本
                </Typography.Text>
                <RadioGroup
                  type="button"
                  aria-label="版本筛选"
                  value={variant}
                  onChange={(event) => {
                    const value = String(event.target.value);
                    updateParams({ variant: value === 'all' ? undefined : value });
                  }}
                  options={[
                    { value: 'all', label: '全部' },
                    { value: 'full', label: '标准版' },
                    { value: 'lite', label: 'Lite' },
                  ]}
                />
              </Space>
            )}

            {tab !== 'asn' && groupOptions.length > 0 && (
              <Space vertical align="start" spacing={4}>
                <Typography.Text type="tertiary" size="small">
                  分组
                </Typography.Text>
                <Select
                  value={group || ALL_VALUE}
                  onChange={(value) => updateParams({ group: value === ALL_VALUE ? undefined : String(value) })}
                  optionList={groupOptions}
                  style={{ width: 144 }}
                  dropdownMatchSelectWidth={false}
                  aria-label="分组筛选"
                />
              </Space>
            )}

            {tab === 'geosite' && (
              <Space vertical align="start" spacing={4}>
                <Typography.Text type="tertiary" size="small">
                  属性
                </Typography.Text>
                <Select
                  value={attr || ALL_VALUE}
                  onChange={(value) => updateParams({ attr: value === ALL_VALUE ? undefined : String(value) })}
                  optionList={[
                    { value: ALL_VALUE, label: '不限属性' },
                    ...(meta.attrs || []).map((item) => ({
                      value: item.key,
                      label: `@${attrMeta(item.key).short} · ${attrMeta(item.key).label}`,
                    })),
                  ]}
                  style={{ width: 176 }}
                  dropdownMatchSelectWidth={false}
                  aria-label="属性筛选"
                />
              </Space>
            )}

            <Space vertical align="start" spacing={4}>
              <Typography.Text type="tertiary" size="small">
                条目数
              </Typography.Text>
              <Select
                value={min || ALL_VALUE}
                onChange={(value) => updateParams({ min: value === ALL_VALUE ? undefined : String(value) })}
                optionList={MIN_OPTIONS}
                style={{ width: 132 }}
                dropdownMatchSelectWidth={false}
                aria-label="条目数筛选"
              />
            </Space>

            <Space vertical align="start" spacing={4}>
              <Typography.Text type="tertiary" size="small">
                排序
              </Typography.Text>
              <Select
                value={sort}
                onChange={(value) => updateParams({ sort: value === 'count-desc' ? undefined : String(value) })}
                optionList={SORT_OPTIONS[tab]}
                style={{ width: 176 }}
                dropdownMatchSelectWidth={false}
                aria-label="排序方式"
              />
            </Space>

            {hasActiveFilters && (
              <Button theme="borderless" type="tertiary" icon={<IconRefresh />} onClick={resetFilters}>
                重置筛选
              </Button>
            )}
          </Space>

          {activeChips.length > 0 && (
            <Space wrap align="center" spacing={8} style={{ width: '100%' }}>
              <Space align="center" spacing={4}>
                <IconFilter size="small" style={{ color: 'var(--semi-color-text-2)' }} />
                <Typography.Text type="tertiary" size="small">
                  当前筛选
                </Typography.Text>
              </Space>
              {activeChips.map((chip) => (
                <Tag
                  key={chip.key}
                  color="blue"
                  type="light"
                  size="small"
                  closable
                  onClose={chip.onRemove}
                  aria-label={`移除筛选：${chip.label}`}
                >
                  {chip.label}
                </Tag>
              ))}
            </Space>
          )}

          <Divider style={{ margin: 0 }} />

          <Space wrap align="center" spacing={8}>
            {showSkeleton ? (
              <Typography.Text type="tertiary">正在加载 ASN 目录…</Typography.Text>
            ) : (
              <>
                <Typography.Text type="secondary">
                  共 <Typography.Text strong>{formatNumber(totalRows)}</Typography.Text> 个集合
                </Typography.Text>
                <Typography.Text type="tertiary">·</Typography.Text>
                <Typography.Text type="secondary">
                  合计 <Typography.Text strong>{formatNumber(listResult.totalEntries)}</Typography.Text> 条规则
                </Typography.Text>
                {totalRows > PAGE_SIZE && (
                  <>
                    <Typography.Text type="tertiary">·</Typography.Text>
                    <Typography.Text type="secondary">
                      第 {safePage} / {pageCount} 页
                    </Typography.Text>
                  </>
                )}
              </>
            )}
          </Space>

          {asnFailed ? (
            <Banner
              type="danger"
              fullMode={false}
              bordered
              closeIcon={null}
              title="ASN 目录加载失败"
              description={asnError || '请检查网络后重试。'}
              style={{ width: '100%', boxSizing: 'border-box' }}
            >
              <Button
                theme="solid"
                type="primary"
                icon={<IconRefresh />}
                onClick={() => {
                  void loadAsn().catch(() => undefined);
                }}
                style={{ marginTop: 12 }}
              >
                重新加载
              </Button>
            </Banner>
          ) : showSkeleton ? (
            <div aria-busy="true" aria-label="正在加载 ASN 目录" style={{ width: '100%' }}>
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index} className="inline-row" style={{ padding: '12px 0' }}>
                  <Avatar shape="square" color="grey" size="default" aria-hidden="true" />
                  <div className="flex-1">
                    <Skeleton active loading placeholder={<Skeleton.Paragraph rows={2} />} />
                  </div>
                </div>
              ))}
            </div>
          ) : totalRows === 0 ? (
            <div style={{ width: '100%', padding: '32px 0' }}>
              <Empty
                title="没有符合条件的集合"
                description={
                  tab === 'asn' && q
                    ? `没有找到编号包含 “${q}” 的 AS 集合，请检查编号是否正确，或尝试更短的输入。`
                    : '试试减少筛选条件、换一个关键词，或者直接重置筛选。'
                }
              >
                <Button theme="outline" type="tertiary" icon={<IconRefresh />} onClick={resetFilters}>
                  重置筛选
                </Button>
              </Empty>
            </div>
          ) : (
            <>
              {tab === 'asn' ? (
                <List
                  split={false}
                  style={{ width: '100%' }}
                  dataSource={pagedAsn}
                  renderItem={(row: AsnRow) => <AsnRowItem key={row.id} row={row} onOpen={openCollection} />}
                />
              ) : (
                <List
                  split={false}
                  style={{ width: '100%' }}
                  dataSource={pagedCollections}
                  renderItem={(collection: Collection) => (
                    <CollectionRow key={collection.id} collection={collection} onOpen={openCollection} />
                  )}
                />
              )}
              {totalRows > PAGE_SIZE && (
                <>
                  <Divider style={{ margin: 0 }} />
                  <div className="row-between" style={{ width: '100%' }}>
                    <Typography.Text type="tertiary" size="small">
                      共 {formatNumber(totalRows)} 条
                    </Typography.Text>
                    <Pagination
                      currentPage={safePage}
                      pageSize={PAGE_SIZE}
                      total={totalRows}
                      onPageChange={(next) => {
                        updateParams({ page: next > 1 ? String(next) : undefined }, false);
                        document.querySelector('.browse-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                    />
                  </div>
                </>
              )}
            </>
          )}
        </Space>
      </Card>
    </div>
  );
}

export default CollectionsPage;
