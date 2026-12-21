import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Button, InlineNotification, Loading, Theme, Tile } from '@carbon/react';
import { ArrowLeft, Renew, Search } from '@carbon/icons-react';
import { AppFooter } from './components/AppFooter';
import { AppHeader } from './components/AppHeader';
import { CollectionDetailDrawer } from './components/CollectionDetailDrawer';
import { LogoMark } from './components/Logo';
import { useApp } from './context/AppContext';
import { CheckPage } from './pages/CheckPage';
import { CollectionsPage } from './pages/CollectionsPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function BootScreen() {
  return (
    <div className="boot-screen">
      <Tile className="boot-card">
        <LogoMark size={52} />
        <h1 className="cds--type-heading-03 boot-title">Meta Rules Atlas</h1>
        <p className="cds--type-body-01 app-muted boot-copy">正在加载规则集合目录…</p>
        <Loading active description="加载中" withOverlay={false} />
      </Tile>
    </div>
  );
}

function BootError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="boot-screen">
      <Tile className="boot-card boot-card--wide">
        <LogoMark size={52} />
        <h1 className="cds--type-heading-03 boot-title">目录数据加载失败</h1>
        <InlineNotification
          kind="error"
          title="加载出错"
          subtitle={message}
          lowContrast
          hideCloseButton
          className="boot-notification"
        />
        <Button kind="primary" size="lg" renderIcon={Renew} onClick={onRetry}>
          重新加载
        </Button>
      </Tile>
    </div>
  );
}

function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="page">
      <Tile className="empty-panel notfound-panel">
        <span className="notfound-code">404</span>
        <h1 className="cds--type-heading-04 notfound-title">页面不存在</h1>
        <p className="cds--type-body-01 app-muted notfound-copy">返回包含验证，继续查询域名、IP 或 ASN。</p>
        <div className="inline-row notfound-actions">
          <Button kind="primary" renderIcon={Search} onClick={() => navigate('/')}>
            前往包含验证
          </Button>
          <Button kind="tertiary" renderIcon={ArrowLeft} onClick={() => navigate('/collections')}>
            浏览集合
          </Button>
        </div>
      </Tile>
    </div>
  );
}

function AppShell() {
  const { status, error, retry } = useApp();
  if (status === 'loading') return <BootScreen />;
  if (status === 'error') return <BootError message={error || '未知错误'} onRetry={retry} />;
  return (
    <div className="app-shell">
      <ScrollToTop />
      <AppHeader />
      <main id="main-content" className="app-main" tabIndex={-1}>
        <div className="app-container">
          <Routes>
            <Route path="/" element={<CheckPage />} />
            <Route path="/check" element={<CheckPage />} />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route path="/about" element={<Navigate to="/" replace />} />
            <Route path="/index.html" element={<Navigate to="/" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </div>
      </main>
      <AppFooter />
      <CollectionDetailDrawer />
    </div>
  );
}

export default function App() {
  return (
    <Theme theme="white" className="app-root">
      <AppShell />
    </Theme>
  );
}
