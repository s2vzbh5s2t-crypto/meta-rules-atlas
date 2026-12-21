import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  InlineNotification,
  Link,
  Loading,
  SkeletonText,
  Tag,
  Tile,
} from '@carbon/react';
import { SidePanel } from '@carbon/react/lib/components/SidePanel/SidePanel';
import {
  ArrowRight,
  Branch,
  Code,
  Document,
  Download,
  Launch,
  Link as LinkIcon,
  Renew,
  Tag as TagIcon,
} from '@carbon/icons-react';
import { useApp } from '../context/AppContext';
import { formatBytes, formatDate, formatNumber } from '../lib/format';
import {
  KIND_META,
  attrMeta,
  cdnUrl,
  collectionDescription,
  collectionPath,
  collectionTitle,
  githubBlobUrl,
  rawUrl,
  type ArtifactRef,
} from '../lib/labels';
import {
  asnRowFromCatalog,
  asnRowToCollection,
  parseAsnCollectionId,
  type AnyCollection,
  type AsnCollection,
  type Collection,
} from '../lib/types';
import { AttrChips } from './AttrChips';
import { CopyButton } from './CopyButton';
import { KindIcon, KIND_COLOR } from './KindIcon';

interface PreviewState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  text?: string;
  source?: string;
  error?: string;
}

const previewCache = new Map<string, { text: string; source: string }>();
const PREVIEW_LINES = 70;

function providerKey(c: AnyCollection): string {
  const base = c.name.replace(/[^A-Za-z0-9_-]/g, '_');
  return c.variant === 'lite' ? `${base}_lite` : base;
}

function buildSnippets(c: AnyCollection): { yaml: string; rule: string } {
  const key = providerKey(c);
  const behavior = c.kind === 'geosite' ? 'domain' : 'ipcidr';
  const yaml = [
    'rule-providers:',
    `  ${key}:`,
    '    type: http',
    `    behavior: ${behavior}`,
    '    format: mrs',
    '    interval: 86400',
    `    url: "${rawUrl(c, 'mrs')}"`,
    `    path: ./ruleset/${key}.mrs`,
    '',
    'rules:',
    `  - RULE-SET,${key},PROXY`,
  ].join('\n');
  let rule = `RULE-SET,${key},PROXY`;
  if (c.kind === 'geosite') rule = `GEOSITE,${c.name},PROXY`;
  else if (c.kind === 'geoip') rule = `GEOIP,${c.name},PROXY`;
  return { yaml, rule };
}

async function fetchPreviewText(c: AnyCollection, signal: AbortSignal): Promise<{ text: string; source: string }> {
  const urls: Array<{ url: string; label: string }> = [
    { url: rawUrl(c, 'list'), label: 'GitHub Raw' },
    { url: cdnUrl(c, 'list'), label: 'jsDelivr' },
    { url: `https://testingcf.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/${collectionPath(c.kind, c.variant, c.name)}.list`, label: 'jsDelivr CF' },
  ];
  let lastError = '预览加载失败';
  for (const item of urls) {
    try {
      const res = await fetch(item.url, { signal });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const text = await res.text();
      return { text, source: item.label };
    } catch (err) {
      if (signal.aborted) throw err;
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(`无法加载源列表（${lastError}）`);
}

function DrawerSection({
  icon,
  title,
  description,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="drawer-section">
      <div className="row-between drawer-section-head">
        <div className="drawer-section-heading">
          <div className="inline-row drawer-section-title-row">
            <span className="drawer-section-icon" aria-hidden="true">{icon}</span>
            <h3 className="cds--type-heading-02 drawer-section-title">{title}</h3>
          </div>
          <p className="cds--type-helper-text-01 app-muted drawer-section-desc">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function CollectionDetailDrawer() {
  const {
    selectedId,
    closeCollection,
    openCollection,
    collectionMap,
    asnCatalog,
    loadAsn,
    meta,
  } = useApp();
  const open = Boolean(selectedId);

  const [asnLoading, setAsnLoading] = useState(false);
  const [asnFailed, setAsnFailed] = useState(false);
  const [preview, setPreview] = useState<PreviewState>({ status: 'idle' });
  const [reloadTick, setReloadTick] = useState(0);

  const asnNum = selectedId ? parseAsnCollectionId(selectedId) : null;
  const needsAsn = selectedId?.startsWith('asn/') ?? false;

  useEffect(() => {
    if (!open || !needsAsn || asnCatalog) return;
    let cancelled = false;
    setAsnLoading(true);
    setAsnFailed(false);
    loadAsn()
      .catch(() => {
        if (!cancelled) setAsnFailed(true);
      })
      .finally(() => {
        if (!cancelled) setAsnLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, needsAsn, asnCatalog, loadAsn]);

  const collection: AnyCollection | null = useMemo(() => {
    if (!selectedId) return null;
    if (needsAsn) {
      if (!asnCatalog || asnNum === null) return null;
      const row = asnRowFromCatalog(asnCatalog, asnNum);
      return row ? asnRowToCollection(row) : null;
    }
    return collectionMap.get(selectedId) ?? null;
  }, [selectedId, needsAsn, asnCatalog, asnNum, collectionMap]);

  // Load a short preview of the upstream .list file whenever the drawer target changes.
  useEffect(() => {
    if (!open || !collection) return;
    const cached = previewCache.get(collection.id);
    if (cached) {
      setPreview({ status: 'ready', ...cached });
      return;
    }
    const controller = new AbortController();
    setPreview({ status: 'loading' });
    fetchPreviewText(collection, controller.signal)
      .then((result) => {
        previewCache.set(collection.id, result);
        if (!controller.signal.aborted) setPreview({ status: 'ready', ...result });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setPreview({ status: 'error', error: err instanceof Error ? err.message : '预览加载失败' });
      });
    return () => controller.abort();
  }, [open, collection, reloadTick]);

  useEffect(() => {
    if (!open) {
      setPreview({ status: 'idle' });
      setAsnFailed(false);
    }
  }, [open]);

  const previewLines = useMemo(() => {
    if (preview.status !== 'ready' || !preview.text) return [];
    return preview.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  }, [preview]);

  const snippets = useMemo(() => (collection ? buildSnippets(collection) : null), [collection]);

  const related = useMemo(() => {
    if (!collection || collection.kind === 'asn') return [];
    const c = collection as Collection;
    const items: Array<{ id: string; label: string; hint: string }> = [];
    const prefix = c.kind === 'geosite' ? (c.variant === 'lite' ? 'geosite-lite' : 'geosite') : c.variant === 'lite' ? 'geoip-lite' : 'geoip';
    if (c.attrs.length) {
      const baseId = `${prefix}/${c.base}`;
      if (baseId !== c.id && collectionMap.has(baseId)) {
        items.push({ id: baseId, label: c.base, hint: '基础集合' });
      }
    }
    const otherVariant = c.variant === 'full' ? 'lite' : 'full';
    const otherPrefix = c.kind === 'geosite' ? (otherVariant === 'lite' ? 'geosite-lite' : 'geosite') : otherVariant === 'lite' ? 'geoip-lite' : 'geoip';
    const otherId = `${otherPrefix}/${c.name}`;
    if (otherId !== c.id && collectionMap.has(otherId)) {
      items.push({
        id: otherId,
        label: c.name,
        hint: otherVariant === 'lite' ? 'Lite 精简版' : '标准版',
      });
    }
    return items;
  }, [collection, collectionMap]);

  const stats = useMemo(() => {
    if (!collection) return [];
    if (collection.kind === 'geosite') {
      return [
        { label: '条目总数', value: formatNumber(collection.count), sub: '精确 + 子域通配' },
        { label: '精确域名', value: formatNumber(collection.exactCount ?? 0), sub: '普通域名行' },
        { label: '子域通配', value: formatNumber(collection.suffixCount ?? 0), sub: '+. 前缀规则' },
        { label: 'MRS 体积', value: formatBytes(collection.sizes.mrs), sub: `LIST ${formatBytes(collection.sizes.list)}` },
      ];
    }
    if (collection.kind === 'geoip') {
      return [
        { label: '条目总数', value: formatNumber(collection.count), sub: 'CIDR 网段' },
        { label: 'IPv4 网段', value: formatNumber(collection.v4Count ?? 0), sub: 'A 类地址段' },
        { label: 'IPv6 网段', value: formatNumber(collection.v6Count ?? 0), sub: 'AAAA 地址段' },
        { label: 'MRS 体积', value: formatBytes(collection.sizes.mrs), sub: `LIST ${formatBytes(collection.sizes.list)}` },
      ];
    }
    return [
      { label: 'CIDR 条目', value: formatNumber(collection.count), sub: 'IPv4 + IPv6' },
      { label: 'LIST 体积', value: formatBytes(collection.sizes.list), sub: '纯文本' },
      { label: 'MRS 体积', value: formatBytes(collection.sizes.mrs), sub: 'mihomo 二进制' },
      { label: 'AS 编号', value: `#${(collection as AsnCollection).num}`, sub: '自治系统' },
    ];
  }, [collection]);

  const downloads = useMemo(() => {
    if (!collection) return [];
    const items: Array<{ ext: 'list' | 'mrs' | 'yaml'; title: string; desc: string; size?: number; url: string }> = [
      { ext: 'list', title: `${collection.name}.list`, desc: '纯文本源列表', size: collection.sizes.list, url: rawUrl(collection, 'list') },
      { ext: 'mrs', title: `${collection.name}.mrs`, desc: 'mihomo MRS 二进制', size: collection.sizes.mrs, url: rawUrl(collection, 'mrs') },
    ];
    if (collection.kind !== 'asn') {
      items.push({
        ext: 'yaml',
        title: `${collection.name}.yaml`,
        desc: 'YAML payload 格式',
        size: collection.sizes.yaml,
        url: rawUrl(collection, 'yaml'),
      });
    }
    items.push({
      ext: 'mrs',
      title: 'jsDelivr 镜像',
      desc: 'MRS · 加速下载',
      url: cdnUrl(collection, 'mrs'),
    });
    return items;
  }, [collection]);

  const loadingAsnTarget = needsAsn && !asnCatalog && !asnFailed;
  const fallbackLoading = loadingAsnTarget || asnLoading;

  const retryAsn = () => {
    setReloadTick((n) => n + 1);
    setAsnFailed(false);
    setAsnLoading(true);
    void loadAsn()
      .catch(() => setAsnFailed(true))
      .finally(() => setAsnLoading(false));
  };

  const panelLabel = collection
    ? `${KIND_META[collection.kind].label} · ${KIND_META[collection.kind].cn}${collection.variant === 'lite' ? ' · LITE' : ''}`
    : '集合详情';

  return (
    <SidePanel
      open={open}
      onRequestClose={closeCollection}
      placement="right"
      size="lg"
      includeOverlay
      animateTitle={false}
      title={collection ? collection.name : '集合详情'}
      labelText={collection ? panelLabel : undefined}
      closeIconDescription="关闭"
      className="app-detail-panel"
      aria-label={collection ? `集合 ${collection.name} 详情` : '集合详情'}
    >
      {!collection ? (
        <div className="drawer-empty">
          {fallbackLoading ? (
            <div className="drawer-empty-state">
              <Loading active description="正在读取 ASN 集合索引…" withOverlay={false} />
              <h3 className="cds--type-heading-02">正在读取 ASN 集合索引…</h3>
              <p className="cds--type-body-01 app-muted">ASN 目录约 8.4 万个集合，首次打开时按需加载。</p>
            </div>
          ) : (
            <div className="drawer-empty-state">
              <h3 className="cds--type-heading-03">{asnFailed ? 'ASN 索引加载失败' : '未找到该集合'}</h3>
              <p className="cds--type-body-01 app-muted">
                {asnFailed
                  ? '请检查网络后重试，或直接前往上游仓库查看。'
                  : `快照中不存在标识为 ${selectedId ?? ''} 的集合。`}
              </p>
              {asnFailed && (
                <Button kind="primary" renderIcon={Renew} onClick={retryAsn}>
                  重新加载
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="drawer-body">
          <section className="drawer-hero">
            <div className="inline-row drawer-hero-tags">
              <Tag type={KIND_COLOR[collection.kind]} size="sm">
                {KIND_META[collection.kind].label} · {KIND_META[collection.kind].cn}
              </Tag>
              <Tag type={collection.variant === 'lite' ? 'magenta' : 'blue'} size="sm">
                {collection.variant === 'lite' ? 'LITE 精简版' : '标准版'}
              </Tag>
            </div>

            <div className="row-between drawer-hero-title-row">
              <div className="drawer-hero-heading">
                <div className="inline-row">
                  <KindIcon kind={collection.kind} size="md" />
                  <h3 className="cds--type-heading-03 drawer-hero-title">{collectionTitle(collection)}</h3>
                </div>
                <p className="cds--type-helper-text-01 app-muted">
                  {collection.kind === 'asn' ? '自治系统网段集合' : collection.kind === 'geosite' ? '域名规则集合' : 'IP 网段集合'}
                </p>
              </div>
              <CopyButton text={collection.name} label="复制名称" message="集合名称已复制" />
            </div>

            <p className="cds--type-body-01 app-secondary drawer-hero-desc">
              {collection.kind === 'asn'
                ? `收录 AS${(collection as AsnCollection).num} 的全部 CIDR 网段，可作为 mihomo rule-provider 直接引用。`
                : collectionDescription(collection as Collection)}
            </p>

            {collection.attrs.length > 0 && (
              <div className="drawer-attrs">
                <AttrChips attrs={collection.attrs} />
                <span className="cds--type-helper-text-01 app-muted">{attrMeta(collection.attrs[0]).description}</span>
              </div>
            )}

            <div className="drawer-path-row">
              <Branch size={16} className="app-icon-muted" aria-hidden="true" />
              <code className="inline-code drawer-path-code">
                meta/{collectionPath(collection.kind, collection.variant, collection.name)}.list
              </code>
              {meta && (
                <span className="cds--type-helper-text-01 app-muted">快照 {formatDate(meta.generatedAt)}</span>
              )}
            </div>
          </section>

          <div className="drawer-stats">
            {stats.map((item) => (
              <Tile key={item.label} className="drawer-stat-tile">
                <span className="cds--type-label-01 app-muted">{item.label}</span>
                <strong className="drawer-stat-value">{item.value}</strong>
                <span className="cds--type-helper-text-01 app-muted">{item.sub}</span>
              </Tile>
            ))}
          </div>

          <div className="inline-row drawer-link-row">
            <Link
              href={githubBlobUrl(collection as ArtifactRef)}
              target="_blank"
              rel="noreferrer noopener"
              renderIcon={Launch}
              size="sm"
            >
              在 GitHub 查看
            </Link>
            <CopyButton text={rawUrl(collection as ArtifactRef, 'mrs')} label="复制 MRS 直链" message="MRS 链接已复制" />
          </div>

          <hr className="app-divider" />

          <DrawerSection
            icon={<Document size={16} />}
            title="内容预览"
            description={
              <>
                来自上游 <code className="inline-code">.list</code> 源文件的实时片段，展示前 {PREVIEW_LINES} 条。
              </>
            }
            action={
              preview.status === 'ready' && preview.text ? (
                <CopyButton text={preview.text} label="复制全部" message="完整列表已复制" />
              ) : undefined
            }
          >
            {preview.status === 'loading' && (
              <SkeletonText paragraph lineCount={9} />
            )}

            {preview.status === 'error' && (
              <div className="drawer-preview-error">
                <InlineNotification
                  kind="error"
                  title="预览加载失败"
                  subtitle={`${preview.error}。你仍然可以通过下方链接直接打开源文件。`}
                  lowContrast
                  hideCloseButton
                />
                <Button size="sm" kind="tertiary" renderIcon={Renew} onClick={() => setReloadTick((n) => n + 1)}>
                  重试
                </Button>
              </div>
            )}

            {preview.status === 'ready' && (
              <div className="drawer-preview-ready">
                <div className="row-between">
                  <code className="inline-code">{collection.name}.list</code>
                  <Tag type="green" size="sm">via {preview.source}</Tag>
                </div>
                <div className="code-preview" role="region" aria-label="规则内容预览" tabIndex={0}>
                  {previewLines.slice(0, PREVIEW_LINES).map((line, index) => (
                    <div className="code-preview-line" key={`${index}-${line}`}>
                      <span className="code-preview-ln">{index + 1}</span>
                      <span>{line}</span>
                    </div>
                  ))}
                </div>
                <div className="row-between">
                  <span className="cds--type-helper-text-01 app-muted">
                    显示 {Math.min(PREVIEW_LINES, previewLines.length)} / {formatNumber(collection.count)} 条
                  </span>
                  <Link
                    href={rawUrl(collection, 'list')}
                    target="_blank"
                    rel="noreferrer noopener"
                    renderIcon={Launch}
                    size="sm"
                  >
                    查看完整列表
                  </Link>
                </div>
              </div>
            )}
          </DrawerSection>

          <hr className="app-divider" />

          <DrawerSection
            icon={<Code size={16} />}
            title="接入 mihomo"
            description="使用 MRS 格式的 rule-provider，可按需替换为上方下载的本地文件。"
            action={
              snippets ? (
                <CopyButton text={snippets.yaml} label="复制配置" message="rule-provider 配置已复制" />
              ) : undefined
            }
          >
            {snippets && (
              <div className="drawer-snippet">
                <pre className="code-block">
                  <code>{snippets.yaml}</code>
                </pre>
                <div className="row-between drawer-rule-row">
                  <div className="inline-row drawer-rule-line">
                    <TagIcon size={16} className="app-icon-muted" aria-hidden="true" />
                    <span className="cds--type-helper-text-01 app-muted">单行规则</span>
                    <code className="inline-code">{snippets.rule}</code>
                  </div>
                  <CopyButton text={snippets.rule} label="复制单行规则" iconOnly message="规则已复制" />
                </div>
              </div>
            )}
          </DrawerSection>

          <hr className="app-divider" />

          <DrawerSection
            icon={<Download size={16} />}
            title="下载与引用"
            description={
              <>
                所有文件来自 <code className="inline-code">MetaCubeX/meta-rules-dat</code> 的{' '}
                <code className="inline-code">meta</code> 分支。
              </>
            }
          >
            <ul className="drawer-download-list">
              {downloads.map((item) => (
                <li key={`${item.title}-${item.url}`} className="drawer-download-item">
                  <span className="drawer-download-icon" aria-hidden="true">
                    {item.title.endsWith('.mrs') || item.title.includes('镜像') ? <LinkIcon size={16} /> : <Document size={16} />}
                  </span>
                  <div className="flex-1 drawer-download-main">
                    <Link href={item.url} target="_blank" rel="noreferrer noopener" size="sm" className="app-link-strong">
                      {item.title}
                    </Link>
                    <span className="cds--type-helper-text-01 app-muted drawer-download-desc">{item.desc}</span>
                  </div>
                  <div className="inline-row drawer-download-meta">
                    <Tag type="cool-gray" size="sm">{item.size ? formatBytes(item.size) : 'CDN'}</Tag>
                    <Launch size={16} className="app-icon-muted" aria-hidden="true" />
                  </div>
                </li>
              ))}
            </ul>
          </DrawerSection>

          {related.length > 0 && (
            <>
              <hr className="app-divider" />
              <DrawerSection
                icon={<TagIcon size={16} />}
                title="相关集合"
                description="同一集合的其它版本或基础版本，可直接切换查看。"
              >
                <ul className="drawer-related-list">
                  {related.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="related-row row-clickable"
                        onClick={() => openCollection(item.id)}
                      >
                        <span className="inline-row related-row-main">
                          <Tag type="cool-gray" size="sm">{item.hint}</Tag>
                          <span className="mono related-row-name">{item.label}</span>
                        </span>
                        <ArrowRight size={16} className="app-icon-muted" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </DrawerSection>
            </>
          )}

          <InlineNotification
            kind="info"
            lowContrast
            hideCloseButton
            className="drawer-info-note"
          >
            <span className="cds--type-helper-text-01">
              集合标识 <code className="inline-code">{collection.id}</code> 可在「包含验证」中用于核对命中结果；内容与上游{' '}
              <code className="inline-code">meta</code> 分支快照保持一致。
            </span>
          </InlineNotification>
        </div>
      )}
    </SidePanel>
  );
}
