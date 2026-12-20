import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Banner, Button, Card, Empty, Layout, LocaleProvider, Space, Spin, Typography } from '@douyinfe/semi-ui';
import zhCN from '@douyinfe/semi-ui/lib/es/locale/source/zh_CN';
import { IconRefresh } from '@douyinfe/semi-icons';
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
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        boxSizing: 'border-box',
      }}
    >
      <Card bordered style={{ width: '100%', maxWidth: 420 }}>
        <Space vertical align="center" spacing={16} style={{ width: '100%' }}>
          <LogoMark size={52} />
          <Typography.Title heading={3} style={{ margin: 0 }}>
            Meta Rules Atlas
          </Typography.Title>
          <Typography.Paragraph type="secondary" style={{ textAlign: 'center' }}>
            正在加载规则集合目录…
          </Typography.Paragraph>
          <Spin size="large" />
          <Typography.Text type="tertiary" size="small">
            首次加载约 500 KB，之后将被浏览器缓存
          </Typography.Text>
        </Space>
      </Card>
    </div>
  );
}

function BootError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        boxSizing: 'border-box',
      }}
    >
      <Card bordered style={{ width: '100%', maxWidth: 480 }}>
        <Space vertical align="center" spacing={16} style={{ width: '100%' }}>
          <LogoMark size={52} />
          <Typography.Title heading={3} style={{ margin: 0 }}>
            目录数据加载失败
          </Typography.Title>
          <Banner
            type="danger"
            fullMode={false}
            bordered
            closeIcon={null}
            description={message}
            style={{ width: '100%' }}
          />
          <Button theme="solid" type="primary" size="large" icon={<IconRefresh />} onClick={onRetry}>
            重新加载
          </Button>
          <Typography.Text type="tertiary" size="small" style={{ textAlign: 'center' }}>
            如果问题持续出现，请确认部署产物中包含 /data/catalog.json。
          </Typography.Text>
        </Space>
      </Card>
    </div>
  );
}

function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="page">
      <Card bordered>
        <Empty
          title="404 · 这条规则似乎不存在"
          description="你访问的页面没有找到。可以回到总览，或直接使用包含验证查询域名、IP 与 ASN。"
        >
          <Space spacing={12} wrap>
            <Button theme="solid" type="primary" onClick={() => navigate('/')}>
              返回总览
            </Button>
            <Button theme="outline" type="tertiary" onClick={() => navigate('/check')}>
              打开包含验证
            </Button>
          </Space>
        </Empty>
      </Card>
    </div>
  );
}

function AppShell() {
  const { status, error, retry } = useApp();
  if (status === 'loading') return <BootScreen />;
  if (status === 'error') return <BootError message={error || '未知错误'} onRetry={retry} />;
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <ScrollToTop />
      <Layout.Header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          backgroundColor: 'var(--semi-color-bg-1)',
        }}
      >
        <AppHeader />
      </Layout.Header>
      <Layout.Content className="app-main">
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
      </Layout.Content>
      <Layout.Footer>
        <AppFooter />
      </Layout.Footer>
      <CollectionDetailDrawer />
    </Layout>
  );
}

export default function App() {
  return (
    <LocaleProvider locale={zhCN}>
      <AppShell />
    </LocaleProvider>
  );
}
