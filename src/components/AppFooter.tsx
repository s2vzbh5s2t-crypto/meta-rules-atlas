import type { ReactNode } from 'react';
import { Col, Divider, Row, Space, Tag, Typography } from '@douyinfe/semi-ui';
import {
  IconClock,
  IconExternalOpen,
  IconGithubLogo,
} from '@douyinfe/semi-icons';
import { useApp } from '../context/AppContext';
import { formatDate } from '../lib/format';
import { AppLink } from './AppLink';
import { LogoMark } from './Logo';

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
      <Typography.Text strong>{title}</Typography.Text>
      {children}
    </Space>
  );
}

function ExternalLink({
  href,
  children,
  icon,
}: {
  href: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <Typography.Text
      link={{ href, target: '_blank', rel: 'noreferrer noopener' }}
      icon={icon}
    >
      {children}
    </Typography.Text>
  );
}

export function AppFooter() {
  const { meta } = useApp();
  return (
    <div className="app-footer">
      <div className="app-container">
        <Row gutter={[32, 24]}>
          <Col xs={24} lg={10}>
            <Space vertical align="start" spacing={12} style={{ width: '100%' }}>
              <Space align="center" spacing={8}>
                <LogoMark size={32} />
                <Typography.Text strong style={{ fontSize: 16 }}>
                  Meta Rules Atlas
                </Typography.Text>
              </Space>
              <Typography.Paragraph type="tertiary" style={{ maxWidth: 440 }}>
                一个用于浏览、筛选与验证{' '}
                <ExternalLink href="https://github.com/MetaCubeX/meta-rules-dat">MetaCubeX/meta-rules-dat</ExternalLink>{' '}
                规则集合的静态工具。数据来自上游 <Typography.Text code>meta</Typography.Text> 分支，所有包含验证均在浏览器本地完成。
              </Typography.Paragraph>
              <Space align="center" spacing={8} wrap>
                <Tag color="blue" type="light" size="small" prefixIcon={<IconClock size="small" />}>
                  {meta ? `数据快照 ${formatDate(meta.generatedAt)}` : '数据加载中…'}
                </Tag>
                {meta && (
                  <Typography.Text type="tertiary" size="small">
                    上游 <Typography.Text code>{meta.commitShort}</Typography.Text>
                  </Typography.Text>
                )}
              </Space>
            </Space>
          </Col>

          <Col xs={12} sm={8} lg={4}>
            <FooterColumn title="探索">
              <AppLink to="/collections?tab=geosite">GeoSite 域名集合</AppLink>
              <AppLink to="/collections?tab=geoip">GeoIP 网段集合</AppLink>
              <AppLink to="/collections?tab=asn">ASN 自治系统集合</AppLink>
              <AppLink to="/collections?tab=geosite&attr=ads">广告与追踪规则</AppLink>
            </FooterColumn>
          </Col>

          <Col xs={12} sm={8} lg={4}>
            <FooterColumn title="工具">
              <AppLink to="/check">包含验证</AppLink>
              <AppLink to="/check?q=google.com">验证域名</AppLink>
              <AppLink to="/check?q=8.8.8.8">验证 IP</AppLink>
              <AppLink to="/check?q=AS13335">查询 ASN</AppLink>
            </FooterColumn>
          </Col>

          <Col xs={24} sm={8} lg={6}>
            <FooterColumn title="资源">
              <ExternalLink href="https://github.com/MetaCubeX/meta-rules-dat" icon={<IconGithubLogo size="small" />}>
                上游仓库 <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
              </ExternalLink>
              <ExternalLink href="https://github.com/MetaCubeX/meta-rules-dat/tree/meta">
                meta 分支规则集 <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
              </ExternalLink>
              <ExternalLink href="https://wiki.metacubex.one/config/rule-providers/">
                mihomo rule-providers 文档 <IconExternalOpen size="small" style={{ marginLeft: 4 }} />
              </ExternalLink>
              <AppLink to="/about">数据说明与匹配语义</AppLink>
            </FooterColumn>
          </Col>
        </Row>

        <Divider style={{ margin: '24px 0 16px' }} />
        <div className="row-between">
          <Typography.Text type="tertiary" size="small">
            Meta Rules Atlas · 非官方第三方工具
          </Typography.Text>
          <Typography.Text type="tertiary" size="small">
            规则数据版权归 MetaCubeX 及上游贡献者所有，请以官方仓库为准。
          </Typography.Text>
        </div>
      </div>
    </div>
  );
}
