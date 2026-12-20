import { useEffect, useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import {
  Button,
  Header,
  HeaderGlobalAction,
  HeaderGlobalBar,
  HeaderMenuButton,
  HeaderMenuItem,
  HeaderName,
  HeaderNavigation,
  SideNav,
  SideNavDivider,
  SideNavItems,
  SideNavLink,
  Tag,
  Theme,
  Tooltip,
} from '@carbon/react';
import {
  Book,
  Catalog,
  Dashboard,
  LogoGithub,
  Search,
  Time,
} from '@carbon/icons-react';
import { useApp } from '../context/AppContext';
import { formatDate } from '../lib/format';
import { LogoMark } from './Logo';

const NAV_ITEMS = [
  { to: '/', label: '总览', icon: Dashboard },
  { to: '/collections', label: '集合浏览', icon: Catalog },
  { to: '/check', label: '包含验证', icon: Search },
  { to: '/about', label: '使用指南', icon: Book },
];

const GITHUB_URL = 'https://github.com/MetaCubeX/meta-rules-dat';

export function AppHeader() {
  const { meta } = useApp();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const selectedKey =
    pathname === '/' ? '/' : NAV_ITEMS.find((item) => item.to !== '/' && pathname.startsWith(item.to))?.to ?? '/';

  const openGithub = () => window.open(GITHUB_URL, '_blank', 'noopener,noreferrer');

  return (
    <Theme theme="g100" className="app-header-theme">
      <Header className="app-header" aria-label="Meta Rules Atlas 主导航">
        <HeaderMenuButton
          aria-label={menuOpen ? '关闭导航菜单' : '打开导航菜单'}
          isCollapsible
          isActive={menuOpen}
          className="app-header__menu"
          onClick={() => setMenuOpen((open) => !open)}
        />

        <HeaderName as={RouterLink} to="/" prefix="" className="app-brand" aria-label="Meta Rules Atlas 首页">
          <LogoMark size={30} />
          <span className="brand-text">
            <span className="brand-title">Meta Rules Atlas</span>
            <span className="brand-sub">规则集合图鉴</span>
          </span>
        </HeaderName>

        <HeaderNavigation aria-label="主导航" className="app-header__nav">
          {NAV_ITEMS.map(({ to, label }) => (
            <HeaderMenuItem
              key={to}
              as={RouterLink}
              to={to}
              isActive={selectedKey === to}
            >
              {label}
            </HeaderMenuItem>
          ))}
        </HeaderNavigation>

        <HeaderGlobalBar className="app-header__actions">
          {meta && (
            <Tooltip
              label={`数据快照 ${formatDate(meta.generatedAt)} · 上游 ${meta.branch}@${meta.commitShort}`}
              align="bottom"
            >
              <span className="app-header__snapshot" tabIndex={0}>
                <Tag type="blue" size="sm" renderIcon={Time}>
                  快照 {formatDate(meta.generatedAt)}
                </Tag>
              </span>
            </Tooltip>
          )}
          <HeaderGlobalAction
            aria-label="打开上游 GitHub 仓库"
            tooltipAlignment="end"
            onClick={openGithub}
          >
            <LogoGithub size={20} />
          </HeaderGlobalAction>
        </HeaderGlobalBar>
      </Header>

      <SideNav
        aria-label="移动端导航"
        expanded={menuOpen}
        isPersistent={false}
        isChildOfHeader
        onOverlayClick={() => setMenuOpen(false)}
        className="app-sidenav"
      >
        <SideNavItems>
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <SideNavLink
              key={to}
              as={RouterLink}
              to={to}
              isActive={selectedKey === to}
              renderIcon={Icon}
              onClick={() => setMenuOpen(false)}
            >
              {label}
            </SideNavLink>
          ))}
          <SideNavDivider />
        </SideNavItems>
        <div className="app-sidenav-extra">
          {meta && (
            <div className="app-sidenav-snapshot">
              <span className="cds--label-01">数据快照</span>
              <div className="inline-row app-sidenav-snapshot-row">
                <Tag type="blue" size="sm" renderIcon={Time}>
                  {formatDate(meta.generatedAt)}
                </Tag>
                <span className="cds--helper-text mono app-muted">
                  {meta.branch}@{meta.commitShort}
                </span>
              </div>
            </div>
          )}
          <Button kind="tertiary" renderIcon={LogoGithub} className="app-sidenav-github" onClick={openGithub}>
            打开上游 GitHub 仓库
          </Button>
        </div>
      </SideNav>
    </Theme>
  );
}
