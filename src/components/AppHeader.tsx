import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Nav, SideSheet, Space, Tag, Tooltip, Typography } from '@douyinfe/semi-ui';
import {
  IconApps,
  IconBook,
  IconClock,
  IconGithubLogo,
  IconLayers,
  IconMenu,
  IconSearch,
} from '@douyinfe/semi-icons';
import { useApp } from '../context/AppContext';
import { formatDate } from '../lib/format';
import { LogoMark } from './Logo';

const NAV_ITEMS = [
  { to: '/', label: '总览', icon: IconApps },
  { to: '/collections', label: '集合浏览', icon: IconLayers },
  { to: '/check', label: '包含验证', icon: IconSearch },
  { to: '/about', label: '使用指南', icon: IconBook },
];

const GITHUB_URL = 'https://github.com/MetaCubeX/meta-rules-dat';

function BrandLink() {
  return (
    <Link to="/" className="brand-link" aria-label="Meta Rules Atlas 首页">
      <span className="brand-title">Meta Rules Atlas</span>
      <span className="brand-sub">规则集合图鉴</span>
    </Link>
  );
}

export function AppHeader() {
  const { meta } = useApp();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const selectedKey =
    pathname === '/' ? '/' : NAV_ITEMS.find((item) => item.to !== '/' && pathname.startsWith(item.to))?.to ?? '/';

  const items = NAV_ITEMS.map(({ to, label, icon: Icon }) => ({
    itemKey: to,
    text: label,
    icon: <Icon />,
  }));

  const handleSelect = ({ itemKey }: { itemKey: string | number }) => {
    navigate(String(itemKey));
    setMenuOpen(false);
  };

  const githubButton = (
    <Tooltip content="打开上游 GitHub 仓库" position="bottom">
      <span style={{ display: 'inline-flex' }}>
        <Button
          theme="borderless"
          type="tertiary"
          icon={<IconGithubLogo />}
          aria-label="打开上游 GitHub 仓库"
          onClick={() => window.open(GITHUB_URL, '_blank', 'noopener,noreferrer')}
        />
      </span>
    </Tooltip>
  );

  const snapshotTag = meta ? (
    <Tooltip
      content={`数据快照 ${formatDate(meta.generatedAt)} · 上游 ${meta.branch}@${meta.commitShort}`}
      position="bottom"
    >
      <span style={{ display: 'inline-flex' }}>
        <Tag color="blue" type="light" size="small" prefixIcon={<IconClock size="small" />}>
          快照 {formatDate(meta.generatedAt)}
        </Tag>
      </span>
    </Tooltip>
  ) : null;

  return (
    <>
      <div className="app-header-desktop" role="navigation" aria-label="主导航">
        <div className="app-nav-container">
          <Nav
            mode="horizontal"
            selectedKeys={[selectedKey]}
            onSelect={handleSelect}
            items={items}
            header={{
              logo: (
                <Link to="/" aria-label="Meta Rules Atlas 首页">
                  <LogoMark size={34} />
                </Link>
              ),
              text: <BrandLink />,
            }}
            footer={
              <Space align="center" spacing={8}>
                {snapshotTag}
                {githubButton}
              </Space>
            }
          />
        </div>
      </div>

      <div className="app-header-mobile" role="navigation" aria-label="主导航">
        <Nav
          mode="horizontal"
          selectedKeys={[selectedKey]}
          items={[]}
          header={{
            logo: (
              <Link to="/" aria-label="Meta Rules Atlas 首页">
                <LogoMark size={30} />
              </Link>
            ),
            text: <BrandLink />,
          }}
          footer={
            <Button
              theme="borderless"
              type="tertiary"
              icon={<IconMenu />}
              aria-label="打开导航菜单"
              onClick={() => setMenuOpen(true)}
            />
          }
        />
      </div>

      <SideSheet
        visible={menuOpen}
        onCancel={() => setMenuOpen(false)}
        placement="left"
        width="min(320px, 86vw)"
        footer={null}
        closeOnEsc
        title={
          <Space align="center" spacing={8}>
            <LogoMark size={28} />
            <span>Meta Rules Atlas</span>
          </Space>
        }
      >
        <Space vertical align="start" spacing={16} style={{ width: '100%', paddingTop: 8 }}>
          <Nav
            mode="vertical"
            selectedKeys={[selectedKey]}
            onSelect={handleSelect}
            items={items}
            style={{ width: '100%', height: 'auto', borderRight: 'none' }}
          />
          {meta && (
            <Space vertical align="start" spacing={8} style={{ width: '100%' }}>
              <Typography.Text type="tertiary" size="small">
                数据快照
              </Typography.Text>
              <Space align="center" spacing={8} wrap>
                <Tag color="blue" type="light" size="small" prefixIcon={<IconClock size="small" />}>
                  {formatDate(meta.generatedAt)}
                </Tag>
                <Typography.Text type="tertiary" size="small" className="mono">
                  {meta.branch}@{meta.commitShort}
                </Typography.Text>
              </Space>
            </Space>
          )}
          <Button
            theme="light"
            type="tertiary"
            icon={<IconGithubLogo />}
            block
            onClick={() => window.open(GITHUB_URL, '_blank', 'noopener,noreferrer')}
          >
            打开上游 GitHub 仓库
          </Button>
        </Space>
      </SideSheet>
    </>
  );
}
