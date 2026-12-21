import { Link, Tag } from '@carbon/react';
import { Time } from '@carbon/icons-react';
import { useApp } from '../context/AppContext';
import { formatDate } from '../lib/format';
import { AppLink } from './AppLink';
import { LogoMark } from './Logo';

export function AppFooter() {
  const { meta } = useApp();
  return (
    <footer className="app-footer">
      <div className="app-container">
        <div className="row-between footer-top">
          <div className="footer-brand">
            <div className="inline-row">
              <LogoMark size={28} />
              <span className="footer-brand-name">Meta Rules Atlas</span>
            </div>
            <p className="cds--type-body-compact-01 app-muted footer-brand-copy">
              数据来自{' '}
              <Link
                href="https://github.com/MetaCubeX/meta-rules-dat"
                target="_blank"
                rel="noreferrer noopener"
                size="sm"
              >
                MetaCubeX/meta-rules-dat
              </Link>
              ，所有验证均在浏览器本地完成。
            </p>
          </div>
          <nav className="inline-row footer-links" aria-label="页脚导航">
            <AppLink to="/" size="small">
              包含验证
            </AppLink>
            <AppLink to="/collections" size="small">
              集合浏览
            </AppLink>
            <Link
              href="https://github.com/MetaCubeX/meta-rules-dat"
              target="_blank"
              rel="noreferrer noopener"
              size="sm"
            >
              上游仓库
            </Link>
            <Link
              href="https://wiki.metacubex.one/config/rule-providers/"
              target="_blank"
              rel="noreferrer noopener"
              size="sm"
            >
              mihomo 文档
            </Link>
          </nav>
        </div>
        <hr className="footer-divider" />
        <div className="row-between footer-bottom">
          <div className="inline-row footer-snapshot">
            <Tag type="blue" size="sm" renderIcon={Time}>
              {meta ? `快照 ${formatDate(meta.generatedAt)}` : '数据加载中…'}
            </Tag>
            {meta && (
              <span className="cds--type-helper-text-01 app-muted mono">
                {meta.branch}@{meta.commitShort}
              </span>
            )}
          </div>
          <span className="cds--type-helper-text-01 app-muted">非官方第三方工具</span>
        </div>
      </div>
    </footer>
  );
}
