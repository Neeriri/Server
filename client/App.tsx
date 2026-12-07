import { useCallback, useEffect, useState } from 'react';
import { AdminModal } from './components/AdminModal';
import { BenchmarkLab } from './components/BenchmarkLab';
import { CasesSection } from './components/CasesSection';
import { EstimateBuilder } from './components/EstimateBuilder';
import { EstimateViewModal } from './components/EstimateViewModal';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ProcessSection } from './components/ProcessSection';
import { apiRequest } from './lib/api';
import type {
  BootstrapResponse,
  CurrencyCode,
  HealthResponse,
  PortfolioCase,
  SavedEstimate,
} from './types/api';

export function App() {
  const [boot, setBoot] = useState<BootstrapResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [currency, setCurrency] = useState<CurrencyCode>('RUB');
  const [activePreset, setActivePreset] = useState<PortfolioCase | null>(null);

  const [viewedEstimate, setViewedEstimate] = useState<SavedEstimate | null>(
    null
  );
  const [viewedCacheSource, setViewedCacheSource] = useState<
    'redis' | 'postgres' | undefined
  >(undefined);
  const [adminOpen, setAdminOpen] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const fetchBootstrap = useCallback(async () => {
    try {
      const [bootRes, healthRes] = await Promise.all([
        apiRequest<BootstrapResponse>('/api/bootstrap'),
        apiRequest<HealthResponse>('/api/health'),
      ]);
      setBoot(bootRes);
      setHealth(healthRes);
      setBootError(null);
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : 'Не удалось подключиться к серверу API'
      );
    }
  }, []);

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const kpSlug = params.get('kp');
    if (kpSlug) {
      apiRequest<{
        estimate: SavedEstimate;
        cacheSource: 'redis' | 'postgres';
      }>(`/api/estimates/${encodeURIComponent(kpSlug)}`)
        .then((res) => {
          setViewedEstimate(res.estimate);
          setViewedCacheSource(res.cacheSource);
        })
        .catch(() => {});
    }

    if (window.location.pathname === '/admin') {
      setAdminOpen(true);
    }
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyA') {
        e.preventDefault();
        setAdminOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function handleSelectPreset(item: PortfolioCase) {
    setActivePreset(item);
    document.getElementById('estimate')?.scrollIntoView({ behavior: 'smooth' });
  }

  function handleEstimateCreated(saved: SavedEstimate) {
    setViewedEstimate(saved);
    setViewedCacheSource('redis');
    const url = new URL(window.location.href);
    url.searchParams.set('kp', saved.slug);
    window.history.replaceState({}, '', url.toString());
  }

  function handleCloseEstimateModal() {
    setViewedEstimate(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('kp')) {
      url.searchParams.delete('kp');
      window.history.replaceState({}, '', url.toString());
    }
  }

  if (bootError && !boot) {
    return (
      <div className="container" style={{ paddingTop: 80 }}>
        <div className="error-alert">{bootError}</div>
      </div>
    );
  }

  if (!boot) {
    return (
      <div
        className="container mono"
        style={{ paddingTop: 80, color: 'var(--text-muted)', fontSize: 13 }}
      >
        Подключение к PostgreSQL 18 и Redis...
      </div>
    );
  }

  return (
    <>
      <Header
        settings={boot.settings}
        health={health}
        currency={currency}
        onCurrencyChange={setCurrency}
      />

      <main>
        <Hero settings={boot.settings} />

        <CasesSection
          cases={boot.cases}
          cacheSource={boot.cacheTelemetry.casesSource}
          cacheMs={boot.cacheTelemetry.casesMs}
          onSelectPreset={handleSelectPreset}
        />

        <BenchmarkLab currency={currency} usdRate={boot.settings.usdRate} />

        <EstimateBuilder
          settings={boot.settings}
          projectTypes={boot.catalog.projectTypes}
          modules={boot.catalog.modules}
          urgencies={boot.catalog.urgencies}
          currency={currency}
          activePreset={activePreset}
          onClearPreset={() => setActivePreset(null)}
          onEstimateCreated={handleEstimateCreated}
        />

        <ProcessSection />
      </main>

      <Footer
        settings={boot.settings}
        onOpenAdmin={() => setAdminOpen(true)}
      />

      {viewedEstimate && (
        <EstimateViewModal
          estimate={viewedEstimate}
          cacheSource={viewedCacheSource}
          settings={boot.settings}
          projectTypes={boot.catalog.projectTypes}
          modules={boot.catalog.modules}
          urgencies={boot.catalog.urgencies}
          onClose={handleCloseEstimateModal}
        />
      )}

      {adminOpen && (
        <AdminModal
          onClose={() => setAdminOpen(false)}
          onDataMutated={() => void fetchBootstrap()}
          onOpenEstimate={(est) => {
            setViewedEstimate(est);
            setViewedCacheSource('postgres');
          }}
        />
      )}
    </>
  );
}
