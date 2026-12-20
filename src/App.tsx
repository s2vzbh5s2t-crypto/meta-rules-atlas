import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Button, InlineNotification, Loading, Theme, Tile } from '@carbon/react';
import { ArrowLeft, Renew, Search } from '@carbon/icons-react';
import { AppFooter } from './components/AppFooter';
import { AppHeader } from './components/AppHeader';
import { CollectionDetailDrawer } from './components/CollectionDetailDrawer';
import { LogoMark } from './components/Logo';
import { useApp } from './context/AppContext';
import { AboutPage } from './pages/AboutPage';
import { CheckPage } from './pages/CheckPage';
import { CollectionsPage } from './pages/CollectionsPage';
import { HomePage } from './pages/HomePage';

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
        <h1 className="cds--heading-03 boot-title">Meta Rules Atlas</h1>
        <p className="cds--body-01 app-muted boot-copy">正在加载规则集合目录…</p>
        <Loading active description="加载中" withOverlay={false} />
        <span className="cds--label-01 app-muted boot-note">首次加载约 500 KB，之后将被浏览器缓存</span>
      </Tile>
    </div>
  );
}

function BootError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="boot-screen">
      <Tile className="boot-card boot-card--wide">
        <LogoMark size={52} />
        <h1 className="cds--heading-03 boot-title">目录数据加载失败</h1>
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
        <p className="cds--helper-text app-muted boot-note">
          如果问题持续出现，请确认部署产物中包含 /data/catalog.json。
        </p>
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
        <h1 className="cds--heading-04 notfound-title">这条规则似乎不存在</h1>
        <p className="cds--body-01 app-muted notfound-copy">
          你访问的页面没有找到。可以回到总览，或直接使用包含验证查询域名、IP 与 ASN。
        </p>
        <div className="inline-row notfound-actions">
          <Button kind="primary" renderIcon={ArrowLeft} onClick={() => navigate('/')}>
            返回总览
          </Button>
          <Button kind="tertiary" renderIcon={Search} onClick={() => navigate('/check')}>
            打开包含验证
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
            <Route path="/" element={<HomePage />} />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route path="/check" element={<CheckPage />} />
            <Route path="/about" element={<AboutPage />} />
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
