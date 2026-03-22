import { useState, useEffect, useRef, Component, type ErrorInfo, type ReactNode } from 'react';
import { MemoryRouter as Router, Routes, Route, NavLink, useNavigate } from 'react-router-dom';
import './renderer/styles/theme.css';
import './App.css';
import { useAppStore } from './renderer/store/useAppStore';
import { alertService } from './renderer/services/alertService';

// ── ErrorBoundary ────────────────────────────────────────────────────────────
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#787B86', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 32 }}>⚠</span>
          <span>앱 로딩 오류가 발생했습니다. 재시작해주세요.</span>
          <span style={{ fontSize: 11, color: '#363A45' }}>{this.state.error.message.slice(0, 80)}</span>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── Screen imports ───────────────────────────────────────────────────────────
import MainDashboard  from './renderer/screens/MainDashboard';
import ChartDetail    from './renderer/screens/ChartDetail';
import IndicatorPanel from './renderer/screens/IndicatorPanel';
import NewsAnalysis   from './renderer/screens/NewsAnalysis';
import PredictionResult from './renderer/screens/PredictionResult';
import Watchlist      from './renderer/screens/Watchlist';
import Settings       from './renderer/screens/Settings';
import PaperDashboard  from './renderer/screens/PaperDashboard';
import OrderScreen     from './renderer/screens/OrderScreen';
import TradeHistory    from './renderer/screens/TradeHistory';
import ProfitAnalysis  from './renderer/screens/ProfitAnalysis';
import MarketOverview  from './renderer/screens/MarketOverview';

// ── Types ────────────────────────────────────────────────────────────────────
interface StockItem { ticker: string; name: string; }

// ── Nav items ────────────────────────────────────────────────────────────────
const navItems = [
  { path: '/',           icon: '⊞', label: '대시보드' },
  { path: '/market',     icon: '🌐', label: '시장 종합' },
  { path: '/chart',      icon: '📈', label: '차트' },
  { path: '/indicators', icon: '📊', label: '지표' },
  { path: '/news',       icon: '📰', label: '뉴스' },
  { path: '/prediction', icon: '🎯', label: '예측' },
  { path: '/watchlist',  icon: '★',  label: '관심종목' },
  { path: '/paper',      icon: '💼', label: '모의투자' },
  { path: '/order',      icon: '🛒', label: '주문' },
  { path: '/history',    icon: '📋', label: '거래내역' },
  { path: '/profit',     icon: '💹', label: '수익분석' },
  { path: '/settings',   icon: '⚙',  label: '설정' },
];

// ── SearchBar ────────────────────────────────────────────────────────────────
interface SearchBarProps {
  onSelect: (ticker: string, name: string) => void;
  favorites: StockItem[];
  recentSearches: StockItem[];
  isFavorited: boolean;
  onFavoriteToggle: () => void;
  selectedTicker: string | null;
}

function SearchBar({ onSelect, favorites, recentSearches, isFavorited, onFavoriteToggle, selectedTicker }: SearchBarProps) {
  const [input, setInput]             = useState('');
  const [suggestions, setSuggestions] = useState<StockItem[]>([]);
  const [showDrop, setShowDrop]       = useState(false);
  const [focused, setFocused]         = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setSelectedTicker      = useAppStore(s => s.setSelectedTicker);
  const setSelectedCompanyName = useAppStore(s => s.setSelectedCompanyName);
  const navigate = useNavigate();

  const showQuickDrop = focused && !input.trim();
  const showSugDrop   = showDrop && suggestions.length > 0 && !!input.trim();

  function selectStock(ticker: string, name: string) {
    setSelectedTicker(ticker);
    setSelectedCompanyName(name);
    setInput(name || ticker);
    setSuggestions([]);
    setShowDrop(false);
    setFocused(false);
    onSelect(ticker, name);
    navigate('/chart');
  }

  function handleConfirm() {
    const t = input.trim().toUpperCase();
    if (!t) return;
    if (/^\d{6}$/.test(t)) {
      setSelectedTicker(t);
      setSelectedCompanyName('');
      onSelect(t, '');
      navigate('/chart');
      return;
    }
    if (suggestions.length > 0) selectStock(suggestions[0].ticker, suggestions[0].name);
  }

  function handleChange(val: string) {
    setInput(val);
    if (!val.trim()) { setSuggestions([]); setShowDrop(false); return; }
    if (/^\d+$/.test(val.trim())) { setSuggestions([]); setShowDrop(false); return; }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const results: StockItem[] =
          await window.ipcRenderer.invoke('search-stock', val.trim()) ?? [];
        setSuggestions(results);
        setShowDrop(results.length > 0);
      } catch { setSuggestions([]); }
    }, 300);
  }

  const dropStyle: React.CSSProperties = {
    position: 'absolute', top: '100%', left: 0, zIndex: 2000,
    background: '#1E222D', border: '1px solid #363A45',
    borderRadius: '0 0 6px 6px', boxShadow: '0 6px 16px rgba(0,0,0,0.5)',
  };

  return (
    <div className="topbar-search" style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      {/* 즐겨찾기 토글 버튼 */}
      <button
        onMouseDown={e => { e.preventDefault(); onFavoriteToggle(); }}
        disabled={!selectedTicker}
        title={isFavorited ? '즐겨찾기 해제' : '즐겨찾기 추가'}
        style={{
          background: 'none', border: 'none', padding: '0 6px 0 2px',
          fontSize: 18, lineHeight: 1, flexShrink: 0,
          cursor: selectedTicker ? 'pointer' : 'default',
          color: isFavorited ? '#F0B429' : '#555B6E',
          opacity: selectedTicker ? 1 : 0.35,
          transition: 'color 0.15s',
        }}
      >
        {isFavorited ? '★' : '☆'}
      </button>

      <input
        type="text"
        placeholder="종목코드 또는 기업명 (예: 삼성전자, 005930)"
        value={input}
        onChange={e => handleChange(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && handleConfirm()}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => { setShowDrop(false); setFocused(false); }, 150)}
      />

      {/* 자동완성 드롭다운 (입력 중) */}
      {showSugDrop && (
        <div style={{ ...dropStyle, right: 0 }}>
          {suggestions.map(s => (
            <div
              key={s.ticker}
              onMouseDown={() => selectStock(s.ticker, s.name)}
              style={{
                padding: '9px 14px', cursor: 'pointer', fontSize: 13,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                borderBottom: '1px solid #2A2E39',
              }}
              onMouseOver={e => (e.currentTarget.style.background = '#2A2E39')}
              onMouseOut={e => (e.currentTarget.style.background = 'transparent')}
            >
              <span style={{ color: '#D1D4DC' }}>{s.name}</span>
              <span style={{ color: '#787B86', fontSize: 11 }}>{s.ticker}</span>
            </div>
          ))}
        </div>
      )}

      {/* 즐겨찾기 + 최근검색 드롭다운 (포커스 + 빈 입력) */}
      {showQuickDrop && (
        <div style={{ ...dropStyle, right: 0, display: 'flex', minWidth: 360 }}>
          {/* 즐겨찾기 */}
          <div style={{ flex: 1, borderRight: '1px solid #363A45' }}>
            <div style={{ padding: '7px 12px 4px', fontSize: 10, color: '#787B86', fontWeight: 600 }}>★ 즐겨찾기</div>
            {favorites.length === 0
              ? <div style={{ padding: '8px 12px 10px', fontSize: 12, color: '#555B6E' }}>☆ 버튼으로 추가하세요</div>
              : favorites.map(f => (
                <div
                  key={f.ticker}
                  onMouseDown={() => selectStock(f.ticker, f.name)}
                  style={{
                    padding: '8px 12px', cursor: 'pointer', fontSize: 13,
                    color: selectedTicker === f.ticker ? '#F0B429' : '#C8960C',
                    borderBottom: '1px solid #2A2E39',
                  }}
                  onMouseOver={e => (e.currentTarget.style.background = '#2A2E39')}
                  onMouseOut={e => (e.currentTarget.style.background = 'transparent')}
                >
                  {f.name || f.ticker}
                  <span style={{ color: '#787B86', fontSize: 10, marginLeft: 6 }}>{f.ticker}</span>
                </div>
              ))
            }
          </div>

          {/* 최근 검색 */}
          <div style={{ flex: 1 }}>
            <div style={{ padding: '7px 12px 4px', fontSize: 10, color: '#787B86', fontWeight: 600 }}>최근 검색</div>
            {recentSearches.length === 0
              ? <div style={{ padding: '8px 12px 10px', fontSize: 12, color: '#555B6E' }}>검색 기록이 없습니다</div>
              : recentSearches.map(r => (
                <div
                  key={r.ticker}
                  onMouseDown={() => selectStock(r.ticker, r.name)}
                  style={{
                    padding: '8px 12px', cursor: 'pointer', fontSize: 13,
                    color: selectedTicker === r.ticker ? '#2962FF' : '#D1D4DC',
                    borderBottom: '1px solid #2A2E39',
                  }}
                  onMouseOver={e => (e.currentTarget.style.background = '#2A2E39')}
                  onMouseOut={e => (e.currentTarget.style.background = 'transparent')}
                >
                  {r.name || r.ticker}
                  <span style={{ color: '#787B86', fontSize: 10, marginLeft: 6 }}>{r.ticker}</span>
                </div>
              ))
            }
          </div>
        </div>
      )}
    </div>
  );
}

// ── AppContent (Router 내부 — useNavigate 사용 가능) ─────────────────────────
function AppContent() {
  const [lastUpdated, setLastUpdated]       = useState(new Date());
  const [favorites, setFavorites]           = useState<StockItem[]>([]);
  const [recentSearches, setRecentSearches] = useState<StockItem[]>([]);

  const selectedTicker      = useAppStore(s => s.selectedTicker);
  const selectedCompanyName = useAppStore(s => s.selectedCompanyName);

  // 앱 시작 시 저장된 즐겨찾기 & 최근 검색 불러오기
  useEffect(() => {
    Promise.all([
      window.ipcRenderer.invoke('get-setting', 'quickbar_favorites'),
      window.ipcRenderer.invoke('get-setting', 'quickbar_recent'),
    ]).then(([favs, recent]) => {
      if (Array.isArray(favs))    setFavorites(favs);
      if (Array.isArray(recent))  setRecentSearches(recent);
    });
    const timer = setInterval(() => setLastUpdated(new Date()), 60000);
    alertService.start();
    return () => { clearInterval(timer); alertService.stop(); };
  }, []);

  // 검색/선택 시 최근 검색에 추가 (즐겨찾기 종목은 제외)
  function handleSelect(ticker: string, name: string) {
    const isFav = favorites.some(f => f.ticker === ticker);
    if (isFav) return;
    setRecentSearches(prev => {
      const filtered = prev.filter(r => r.ticker !== ticker);
      const next = [{ ticker, name }, ...filtered].slice(0, 10);
      window.ipcRenderer.invoke('set-setting', 'quickbar_recent', next);
      return next;
    });
  }

  // 즐겨찾기 토글
  function toggleFavorite() {
    if (!selectedTicker) return;
    const ticker = selectedTicker;
    const name   = selectedCompanyName || ticker;
    const isFav  = favorites.some(f => f.ticker === ticker);

    if (isFav) {
      const next = favorites.filter(f => f.ticker !== ticker);
      setFavorites(next);
      window.ipcRenderer.invoke('set-setting', 'quickbar_favorites', next);
    } else {
      const next = [...favorites, { ticker, name }];
      setFavorites(next);
      window.ipcRenderer.invoke('set-setting', 'quickbar_favorites', next);
      // 즐겨찾기 추가 시 최근 검색에서 제거
      setRecentSearches(prev => {
        const filtered = prev.filter(r => r.ticker !== ticker);
        window.ipcRenderer.invoke('set-setting', 'quickbar_recent', filtered);
        return filtered;
      });
    }
  }

  const isFavorited = !!selectedTicker && favorites.some(f => f.ticker === selectedTicker);

  return (
    <div className="app-layout">

      {/* 상단 네비게이션 바 */}
      <header className="topbar">
        <div className="topbar-logo">StockLens</div>

        <SearchBar
          onSelect={handleSelect}
          favorites={favorites}
          recentSearches={recentSearches}
          isFavorited={isFavorited}
          onFavoriteToggle={toggleFavorite}
          selectedTicker={selectedTicker}
        />

        <div className="topbar-price">
          {selectedTicker
            ? selectedCompanyName
              ? `${selectedCompanyName} (${selectedTicker})`
              : selectedTicker
            : '종목을 선택하세요'}
        </div>
      </header>

      <div className="app-body">
        {/* 좌측 사이드바 */}
        <nav className="sidebar">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `sidebar-item${isActive ? ' active' : ''}`}
              title={item.label}
            >
              <span className="sidebar-icon">{item.icon}</span>
              <span className="sidebar-label">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        {/* 메인 영역 */}
        <main className="main-content">
          <Routes>
            <Route path="/"           element={<MainDashboard />} />
            <Route path="/market"     element={<MarketOverview />} />
            <Route path="/chart"      element={<ChartDetail />} />
            <Route path="/indicators" element={<IndicatorPanel />} />
            <Route path="/news"       element={<NewsAnalysis />} />
            <Route path="/prediction" element={<PredictionResult />} />
            <Route path="/watchlist"  element={<Watchlist />} />
            <Route path="/paper"      element={<PaperDashboard />} />
            <Route path="/order"      element={<OrderScreen />} />
            <Route path="/history"    element={<TradeHistory />} />
            <Route path="/profit"     element={<ProfitAnalysis />} />
            <Route path="/settings"   element={<Settings />} />
          </Routes>
        </main>
      </div>

      {/* 하단 상태바 */}
      <footer className="statusbar">
        <span>마지막 갱신: {lastUpdated.toLocaleTimeString('ko-KR')}</span>
        <span className="status-connected">● 연결됨</span>
      </footer>
    </div>
  );
}

// ── 최상위 컴포넌트 ──────────────────────────────────────────────────────────
function AppWithBoundary() {
  return (
    <ErrorBoundary>
      <Router>
        <AppContent />
      </Router>
    </ErrorBoundary>
  );
}

export default AppWithBoundary;
