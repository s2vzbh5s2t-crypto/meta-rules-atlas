import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Banner, Button, Card, Col, Divider, Empty, List, Row, SideSheet, Skeleton, Space, Spin, Tag, Typography } from '@douyinfe/semi-ui';
import {
  IconArrowRight,
  IconBranch,
  IconCode,
  IconDownload,
  IconExternalOpen,
  IconFile,
  IconGithubLogo,
  IconLink,
  IconPriceTag,
  IconRefresh,
} from '@douyinfe/semi-icons';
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
    <section style={{ width: '100%', maxWidth: '100%', minWidth: 0 }}>
      <div className="row-between" style={{ alignItems: 'flex-start', marginBottom: 12 }}>
        <Space vertical align="start" spacing={2}>
          <Space align="center" spacing={8}>
            {icon}
            <Typography.Title heading={5} style={{ margin: 0 }}>
              {title}
            </Typography.Title>
          </Space>
          <Typography.Text type="tertiary" size="small">
            {description}
          </Typography.Text>
        </Space>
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

  const sheetTitle = collection ? (
    <Space align="center" spacing={8}>
      <KindIcon kind={collection.kind} size="xs" />
      <span className="mono" style={{ fontSize: 18, fontWeight: 600 }}>
        {collection.name}
      </span>
      {collection.variant === 'lite' && (
        <Tag color="orange" type="light" size="small">
          LITE
        </Tag>
      )}
    </Space>
  ) : (
    '集合详情'
  );

  return (
    <SideSheet
      visible={open}
      onCancel={closeCollection}
      placement="right"
      width="min(684px, 100vw)"
      footer={null}
      closeOnEsc
      maskClosable
      title={sheetTitle}
      aria-label={collection ? `集合 ${collection.name} 详情` : '集合详情'}
    >
      {!collection ? (
        <div style={{ padding: '40px 0' }}>
          {fallbackLoading ? (
            <Space vertical align="center" spacing={12} style={{ width: '100%' }}>
              <Spin size="large" />
              <Typography.Title heading={5} style={{ margin: 0 }}>
                正在读取 ASN 集合索引…
              </Typography.Title>
              <Typography.Text type="tertiary">ASN 目录约 8.4 万个集合，首次打开时按需加载。</Typography.Text>
            </Space>
          ) : (
            <Empty
              title={asnFailed ? 'ASN 索引加载失败' : '未找到该集合'}
              description={
                asnFailed
                  ? '请检查网络后重试，或直接前往上游仓库查看。'
                  : `快照中不存在标识为 ${selectedId ?? ''} 的集合。`
              }
            >
              {asnFailed && (
                <Button theme="solid" type="primary" icon={<IconRefresh />} onClick={retryAsn}>
                  重新加载
                </Button>
              )}
            </Empty>
          )}
        </div>
      ) : (
        <Space vertical align="start" spacing={20} style={{ width: '100%', paddingBottom: 16 }}>
          <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
            <Space align="center" spacing={8} wrap>
              <Tag color={KIND_COLOR[collection.kind]} type="light" size="small">
                {KIND_META[collection.kind].label} · {KIND_META[collection.kind].cn}
              </Tag>
              <Tag color={collection.variant === 'lite' ? 'orange' : 'blue'} type="light" size="small">
                {collection.variant === 'lite' ? 'LITE 精简版' : '标准版'}
              </Tag>
            </Space>

            <div className="row-between" style={{ width: '100%', alignItems: 'flex-start' }}>
              <Space vertical align="start" spacing={2}>
                <Typography.Title heading={3} style={{ margin: 0 }}>
                  {collectionTitle(collection)}
                </Typography.Title>
                <Typography.Text type="tertiary" size="small">
                  {collection.kind === 'asn' ? '自治系统网段集合' : collection.kind === 'geosite' ? '域名规则集合' : 'IP 网段集合'}
                </Typography.Text>
              </Space>
              <CopyButton text={collection.name} label="复制名称" message="集合名称已复制" />
            </div>

            <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
              {collection.kind === 'asn'
                ? `收录 AS${(collection as AsnCollection).num} 的全部 CIDR 网段，可作为 mihomo rule-provider 直接引用。`
                : collectionDescription(collection as Collection)}
            </Typography.Paragraph>

            {collection.attrs.length > 0 && (
              <Space align="center" spacing={8} wrap>
                <AttrChips attrs={collection.attrs} />
                <Typography.Text type="tertiary" size="small">
                  {attrMeta(collection.attrs[0]).description}
                </Typography.Text>
              </Space>
            )}

            <Space align="center" spacing={8} wrap>
              <IconBranch style={{ color: 'var(--semi-color-text-3)' }} />
              <Typography.Text code>meta/{collectionPath(collection.kind, collection.variant, collection.name)}.list</Typography.Text>
              {meta && (
                <Typography.Text type="tertiary" size="small">
                  快照 {formatDate(meta.generatedAt)}
                </Typography.Text>
              )}
            </Space>
          </Space>

          <Row gutter={[12, 12]} style={{ width: '100%' }}>
            {stats.map((item) => (
              <Col key={item.label} xs={12} sm={6}>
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

          <Space align="center" spacing={8} wrap>
            <Typography.Text
              link={{ href: githubBlobUrl(collection as ArtifactRef), target: '_blank', rel: 'noreferrer noopener' }}
              icon={<IconGithubLogo />}
            >
              在 GitHub 查看 <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
            </Typography.Text>
            <CopyButton text={rawUrl(collection as ArtifactRef, 'mrs')} label="复制 MRS 直链" message="MRS 链接已复制" />
          </Space>

          <Divider style={{ margin: 0 }} />

          <DrawerSection
            icon={<IconFile />}
            title="内容预览"
            description={
              <>
                来自上游 <Typography.Text code>.list</Typography.Text> 源文件的实时片段，展示前 {PREVIEW_LINES} 条。
              </>
            }
            action={
              preview.status === 'ready' && preview.text ? (
                <CopyButton text={preview.text} label="复制全部" message="完整列表已复制" />
              ) : undefined
            }
          >
            {preview.status === 'loading' && (
              <Skeleton active loading placeholder={<Skeleton.Paragraph rows={9} />} />
            )}

            {preview.status === 'error' && (
              <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
                <Banner
                  type="danger"
                  fullMode={false}
                  bordered
                  closeIcon={null}
                  title="预览加载失败"
                  description={`${preview.error}。你仍然可以通过下方链接直接打开源文件。`}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                />
                <Button size="small" icon={<IconRefresh />} onClick={() => setReloadTick((n) => n + 1)}>
                  重试
                </Button>
              </Space>
            )}

            {preview.status === 'ready' && (
              <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
                <div className="row-between" style={{ width: '100%' }}>
                  <Typography.Text code>{collection.name}.list</Typography.Text>
                  <Tag color="green" type="light" size="small">
                    via {preview.source}
                  </Tag>
                </div>
                <div className="code-preview" role="region" aria-label="规则内容预览" tabIndex={0}>
                  {previewLines.slice(0, PREVIEW_LINES).map((line, index) => (
                    <div className="code-preview-line" key={`${index}-${line}`}>
                      <span className="code-preview-ln">{index + 1}</span>
                      <span>{line}</span>
                    </div>
                  ))}
                </div>
                <div className="row-between" style={{ width: '100%' }}>
                  <Typography.Text type="tertiary" size="small">
                    显示 {Math.min(PREVIEW_LINES, previewLines.length)} / {formatNumber(collection.count)} 条
                  </Typography.Text>
                  <Typography.Text
                    link={{ href: rawUrl(collection, 'list'), target: '_blank', rel: 'noreferrer noopener' }}
                    size="small"
                  >
                    查看完整列表 <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
                  </Typography.Text>
                </div>
              </Space>
            )}
          </DrawerSection>

          <Divider style={{ margin: 0 }} />

          <DrawerSection
            icon={<IconCode />}
            title="接入 mihomo"
            description="使用 MRS 格式的 rule-provider，可按需替换为上方下载的本地文件。"
            action={
              snippets ? (
                <CopyButton text={snippets.yaml} label="复制配置" message="rule-provider 配置已复制" />
              ) : undefined
            }
          >
            {snippets && (
              <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
                <pre className="code-block" style={{ width: '100%' }}>
                  <code>{snippets.yaml}</code>
                </pre>
                <div className="row-between" style={{ width: '100%' }}>
                  <Space align="center" spacing={8} wrap>
                    <IconPriceTag style={{ color: 'var(--semi-color-text-3)' }} />
                    <Typography.Text type="tertiary" size="small">
                      单行规则
                    </Typography.Text>
                    <Typography.Text code>{snippets.rule}</Typography.Text>
                  </Space>
                  <CopyButton text={snippets.rule} label="复制单行规则" iconOnly message="规则已复制" />
                </div>
              </Space>
            )}
          </DrawerSection>

          <Divider style={{ margin: 0 }} />

          <DrawerSection
            icon={<IconDownload />}
            title="下载与引用"
            description={
              <>
                所有文件来自 <Typography.Text code>MetaCubeX/meta-rules-dat</Typography.Text> 的{' '}
                <Typography.Text code>meta</Typography.Text> 分支。
              </>
            }
          >
            <List
              split={false}
              dataSource={downloads}
              renderItem={(item) => (
                <List.Item style={{ padding: '8px 0' }}>
                  <div className="inline-row" style={{ width: '100%' }}>
                    <span style={{ color: 'var(--semi-color-text-2)', display: 'inline-flex' }}>
                      {item.title.endsWith('.mrs') || item.title.includes('镜像') ? <IconLink /> : <IconFile />}
                    </span>
                    <div className="flex-1">
                      <Typography.Text
                        link={{ href: item.url, target: '_blank', rel: 'noreferrer noopener' }}
                        strong
                      >
                        {item.title}
                      </Typography.Text>
                      <div>
                        <Typography.Text type="tertiary" size="small">
                          {item.desc}
                        </Typography.Text>
                      </div>
                    </div>
                    <Space align="center" spacing={8}>
                      <Tag color="grey" type="light" size="small">
                        {item.size ? formatBytes(item.size) : 'CDN'}
                      </Tag>
                      <IconExternalOpen size="small" style={{ color: 'var(--semi-color-text-3)' }} />
                    </Space>
                  </div>
                </List.Item>
              )}
            />
          </DrawerSection>

          {related.length > 0 && (
            <>
              <Divider style={{ margin: 0 }} />
              <DrawerSection
                icon={<IconPriceTag />}
                title="相关集合"
                description="同一集合的其它版本或基础版本，可直接切换查看。"
              >
                <List
                  split={false}
                  dataSource={related}
                  renderItem={(item) => (
                    <List.Item
                      className="row-clickable"
                      style={{ padding: '10px 8px', borderRadius: 'var(--semi-border-radius-small)' }}
                      onClick={() => openCollection(item.id)}
                      main={
                        <Space align="center" spacing={8} wrap>
                          <Tag color="grey" type="light" size="small">
                            {item.hint}
                          </Tag>
                          <Typography.Text strong className="mono">
                            {item.label}
                          </Typography.Text>
                        </Space>
                      }
                      extra={
                        <Button
                          theme="borderless"
                          type="tertiary"
                          size="small"
                          icon={<IconArrowRight />}
                          aria-label={`切换到 ${item.label}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            openCollection(item.id);
                          }}
                        />
                      }
                    />
                  )}
                />
              </DrawerSection>
            </>
          )}

          <Banner
            type="info"
            fullMode={false}
            bordered
            closeIcon={null}
            style={{ width: '100%', boxSizing: 'border-box' }}
            description={
              <>
                集合标识 <Typography.Text code>{collection.id}</Typography.Text> 可在「包含验证」中用于核对命中结果；内容与上游{' '}
                <Typography.Text code>meta</Typography.Text> 分支快照保持一致。
              </>
            }
          />
        </Space>
      )}
    </SideSheet>
  );
}
