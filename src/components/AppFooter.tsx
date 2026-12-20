import type { ReactNode } from 'react';
import { Column, Grid, Link, Tag } from '@carbon/react';
import { Launch, LogoGithub, Time } from '@carbon/icons-react';
import { useApp } from '../context/AppContext';
import { formatDate } from '../lib/format';
import { AppLink } from './AppLink';
import { LogoMark } from './Logo';

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="footer-column">
      <h2 className="cds--heading-01 footer-column-title">{title}</h2>
      <ul className="footer-link-list">{children}</ul>
    </div>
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
    <Link href={href} target="_blank" rel="noreferrer noopener" size="sm" renderIcon={icon ? undefined : Launch}>
      {icon}
      {children}
    </Link>
  );
}

export function AppFooter() {
  const { meta } = useApp();
  return (
    <footer className="app-footer">
      <div className="app-container">
        <Grid fullWidth className="footer-grid">
          <Column sm={4} md={8} lg={5}>
            <div className="footer-brand">
              <div className="inline-row">
                <LogoMark size={32} />
                <span className="footer-brand-name">Meta Rules Atlas</span>
              </div>
              <p className="cds--body-01 app-muted footer-brand-copy">
                一个用于浏览、筛选与验证{' '}
                <Link href="https://github.com/MetaCubeX/meta-rules-dat" target="_blank" rel="noreferrer noopener" size="sm">
                  MetaCubeX/meta-rules-dat
                </Link>{' '}
                规则集合的静态工具。数据来自上游 <code className="inline-code">meta</code> 分支，所有包含验证均在浏览器本地完成。
              </p>
              <div className="inline-row footer-snapshot">
                <Tag type="blue" size="sm" renderIcon={Time}>
                  {meta ? `数据快照 ${formatDate(meta.generatedAt)}` : '数据加载中…'}
                </Tag>
                {meta && (
                  <span className="cds--helper-text app-muted">
                    上游 <code className="inline-code">{meta.commitShort}</code>
                  </span>
                )}
              </div>
            </div>
          </Column>

          <Column sm={2} md={2} lg={3}>
            <FooterColumn title="探索">
              <li><AppLink to="/collections?tab=geosite" size="small">GeoSite 域名集合</AppLink></li>
              <li><AppLink to="/collections?tab=geoip" size="small">GeoIP 网段集合</AppLink></li>
              <li><AppLink to="/collections?tab=asn" size="small">ASN 自治系统集合</AppLink></li>
              <li><AppLink to="/collections?tab=geosite&attr=ads" size="small">广告与追踪规则</AppLink></li>
            </FooterColumn>
          </Column>

          <Column sm={2} md={2} lg={3}>
            <FooterColumn title="工具">
              <li><AppLink to="/check" size="small">包含验证</AppLink></li>
              <li><AppLink to="/check?q=google.com" size="small">验证域名</AppLink></li>
              <li><AppLink to="/check?q=8.8.8.8" size="small">验证 IP</AppLink></li>
              <li><AppLink to="/check?q=AS13335" size="small">查询 ASN</AppLink></li>
            </FooterColumn>
          </Column>

          <Column sm={4} md={4} lg={5}>
            <FooterColumn title="资源">
              <li>
                <ExternalLink href="https://github.com/MetaCubeX/meta-rules-dat" icon={<LogoGithub size={16} />}>
                  上游仓库
                </ExternalLink>
              </li>
              <li>
                <ExternalLink href="https://github.com/MetaCubeX/meta-rules-dat/tree/meta">meta 分支规则集</ExternalLink>
              </li>
              <li>
                <ExternalLink href="https://wiki.metacubex.one/config/rule-providers/">
                  mihomo rule-providers 文档
                </ExternalLink>
              </li>
              <li><AppLink to="/about" size="small">数据说明与匹配语义</AppLink></li>
            </FooterColumn>
          </Column>
        </Grid>

        <hr className="footer-divider" />
        <div className="row-between footer-bottom">
          <span className="cds--helper-text app-muted">Meta Rules Atlas · 非官方第三方工具</span>
          <span className="cds--helper-text app-muted">规则数据版权归 MetaCubeX 及上游贡献者所有，请以官方仓库为准。</span>
        </div>
      </div>
    </footer>
  );
}
