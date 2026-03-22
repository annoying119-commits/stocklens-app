import { create } from 'zustand';
import type { CandleData, IndicatorResult, FinalPrediction, NewsItem } from '../types/stock';
import type { PaperAccount } from '../types/trading';

export interface WatchlistItem {
  ticker:      string;
  companyName: string;
  currentPrice: number;
  changeRate:   number;
  grade:        string | null;
  lastUpdated:  string | null;   // ISO 문자열
  alertEnabled: boolean;
}

export interface AppSettings {
  kisAppKey:        string;
  kisAppSecret:     string;
  claudeApiKey:     string;
  naverClientId:    string;
  naverClientSecret: string;
  techWeight:       number;   // 0~100
  newsWeight:       number;   // 0~100 (합계 100)
  refreshSec:       number;   // 30 | 60 | 300
  minAlertGrade:    string;   // 'A' | 'B' | 'C'
}

const DEFAULT_SETTINGS: AppSettings = {
  kisAppKey:        '',
  kisAppSecret:     '',
  claudeApiKey:     '',
  naverClientId:    '',
  naverClientSecret: '',
  techWeight:       60,
  newsWeight:       40,
  refreshSec:       60,
  minAlertGrade:    'B',
};

interface AppState {
  selectedTicker:      string | null;
  selectedCompanyName: string;
  candleData:          CandleData[];
  indicators:          IndicatorResult[];
  prediction:          FinalPrediction | null;
  newsItems:           NewsItem[];
  watchlist:           string[];           // ticker 코드 배열 (하위 호환)
  watchlistItems:      WatchlistItem[];    // 상세 정보
  isLoading:           boolean;
  activeAccount:       PaperAccount | null;
  settings:            AppSettings;

  setSelectedTicker:       (ticker: string | null) => void;
  setSelectedCompanyName:  (name: string) => void;
  setCandleData:      (data: CandleData[]) => void;
  setIndicators:      (indicators: IndicatorResult[]) => void;
  setPrediction:      (prediction: FinalPrediction | null) => void;
  setNewsItems:       (items: NewsItem[]) => void;
  setWatchlist:       (tickers: string[]) => void;
  addToWatchlist:     (item: WatchlistItem) => void;
  removeFromWatchlist:(ticker: string) => void;
  updateWatchlistItem:(ticker: string, patch: Partial<WatchlistItem>) => void;
  setIsLoading:       (loading: boolean) => void;
  setActiveAccount:   (account: PaperAccount | null) => void;
  setSettings:        (settings: Partial<AppSettings>) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  selectedTicker:      null,
  selectedCompanyName: '',
  candleData:          [],
  indicators:     [],
  prediction:     null,
  newsItems:      [],
  watchlist:      [],
  watchlistItems: [],
  isLoading:      false,
  activeAccount:  null,
  settings:       DEFAULT_SETTINGS,

  setSelectedTicker:       (ticker) => set({ selectedTicker: ticker }),
  setSelectedCompanyName:  (name)   => set({ selectedCompanyName: name }),
  setCandleData:      (data)       => set({ candleData: data }),
  setIndicators:      (indicators) => set({ indicators }),
  setPrediction:      (prediction) => set({ prediction }),
  setNewsItems:       (items)      => set({ newsItems: items }),
  setWatchlist:       (tickers)    => set({ watchlist: tickers }),

  addToWatchlist: (item) => {
    const { watchlistItems, watchlist } = get();
    if (watchlist.includes(item.ticker)) return;
    set({
      watchlist:      [...watchlist, item.ticker],
      watchlistItems: [...watchlistItems, item],
    });
  },

  removeFromWatchlist: (ticker) => {
    const { watchlist, watchlistItems } = get();
    set({
      watchlist:      watchlist.filter(t => t !== ticker),
      watchlistItems: watchlistItems.filter(w => w.ticker !== ticker),
    });
  },

  updateWatchlistItem: (ticker, patch) => {
    const { watchlistItems } = get();
    set({
      watchlistItems: watchlistItems.map(w =>
        w.ticker === ticker ? { ...w, ...patch } : w
      ),
    });
  },

  setIsLoading:   (loading)  => set({ isLoading: loading }),
  setActiveAccount: (account) => set({ activeAccount: account }),
  setSettings:    (s)        => set(prev => ({ settings: { ...prev.settings, ...s } })),
}));
