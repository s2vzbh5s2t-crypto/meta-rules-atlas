import type { ReactNode } from 'react';
import { useMemo } from 'react';
import {
  Anchor,
  Avatar,
  Banner,
  Card,
  Col,
  Collapse,
  Divider,
  List,
  Row,
  Space,
  Table,
  Tag,
  Typography,
} from '@douyinfe/semi-ui';
import {
  IconArchive,
  IconBolt,
  IconBook,
  IconBranch,
  IconClock,
  IconCode,
  IconExternalOpen,
  IconGithubLogo,
  IconHelpCircle,
  IconSafe,
  IconTickCircle,
} from '@douyinfe/semi-icons';
import { AppLink } from '../components/AppLink';
import { useCatalog } from '../context/AppContext';
import { formatBytes, formatDate, formatDateTime, formatNumber } from '../lib/format';

const SECTIONS = [
  { id: 'overview', label: '这是什么' },
  { id: 'snapshot', label: '数据快照' },
  { id: 'semantics', label: '匹配语义' },
  { id: 'formats', label: '文件与格式' },
  { id: 'mihomo', label: '接入 mihomo' },
  { id: 'deploy', label: '自行部署' },
  { id: 'faq', label: '常见问题' },
];

const FAQ = [
  {
    q: '验证结果为什么和实际代理分流不一致？',
    a: '包含验证只回答「某个域名、IP 或 ASN 是否被某个集合收录」，不会模拟 mihomo 的完整规则列表、规则优先级或 geoip / geosite 的合并行为。实际分流结果还取决于你的配置顺序、规则集版本与 DNS 解析结果。',
  },
  {
    q: '普通域名行为什么不会匹配子域名？',
    a: '按照 mihomo 的域名匹配语义，普通域名行（例如 example.com）只做精确匹配；只有 +.example.com 才会同时匹配 example.com 与其所有子域名。本工具严格遵循这一语义。',
  },
  {
    q: '查询一个 CIDR 网段时，怎样才算命中？',
    a: '当集合中存在一条 CIDR 规则完整覆盖你输入的地址或网段时，才判定为命中。例如查询 1.1.1.0/24，集合必须包含 1.1.1.0/24 或更短前缀（如 1.0.0.0/8）的规则；若只有 1.1.1.0/25 这类更具体的子网段，则不算覆盖整个查询网段。',
  },
  {
    q: '为什么 ASN 目录要单独加载？',
    a: 'ASN 目录包含 8.4 万余个集合，目录文件约 1.2 MB，网段索引也有十余 MB。为了不拖慢首页与 GeoSite / GeoIP 的浏览，只有切换到 ASN 页签、打开 ASN 详情或在包含验证中查询 IP / ASN 时才按需加载。',
  },
  {
    q: '数据多久更新一次？',
    a: '本工具的数据是构建时生成的静态快照，页头与页脚会显示快照日期和上游 commit。上游 MetaCubeX/meta-rules-dat 每天都会更新 meta 分支；如需最新数据，可按下方说明重新执行 npm run data:build 并重新部署。',
  },
  {
    q: '我的查询会被上传吗？',
    a: '不会。目录数据加载完成后，域名与 IP 的匹配全部在浏览器内的 Web Worker 中完成，查询内容不会发送到任何服务器。只有集合详情抽屉里的内容预览会请求 GitHub Raw / jsDelivr 获取上游 .list 文件。',
  },
];

const DEPLOY_STEPS = [
  {
    title: '安装依赖并本地运行',
    code: `npm install\nnpm run dev        # http://127.0.0.1:5173`,
  },
  {
    title: '刷新数据快照（可选）',
    code: `npm run data:build\n# 从上游 meta 分支重新生成 public/data/*.json`,
  },
  {
    title: '构建并部署到 Cloudflare',
    code: `npm run build\n# Pages：构建命令 npm run build，输出目录 dist\nnpm run deploy:pages    # wrangler pages deploy dist\nnpm run deploy:workers  # wrangler deploy（Workers 静态资源）`,
  },
];

const FORMAT_PATHS: Array<{
  label: string;
  color: 'blue' | 'teal' | 'violet';
  path: string;
}> = [
  { label: 'GeoSite 标准版', color: 'blue', path: 'geo/geosite/<name>.{list,mrs,yaml}' },
  { label: 'GeoSite Lite', color: 'blue', path: 'geo-lite/geosite/<name>.{list,mrs,yaml}' },
  { label: 'GeoIP 标准版', color: 'teal', path: 'geo/geoip/<name>.{list,mrs,yaml}' },
  { label: 'GeoIP Lite', color: 'teal', path: 'geo-lite/geoip/<name>.{list,mrs,yaml}' },
  { label: 'ASN 集合', color: 'violet', path: 'asn/AS<num>.{list,mrs}' },
];

function SectionCard({
  id,
  icon,
  color,
  title,
  subtitle,
  children,
}: {
  id: string;
  icon: ReactNode;
  color: 'blue' | 'teal' | 'violet' | 'cyan' | 'orange' | 'green' | 'grey';
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <section id={id} style={{ width: '100%', maxWidth: '100%', minWidth: 0, scrollMarginTop: 76 }}>
      <Card bordered>
        <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
          <Space align="center" spacing={12}>
            <Avatar shape="square" color={color} size="default" aria-hidden="true">
              {icon}
            </Avatar>
            <Space vertical align="start" spacing={0}>
              <Typography.Title heading={3} style={{ margin: 0 }}>
                {title}
              </Typography.Title>
              <Typography.Text type="tertiary" size="small">
                {subtitle}
              </Typography.Text>
            </Space>
          </Space>
          <Divider style={{ margin: 0 }} />
          <div style={{ width: '100%' }}>{children}</div>
        </Space>
      </Card>
    </section>
  );
}

function InlineCode({ children }: { children: ReactNode }) {
  return <Typography.Text code>{children}</Typography.Text>;
}

function ExternalTextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Typography.Text link={{ href, target: '_blank', rel: 'noreferrer noopener' }}>
      {children}
    </Typography.Text>
  );
}

export function AboutPage() {
  const { meta } = useCatalog();

  const updatedAt = useMemo(() => formatDateTime(meta.updatedAt), [meta.updatedAt]);
  const generatedAt = useMemo(() => formatDateTime(meta.generatedAt), [meta.generatedAt]);

  const snapshotRows = [
    {
      key: 'geosite',
      type: 'GeoSite',
      sub: `标准版 ${formatNumber(meta.counts.geositeFull)} · Lite ${meta.counts.geositeLite}`,
      collections: meta.counts.geosite,
      entries: meta.entries.geosite,
      list: meta.bytes.geosite.list,
      mrs: meta.bytes.geosite.mrs,
    },
    {
      key: 'geoip',
      type: 'GeoIP',
      sub: `标准版 ${formatNumber(meta.counts.geoipFull)} · Lite ${meta.counts.geoipLite}`,
      collections: meta.counts.geoip,
      entries: meta.entries.geoip,
      list: meta.bytes.geoip.list,
      mrs: meta.bytes.geoip.mrs,
    },
    {
      key: 'asn',
      type: 'ASN',
      sub: '每个 AS 一个独立集合',
      collections: meta.counts.asn,
      entries: meta.entries.asn,
      list: meta.bytes.asn.list,
      mrs: meta.bytes.asn.mrs,
    },
  ];

  const semanticsRows: Array<{
    key: string;
    type: string;
    typeCode: string;
    examples: string[];
    rule: ReactNode;
  }> = [
    {
      key: 'exact',
      type: '精确域名',
      typeCode: 'example.com',
      examples: ['example.com', 'https://example.com/path'],
      rule: (
        <>
          仅当集合中存在完全相同的普通域名行时命中；<Typography.Text strong>不会</Typography.Text>匹配{' '}
          <InlineCode>www.example.com</InlineCode> 等子域名。输入会先归一化为小写 ASCII 主机名（支持 IDN 与粘贴完整 URL）。
        </>
      ),
    },
    {
      key: 'suffix',
      type: '子域通配',
      typeCode: '+.example.com',
      examples: ['example.com', 'a.b.example.com'],
      rule: (
        <>
          匹配 <InlineCode>example.com</InlineCode> 本身及其任意层级的子域名，对应 GeoSite 中以{' '}
          <InlineCode>+.</InlineCode> 开头的行。
        </>
      ),
    },
    {
      key: 'ip',
      type: 'IP 地址',
      typeCode: '8.8.8.8',
      examples: ['8.8.8.8', '2001:4860:4860::8888'],
      rule: (
        <>
          在对应协议的 GeoIP 与 ASN 索引中查找覆盖该地址的 CIDR 规则；单个地址等价于 <InlineCode>/32</InlineCode>（IPv4）或{' '}
          <InlineCode>/128</InlineCode>（IPv6）。
        </>
      ),
    },
    {
      key: 'cidr',
      type: 'CIDR 网段',
      typeCode: '1.1.1.0/24',
      examples: ['1.1.1.0/24', '2400:3200::/32'],
      rule: (
        <>
          当集合中的某一条 CIDR 规则<Typography.Text strong>完整覆盖</Typography.Text>
          查询网段时命中（规则前缀不长于查询前缀且起始网络地址一致）。前缀更长的子网段不算覆盖，输入主机会被归一化为网络地址。
        </>
      ),
    },
    {
      key: 'asn',
      type: 'AS 号',
      typeCode: 'AS13335',
      examples: ['AS13335', '13335（ASN 模式）'],
      rule: (
        <>
          检查 ASN 目录中是否存在 <InlineCode>asn/AS&lt;编号&gt;</InlineCode> 集合。若想判断某个 IP 属于哪个 ASN 集合，请直接验证该
          IP，结果会同时列出 GeoIP 与 ASN 命中。
        </>
      ),
    },
  ];

  return (
    <div className="page">
      <Row gutter={[24, 16]} align="bottom" justify="space-between">
        <Col xs={24} lg={14}>
          <Space vertical align="start" spacing={8}>
            <Typography.Text type="tertiary" size="small" strong>
              GUIDE
            </Typography.Text>
            <Typography.Title heading={1} style={{ margin: 0 }}>
              使用指南
            </Typography.Title>
            <Typography.Paragraph type="secondary" style={{ margin: 0, maxWidth: 680 }}>
              了解 Meta Rules Atlas 的数据来源、规则匹配语义与 mihomo 接入方式，也可以在几分钟内把它部署到你自己的 Cloudflare 账号。
            </Typography.Paragraph>
          </Space>
        </Col>
        <Col xs={24} lg={10}>
          <Card bordered bodyStyle={{ padding: '12px 16px' }}>
            <Row>
              <Col span={8}>
                <Space vertical align="center" spacing={0} style={{ width: '100%' }}>
                  <Typography.Title heading={4} style={{ margin: 0, fontSize: 'clamp(15px, 4vw, 20px)' }}>
                    {formatNumber(meta.counts.collections)}
                  </Typography.Title>
                  <Typography.Text type="tertiary" size="small">
                    规则集合
                  </Typography.Text>
                </Space>
              </Col>
              <Col span={8}>
                <Space vertical align="center" spacing={0} style={{ width: '100%' }}>
                  <Typography.Title heading={4} style={{ margin: 0, fontSize: 'clamp(15px, 4vw, 20px)', whiteSpace: 'nowrap' }}>
                    {formatDate(meta.generatedAt)}
                  </Typography.Title>
                  <Typography.Text type="tertiary" size="small">
                    数据快照
                  </Typography.Text>
                </Space>
              </Col>
              <Col span={8}>
                <Space vertical align="center" spacing={0} style={{ width: '100%' }}>
                  <Typography.Title heading={4} className="mono" style={{ margin: 0, fontSize: 'clamp(15px, 4vw, 20px)' }}>
                    {meta.commitShort}
                  </Typography.Title>
                  <Typography.Text type="tertiary" size="small">
                    上游 commit
                  </Typography.Text>
                </Space>
              </Col>
            </Row>
          </Card>
        </Col>
      </Row>

      <Row gutter={[32, 24]}>
        <Col xs={0} lg={5}>
          <aside className="about-toc" aria-label="本页目录">
            <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
              <Typography.Text type="tertiary" size="small" strong>
                本页目录
              </Typography.Text>
              <Anchor offsetTop={76} targetOffset={76} maxWidth={200} style={{ width: '100%' }} aria-label="本页目录">
                {SECTIONS.map((section) => (
                  <Anchor.Link key={section.id} href={`#${section.id}`} title={section.label} />
                ))}
              </Anchor>
              <Card bordered bodyStyle={{ padding: 16 }} style={{ width: '100%' }}>
                <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
                  <Space align="center" spacing={6}>
                    <IconBolt style={{ color: 'var(--semi-color-warning)' }} />
                    <Typography.Text strong>马上试一试</Typography.Text>
                  </Space>
                  <Typography.Paragraph type="secondary" size="small" style={{ margin: 0 }}>
                    输入一个域名或 IP，看它命中了哪些集合。
                  </Typography.Paragraph>
                  <AppLink to="/check">打开包含验证</AppLink>
                </Space>
              </Card>
            </Space>
          </aside>
        </Col>

        <Col xs={24} lg={19}>
          <Space vertical align="start" spacing={24} style={{ width: '100%' }}>
            <SectionCard
              id="overview"
              color="blue"
              icon={<IconBook />}
              title="这是什么"
              subtitle="MetaCubeX/meta-rules-dat 规则集合的浏览、筛选与包含验证工具"
            >
              <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
                <Typography.Paragraph style={{ margin: 0 }}>
                  <ExternalTextLink href="https://github.com/MetaCubeX/meta-rules-dat">
                    MetaCubeX/meta-rules-dat <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
                  </ExternalTextLink>{' '}
                  是 mihomo（Clash.Meta）生态中最常用的规则数据仓库之一，持续汇总并发布 GeoSite 域名集合、GeoIP 网段集合以及按 ASN
                  归档的网段集合。它的 <InlineCode>meta</InlineCode> 分支每天都会生成 <InlineCode>.list</InlineCode>、
                  <InlineCode>.mrs</InlineCode> 与 <InlineCode>.yaml</InlineCode> 等多种格式的产物。
                </Typography.Paragraph>
                <Typography.Paragraph style={{ margin: 0 }}>
                  仓库规模很大：当前快照共有 <Typography.Text strong>{formatNumber(meta.counts.collections)}</Typography.Text>{' '}
                  个集合、<Typography.Text strong>{formatNumber(meta.entries.all)}</Typography.Text>{' '}
                  条规则条目。直接浏览 GitHub 目录既难以比较集合大小，也无法快速判断某个域名或 IP 究竟落在哪些集合里。Meta Rules
                  Atlas 把这些数据预构建成紧凑的静态索引，提供三件事：
                </Typography.Paragraph>

                <Row gutter={[16, 16]} style={{ width: '100%' }}>
                  {[
                    {
                      key: 'browse',
                      color: 'blue' as const,
                      icon: <IconArchive />,
                      title: '集合浏览',
                      desc: '按 GeoSite / GeoIP / ASN 分类，支持关键词、分组、Lite 版本、属性子集、条目数与多种排序方式。',
                    },
                    {
                      key: 'check',
                      color: 'teal' as const,
                      icon: <IconSafe />,
                      title: '包含验证',
                      desc: '域名、IPv4 / IPv6、CIDR 与 AS 号一次验证，列出所有命中的集合以及命中的具体规则行。',
                    },
                    {
                      key: 'detail',
                      color: 'violet' as const,
                      icon: <IconCode />,
                      title: '详情与接入',
                      desc: '每个集合都有实时内容预览、格式下载链接，以及可直接复制的 mihomo rule-provider 配置片段。',
                    },
                  ].map((feature) => (
                    <Col key={feature.key} xs={24} md={8}>
                      <Space align="start" spacing={10} style={{ width: '100%' }}>
                        <Avatar shape="square" color={feature.color} size="small" aria-hidden="true">
                          {feature.icon}
                        </Avatar>
                        <Space vertical align="start" spacing={4} style={{ flex: 1, minWidth: 0 }}>
                          <Typography.Text strong>{feature.title}</Typography.Text>
                          <Typography.Paragraph type="secondary" style={{ margin: 0 }}>
                            {feature.desc}
                          </Typography.Paragraph>
                        </Space>
                      </Space>
                    </Col>
                  ))}
                </Row>
              </Space>
            </SectionCard>

            <SectionCard
              id="snapshot"
              color="teal"
              icon={<IconBranch />}
              title="数据快照"
              subtitle="所有页面都基于同一份构建时生成的静态快照"
            >
              <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
                <Row gutter={[16, 16]} style={{ width: '100%' }}>
                  {[
                    {
                      key: 'repo',
                      label: '上游仓库',
                      value: (
                        <ExternalTextLink href="https://github.com/MetaCubeX/meta-rules-dat">
                          MetaCubeX/meta-rules-dat <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
                        </ExternalTextLink>
                      ),
                    },
                    {
                      key: 'commit',
                      label: '分支 / Commit',
                      value: (
                        <>
                          <InlineCode>{meta.branch}</InlineCode> @ <InlineCode>{meta.commit.slice(0, 10)}</InlineCode>
                        </>
                      ),
                    },
                    {
                      key: 'updated',
                      label: '上游提交时间',
                      value: (
                        <Space align="center" spacing={6}>
                          <IconClock size="small" style={{ color: 'var(--semi-color-text-2)' }} />
                          <Typography.Text>{updatedAt}</Typography.Text>
                        </Space>
                      ),
                    },
                    {
                      key: 'generated',
                      label: '快照生成时间',
                      value: (
                        <Space align="center" spacing={6}>
                          <IconClock size="small" style={{ color: 'var(--semi-color-text-2)' }} />
                          <Typography.Text>{generatedAt}</Typography.Text>
                        </Space>
                      ),
                    },
                  ].map((item) => (
                    <Col key={item.key} xs={24} sm={12}>
                      <Space vertical align="start" spacing={2} style={{ width: '100%' }}>
                        <Typography.Text type="tertiary" size="small">
                          {item.label}
                        </Typography.Text>
                        <div>{item.value}</div>
                      </Space>
                    </Col>
                  ))}
                </Row>

                <div className="table-wrap">
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="key"
                    scroll={{ x: 640 }}
                    dataSource={snapshotRows}
                    columns={[
                      {
                        title: '集合类型',
                        dataIndex: 'type',
                        render: (_text, record) => (
                          <Space vertical align="start" spacing={0}>
                            <Typography.Text strong>{record.type}</Typography.Text>
                            <Typography.Text type="tertiary" size="small">
                              {record.sub}
                            </Typography.Text>
                          </Space>
                        ),
                      },
                      {
                        title: '集合数',
                        dataIndex: 'collections',
                        align: 'right',
                        render: (_text, record) => formatNumber(record.collections),
                      },
                      {
                        title: '规则条目',
                        dataIndex: 'entries',
                        align: 'right',
                        render: (_text, record) => formatNumber(record.entries),
                      },
                      {
                        title: 'LIST 体积',
                        dataIndex: 'list',
                        align: 'right',
                        render: (_text, record) => formatBytes(record.list),
                      },
                      {
                        title: 'MRS 体积',
                        dataIndex: 'mrs',
                        align: 'right',
                        render: (_text, record) => formatBytes(record.mrs),
                      },
                    ]}
                  />
                </div>

                <Typography.Paragraph type="tertiary" size="small" style={{ margin: 0 }}>
                  注：体积为上游对应产物文件大小之和；ASN 集合不提供 YAML 变体。Lite 版本并非标准版的严格子集，差异请以具体集合为准。
                </Typography.Paragraph>
              </Space>
            </SectionCard>

            <SectionCard
              id="semantics"
              color="green"
              icon={<IconTickCircle />}
              title="匹配语义"
              subtitle="与 mihomo / Clash.Meta 的规则集行为保持一致"
            >
              <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
                <div className="table-wrap">
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="key"
                    scroll={{ x: 760 }}
                    dataSource={semanticsRows}
                    columns={[
                      {
                        title: '目标类型',
                        dataIndex: 'type',
                        width: 150,
                        render: (_text, record) => (
                          <Space vertical align="start" spacing={2}>
                            <Typography.Text strong>{record.type}</Typography.Text>
                            <InlineCode>{record.typeCode}</InlineCode>
                          </Space>
                        ),
                      },
                      {
                        title: '输入示例',
                        dataIndex: 'examples',
                        width: 210,
                        render: (_text, record) => (
                          <Space vertical align="start" spacing={2}>
                            {record.examples.map((example) => (
                              <InlineCode key={example}>{example}</InlineCode>
                            ))}
                          </Space>
                        ),
                      },
                      {
                        title: '判定规则',
                        dataIndex: 'rule',
                        render: (_text, record) => (
                          <Typography.Paragraph style={{ margin: 0 }}>{record.rule}</Typography.Paragraph>
                        ),
                      },
                    ]}
                  />
                </div>

                <Banner
                  type="info"
                  fullMode={false}
                  bordered
                  closeIcon={null}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  title={
                    <Space align="center" spacing={6}>
                      <IconHelpCircle size="small" />
                      <span>关于属性子集（@ 后缀）</span>
                    </Space>
                  }
                  description={
                    <>
                      GeoSite 的部分集合提供属性变体，例如 <InlineCode>cn@ads</InlineCode> 表示只保留该集合中与广告相关的域名，
                      <InlineCode>category-ads-all@cn</InlineCode> 表示只保留面向中国大陆环境的规则。当前快照包含{' '}
                      {meta.attrs.map((attr, index) => (
                        <span key={attr.key}>
                          {index > 0 ? '、' : ''}
                          <InlineCode>@{attr.key}</InlineCode>（{attr.collections} 个集合）
                        </span>
                      ))}
                      。在集合浏览的「属性」筛选中可以快速找到它们；验证时这些子集与基础集合一样参与匹配，并分别计入命中。
                    </>
                  }
                />
              </Space>
            </SectionCard>

            <SectionCard
              id="formats"
              color="cyan"
              icon={<IconCode />}
              title="文件与格式"
              subtitle="上游 meta 分支的目录约定与三种产物格式"
            >
              <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
                <Typography.Paragraph style={{ margin: 0 }}>
                  每个集合在上游 <InlineCode>meta</InlineCode> 分支中对应一个路径前缀，再附带不同扩展名：
                </Typography.Paragraph>

                <Row gutter={[12, 12]} style={{ width: '100%' }}>
                  {FORMAT_PATHS.map((item) => (
                    <Col key={item.label} xs={24} md={12}>
                      <Card bordered bodyStyle={{ padding: 12 }} style={{ height: '100%' }}>
                        <Space vertical align="start" spacing={6}>
                          <Tag color={item.color} type="light" size="small">
                            {item.label}
                          </Tag>
                          <Typography.Text code className="mono" style={{ wordBreak: 'break-all' }}>
                            {item.path}
                          </Typography.Text>
                        </Space>
                      </Card>
                    </Col>
                  ))}
                </Row>

                <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
                  {[
                    {
                      ext: '.list',
                      desc: (
                        <>
                          纯文本源列表。GeoSite 每行一个域名（或 <InlineCode>+.</InlineCode> 通配），GeoIP 与 ASN 每行一个 CIDR
                          网段，适合阅读与自行转换。
                        </>
                      ),
                    },
                    {
                      ext: '.mrs',
                      desc: (
                        <>
                          mihomo 专用的二进制规则集格式，体积最小、加载最快，推荐在 <InlineCode>rule-providers</InlineCode> 中配合{' '}
                          <InlineCode>format: mrs</InlineCode> 使用。
                        </>
                      ),
                    },
                    {
                      ext: '.yaml',
                      desc: (
                        <>
                          YAML 载荷格式，仅 GeoSite 与 GeoIP 提供。若在 rule-provider 中使用 YAML 文件，需将{' '}
                          <InlineCode>format</InlineCode> 改为 <InlineCode>yaml</InlineCode>，并把 <InlineCode>behavior</InlineCode>{' '}
                          设为 <InlineCode>classical</InlineCode> 或对应类型。
                        </>
                      ),
                    },
                  ].map((item) => (
                    <Space key={item.ext} align="start" spacing={10} style={{ width: '100%' }}>
                      <Tag color="grey" type="light" className="mono" style={{ minWidth: 56, justifyContent: 'center' }}>
                        {item.ext}
                      </Tag>
                      <Typography.Paragraph type="secondary" style={{ margin: 0, flex: 1, minWidth: 0 }}>
                        {item.desc}
                      </Typography.Paragraph>
                    </Space>
                  ))}
                </Space>
              </Space>
            </SectionCard>

            <SectionCard
              id="mihomo"
              color="violet"
              icon={<IconCode />}
              title="接入 mihomo"
              subtitle="以 MRS 格式的 rule-provider 为例"
            >
              <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
                <Typography.Paragraph style={{ margin: 0 }}>
                  GeoSite 的 <InlineCode>behavior</InlineCode> 为 <InlineCode>domain</InlineCode>，GeoIP 与 ASN 均为{' '}
                  <InlineCode>ipcidr</InlineCode>。下面是一份引用 <InlineCode>google</InlineCode> 域名集合与{' '}
                  <InlineCode>AS13335</InlineCode> 网段集合的最小示例，你也可以在任意集合详情抽屉里复制自动生成的配置：
                </Typography.Paragraph>

                <pre className="code-block" style={{ width: '100%', boxSizing: 'border-box' }}>
                  <code>{`rule-providers:
  google:
    type: http
    behavior: domain
    format: mrs
    interval: 86400
    url: "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/google.mrs"
    path: ./ruleset/google.mrs

  AS13335:
    type: http
    behavior: ipcidr
    format: mrs
    interval: 86400
    url: "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/asn/AS13335.mrs"
    path: ./ruleset/AS13335.mrs

rules:
  - RULE-SET,google,PROXY
  - RULE-SET,AS13335,PROXY`}</code>
                </pre>

                <Typography.Paragraph style={{ margin: 0 }}>
                  如果客户端无法直接访问 GitHub Raw，可以把 <InlineCode>url</InlineCode> 换成 jsDelivr 镜像：
                  <InlineCode>https://cdn.jsdelivr.net/gh/MetaCubeX/meta-rules-dat@meta/geo/geosite/google.mrs</InlineCode>
                  。更多参数说明请参考{' '}
                  <ExternalTextLink href="https://wiki.metacubex.one/config/rule-providers/">
                    mihomo 官方文档 <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
                  </ExternalTextLink>
                  。
                </Typography.Paragraph>

                <Banner
                  type="warning"
                  fullMode={false}
                  bordered
                  closeIcon={null}
                  style={{ width: '100%', boxSizing: 'border-box' }}
                  title={
                    <Space align="center" spacing={6}>
                      <IconGithubLogo size="small" />
                      <span>关于 GEOSITE / GEOIP 规则行</span>
                    </Space>
                  }
                  description={
                    <>
                      详情抽屉里的「单行规则」<InlineCode>GEOSITE,google,PROXY</InlineCode> 与 <InlineCode>GEOIP,cn,PROXY</InlineCode>{' '}
                      需要客户端已安装对应的 <InlineCode>geosite.dat</InlineCode> / <InlineCode>geoip.dat</InlineCode> 数据库；而{' '}
                      <InlineCode>RULE-SET</InlineCode> 方式直接引用上方的 <InlineCode>.mrs</InlineCode>{' '}
                      文件，不依赖数据库文件，更推荐在 meta 分支数据下使用。ASN 集合没有对应的 GEOSITE / GEOIP 简写，请使用{' '}
                      <InlineCode>RULE-SET</InlineCode>。
                    </>
                  }
                />
              </Space>
            </SectionCard>

            <SectionCard
              id="deploy"
              color="orange"
              icon={<IconArchive />}
              title="自行部署"
              subtitle="纯静态站点，可部署到 Cloudflare Pages 或 Cloudflare Workers"
            >
              <Space vertical align="start" spacing={16} style={{ width: '100%' }}>
                <Typography.Paragraph style={{ margin: 0 }}>
                  本站没有服务端逻辑：所有数据都是 <InlineCode>public/data/</InlineCode> 下的静态 JSON 快照，构建产物输出到{' '}
                  <InlineCode>dist/</InlineCode>。深层链接的 SPA 回退完全由平台处理——Pages
                  在找不到静态资源时会自动回退到根 <InlineCode>index.html</InlineCode>，Workers 使用 <InlineCode>wrangler.jsonc</InlineCode>{' '}
                  的 <InlineCode>single-page-application</InlineCode> 模式；项目不需要 <InlineCode>_redirects</InlineCode>，也没有顶层{' '}
                  <InlineCode>404.html</InlineCode>，因此 <InlineCode>/collections</InlineCode>、
                  <InlineCode>/check?q=google.com</InlineCode> 等路由直接访问或刷新都能正常打开。
                </Typography.Paragraph>

                <List
                  split={false}
                  style={{ width: '100%' }}
                  dataSource={DEPLOY_STEPS}
                  renderItem={(step, index) => (
                    <List.Item
                      style={{ padding: '0 0 20px', alignItems: 'flex-start' }}
                      header={
                        <Avatar shape="circle" color="blue" size="small" aria-hidden="true">
                          {String((index ?? 0) + 1).padStart(2, '0')}
                        </Avatar>
                      }
                      main={
                        <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
                          <Typography.Text strong>{step.title}</Typography.Text>
                          <pre className="code-block" style={{ width: '100%', boxSizing: 'border-box' }}>
                            <code>{step.code}</code>
                          </pre>
                        </Space>
                      }
                    />
                  )}
                />
              </Space>
            </SectionCard>

            <SectionCard
              id="faq"
              color="grey"
              icon={<IconHelpCircle />}
              title="常见问题"
              subtitle="关于匹配结果、数据更新与隐私"
            >
              <Collapse accordion defaultActiveKey="0" style={{ width: '100%' }}>
                {FAQ.map((item, index) => (
                  <Collapse.Panel
                    key={item.q}
                    itemKey={String(index)}
                    header={
                      <Space align="center" spacing={8}>
                        <Typography.Text type="tertiary" className="mono" size="small">
                          {String(index + 1).padStart(2, '0')}
                        </Typography.Text>
                        <Typography.Text strong>{item.q}</Typography.Text>
                      </Space>
                    }
                  >
                    <Typography.Paragraph style={{ margin: 0 }}>{item.a}</Typography.Paragraph>
                  </Collapse.Panel>
                ))}
              </Collapse>
            </SectionCard>
          </Space>
        </Col>
      </Row>
    </div>
  );
}

export default AboutPage;
