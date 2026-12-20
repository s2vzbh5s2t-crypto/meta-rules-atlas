import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  ContentSwitcher,
  DismissibleTag,
  InlineNotification,
  Pagination,
  Search,
  Select,
  SelectItem,
  SkeletonText,
  Switch,
  Tag,
  Tile,
} from '@carbon/react';
import { ArrowRight, Filter, Renew } from '@carbon/icons-react';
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
const VARIANTS = ['all', 'full', 'lite'] as const;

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
    <span className={`metric ${className ?? ''}`}>
      <strong className="metric-value">{value}</strong>
      <span className="cds--helper-text app-muted">{label}</span>
    </span>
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
    <li className="result-item">
      <button
        type="button"
        className="result-row"
        aria-label={`查看集合 ${collection.name} 的详情`}
        onClick={() => onOpen(collection.id)}
      >
        <KindIcon kind={collection.kind} size="md" />
        <span className="result-main">
          <span className="result-title-line">
            <span className="mono result-name">{collection.name}</span>
            {collection.variant === 'lite' && (
              <Tag type="magenta" size="sm">LITE</Tag>
            )}
            {title.toLowerCase() !== collection.name.toLowerCase() && (
              <span className="cds--helper-text app-secondary">{title}</span>
            )}
            <AttrChips attrs={collection.attrs} size="sm" />
          </span>
          <span className="cds--helper-text app-muted result-sub">{subText}</span>
        </span>
        <span className="result-metrics">
          <Metric value={formatNumber(collection.count)} label="条规则" />
          <Metric
            value={formatBytes(collection.sizes.mrs ?? collection.sizes.list)}
            label={collection.sizes.mrs ? 'MRS' : 'LIST'}
            className="row-metric-optional"
          />
          <ArrowRight size={16} className="app-icon-muted" aria-hidden="true" />
        </span>
      </button>
    </li>
  );
}

function AsnRowItem({ row, onOpen }: { row: AsnRow; onOpen: (id: string) => void }) {
  return (
    <li className="result-item">
      <button
        type="button"
        className="result-row"
        aria-label={`查看 ASN 集合 ${row.name} 的详情`}
        onClick={() => onOpen(row.id)}
      >
        <KindIcon kind="asn" size="md" />
        <span className="result-main">
          <span className="result-title-line">
            <span className="mono result-name">{row.name}</span>
            <span className="cds--helper-text app-secondary">自治系统网段集合</span>
          </span>
          <span className="cds--helper-text app-muted result-sub">CIDR 网段 · asn/{row.name}.list</span>
        </span>
        <span className="result-metrics">
          <Metric value={formatNumber(row.count)} label="条规则" />
          <Metric value={formatBytes(row.mrsSize)} label="MRS" className="row-metric-optional" />
          <ArrowRight size={16} className="app-icon-muted" aria-hidden="true" />
        </span>
      </button>
    </li>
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

  const variantIndex = Math.max(0, VARIANTS.indexOf(variant as (typeof VARIANTS)[number]));
  const searchPlaceholder =
    tab === 'asn'
      ? '输入 AS 编号搜索，例如 13335'
      : tab === 'geosite'
        ? '搜索名称、说明或属性，例如 google、@cn'
        : '搜索名称或说明，例如 cn、telegram';

  return (
    <div className="page collections-page">
      <section className="page-head-row">
        <div className="page-head-copy">
          <span className="cds--label-01 app-muted section-eyebrow">COLLECTIONS</span>
          <h1 className="cds--heading-04 page-title">集合浏览</h1>
          <p className="cds--body-01 app-secondary page-desc">
            浏览并筛选 meta-rules-dat 中的全部 {formatNumber(meta.counts.collections)} 个规则集合，点击任意一行查看详情、实时预览与接入配置。
          </p>
        </div>
        <Tile className="summary-strip" aria-label="集合数量概览">
          {(
            [
              { label: 'GeoSite 集合', value: meta.counts.geosite },
              { label: 'GeoIP 集合', value: meta.counts.geoip },
              { label: 'ASN 集合', value: meta.counts.asn },
            ] as const
          ).map((item) => (
            <div key={item.label} className="summary-strip-item">
              <strong className="cds--heading-04">{formatNumber(item.value)}</strong>
              <span className="cds--helper-text app-muted">{item.label}</span>
            </div>
          ))}
        </Tile>
      </section>

      <div className="type-switcher-wrap">
        <ContentSwitcher
          size="lg"
          selectedIndex={TABS.indexOf(tab)}
          onChange={({ index }) => switchTab(TABS[index ?? 0])}
          aria-label="集合类型"
        >
          {TABS.map((item) => (
            <Switch key={item} name={item}>
              <span className="type-switch-label">
                <KindIcon kind={item} size="xs" />
                <span>{KIND_META[item].label}</span>
                <span className="type-switch-cn">{KIND_META[item].cn}</span>
                <span className="mono type-switch-count">{formatNumber(tabCounts[item])}</span>
              </span>
            </Switch>
          ))}
        </ContentSwitcher>
      </div>

      <Tile className="browse-panel">
        <div className="browse-top">
          <p className="cds--body-01 app-secondary browse-desc">{TAB_DESC[tab]}</p>
          <div className="browse-search">
            <Search
              id="collections-search"
              size="lg"
              labelText="搜索集合"
              placeholder={searchPlaceholder}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              onClear={() => setSearchInput('')}
              closeButtonLabelText="清空搜索"
            />
          </div>
        </div>

        <div className="filter-bar">
          {tab !== 'asn' && (
            <div className="filter-field filter-field--variant">
              <span className="cds--label-01 filter-label">版本</span>
              <ContentSwitcher
                size="sm"
                lowContrast
                selectedIndex={variantIndex}
                onChange={({ index }) => {
                  const next = VARIANTS[index ?? 0];
                  updateParams({ variant: next === 'all' ? undefined : next });
                }}
                aria-label="版本筛选"
              >
                <Switch name="all" text="全部" />
                <Switch name="full" text="标准版" />
                <Switch name="lite" text="Lite" />
              </ContentSwitcher>
            </div>
          )}

          {tab !== 'asn' && groupOptions.length > 0 && (
            <Select
              id="collections-group-filter"
              labelText="分组"
              hideLabel
              size="sm"
              className="filter-select filter-select--group"
              value={group || ALL_VALUE}
              onChange={(event) =>
                updateParams({ group: event.target.value === ALL_VALUE ? undefined : event.target.value })
              }
            >
              {groupOptions.map((option) => (
                <SelectItem key={option.value} value={option.value} text={option.label} />
              ))}
            </Select>
          )}

          {tab === 'geosite' && (
            <Select
              id="collections-attr-filter"
              labelText="属性"
              hideLabel
              size="sm"
              className="filter-select filter-select--attr"
              value={attr || ALL_VALUE}
              onChange={(event) =>
                updateParams({ attr: event.target.value === ALL_VALUE ? undefined : event.target.value })
              }
            >
              <SelectItem value={ALL_VALUE} text="不限属性" />
              {(meta.attrs || []).map((item) => (
                <SelectItem
                  key={item.key}
                  value={item.key}
                  text={`@${attrMeta(item.key).short} · ${attrMeta(item.key).label}`}
                />
              ))}
            </Select>
          )}

          <Select
            id="collections-min-filter"
            labelText="条目数"
            hideLabel
            size="sm"
            className="filter-select filter-select--min"
            value={min || ALL_VALUE}
            onChange={(event) =>
              updateParams({ min: event.target.value === ALL_VALUE ? undefined : event.target.value })
            }
          >
            {MIN_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value} text={option.label} />
            ))}
          </Select>

          <Select
            id="collections-sort"
            labelText="排序"
            hideLabel
            size="sm"
            className="filter-select filter-select--sort"
            value={sort}
            onChange={(event) =>
              updateParams({ sort: event.target.value === 'count-desc' ? undefined : event.target.value })
            }
          >
            {SORT_OPTIONS[tab].map((option) => (
              <SelectItem key={option.value} value={option.value} text={option.label} />
            ))}
          </Select>

          {hasActiveFilters && (
            <Button kind="ghost" size="sm" renderIcon={Renew} onClick={resetFilters} className="filter-reset">
              重置筛选
            </Button>
          )}
        </div>

        {activeChips.length > 0 && (
          <div className="active-filters">
            <span className="inline-row active-filters-label">
              <Filter size={16} className="app-icon-muted" aria-hidden="true" />
              <span className="cds--helper-text app-muted">当前筛选</span>
            </span>
            {activeChips.map((chip) => (
              <DismissibleTag
                key={chip.key}
                type="blue"
                size="sm"
                text={chip.label}
                title={`移除筛选：${chip.label}`}
                dismissTooltipLabel={`移除筛选：${chip.label}`}
                onClose={chip.onRemove}
              />
            ))}
          </div>
        )}

        <hr className="app-divider" />

        <div className="browse-result-meta">
          {showSkeleton ? (
            <span className="cds--body-01 app-muted">正在加载 ASN 目录…</span>
          ) : (
            <>
              <span className="cds--body-01 app-secondary">
                共 <strong>{formatNumber(totalRows)}</strong> 个集合
              </span>
              <span className="app-muted" aria-hidden="true">·</span>
              <span className="cds--body-01 app-secondary">
                合计 <strong>{formatNumber(listResult.totalEntries)}</strong> 条规则
              </span>
              {totalRows > PAGE_SIZE && (
                <>
                  <span className="app-muted" aria-hidden="true">·</span>
                  <span className="cds--body-01 app-secondary">
                    第 {safePage} / {pageCount} 页
                  </span>
                </>
              )}
            </>
          )}
        </div>

        {asnFailed ? (
          <InlineNotification
            kind="error"
            title="ASN 目录加载失败"
            subtitle={asnError || '请检查网络后重试。'}
            lowContrast
            hideCloseButton
            className="browse-notification"
          />
        ) : showSkeleton ? (
          <div className="skeleton-list" aria-busy="true" aria-label="正在加载 ASN 目录">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className="skeleton-row">
                <KindIcon kind="asn" size="md" />
                <div className="flex-1">
                  <SkeletonText lineCount={2} />
                </div>
              </div>
            ))}
          </div>
        ) : totalRows === 0 ? (
          <div className="empty-state">
            <h3 className="cds--heading-02">没有符合条件的集合</h3>
            <p className="cds--body-01 app-muted">
              {tab === 'asn' && q
                ? `没有找到编号包含 “${q}” 的 AS 集合，请检查编号是否正确，或尝试更短的输入。`
                : '试试减少筛选条件、换一个关键词，或者直接重置筛选。'}
            </p>
            <Button kind="tertiary" renderIcon={Renew} onClick={resetFilters}>
              重置筛选
            </Button>
          </div>
        ) : (
          <>
            <ul className="result-list">
              {tab === 'asn'
                ? pagedAsn.map((row) => (
                    <AsnRowItem key={row.id} row={row} onOpen={openCollection} />
                  ))
                : pagedCollections.map((collection) => (
                    <CollectionRow key={collection.id} collection={collection} onOpen={openCollection} />
                  ))}
            </ul>
            {totalRows > PAGE_SIZE && (
              <>
                <hr className="app-divider" />
                <div className="browse-pagination">
                  <span className="cds--helper-text app-muted">共 {formatNumber(totalRows)} 条</span>
                  <Pagination
                    page={safePage}
                    pageSize={PAGE_SIZE}
                    pageSizes={[PAGE_SIZE]}
                    totalItems={totalRows}
                    size="sm"
                    backwardText="上一页"
                    forwardText="下一页"
                    itemsPerPageText="每页条目数"
                    itemRangeText={(minItem, maxItem, total) => `第 ${minItem}–${maxItem} 条，共 ${total} 条`}
                    pageRangeText={(current, total) => `第 ${current} / ${total} 页`}
                    onChange={({ page: next }) => {
                      updateParams({ page: next > 1 ? String(next) : undefined }, false);
                      document.querySelector('.browse-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  />
                </div>
              </>
            )}
          </>
        )}
      </Tile>
    </div>
  );
}

export default CollectionsPage;
