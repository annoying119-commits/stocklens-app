import { useState, useEffect, useRef } from 'react';
import {
  getDailyCandles,
  getRealtimePrice,
} from '../services/kisApi';
import { useAppStore } from '../store/useAppStore';
import type { CandleData } from '../types/stock';

// ── 1분 in-memory 캐시 ────────────────────────────────────────────────────
const cache = new Map<string, { data: CandleData[]; fetchedAt: number }>();
const CACHE_TTL = 60_000;

// ── 장 시간 판단 (KST 09:00 ~ 15:30) ─────────────────────────────────────
function isMarketOpen(): boolean {
  const kst = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' })
  );
  const day = kst.getDay();
  if (day === 0 || day === 6) return false;
  const mins = kst.getHours() * 60 + kst.getMinutes();
  return mins >= 9 * 60 && mins <= 15 * 60 + 30;
}

// ── 훅 ───────────────────────────────────────────────────────────────────
export function useStockData(
  ticker: string | null,
  period: '1D' | '1W' | '1M' | '3M' | '1Y'
) {
  const [candles, setCandles]           = useState<CandleData[]>([]);
  const [currentPrice, setCurrentPrice] = useState<number>(0);
  const [prevClose, setPrevClose]       = useState<number>(0);
  const [isLoading, setIsLoading]       = useState(false);
  const [error, setError]               = useState<string | null>(null);
  const [lastUpdated, setLastUpdated]   = useState<Date | null>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const setCandleData = useAppStore(s => s.setCandleData);
  const setIsLoadingStore = useAppStore(s => s.setIsLoading);

  async function fetchData(force = false) {
    if (!ticker) return;

    const key = `${ticker}_${period}`;
    if (!force) {
      const hit = cache.get(key);
      if (hit && Date.now() - hit.fetchedAt < CACHE_TTL) {
        setCandles(hit.data);
        setCandleData(hit.data);
        return;
      }
    }

    setIsLoading(true);
    setIsLoadingStore(true);
    setError(null);

    try {
      const [apiCandles, price] = await Promise.all([
        getDailyCandles(ticker, period),
        getRealtimePrice(ticker),
      ]);

      // KIS 실패 시 Yahoo Finance 폴백, 그래도 없으면 모의 데이터
      let data = apiCandles;
      let realPrice = price;

      if (data.length === 0) {
        data = await window.ipcRenderer.invoke('fetch-yahoo-candles', ticker, period) ?? [];
      }
      if (realPrice <= 0) {
        realPrice = await window.ipcRenderer.invoke('fetch-yahoo-price', ticker) ?? 0;
      }
      // 모의 데이터 폴백 제거 — 실제 데이터 없으면 빈 상태 유지
      if (data.length === 0) {
        console.warn('[useStockData] 실제 데이터 없음:', ticker);
      }

      cache.set(key, { data, fetchedAt: Date.now() });
      setCandles(data);
      setCandleData(data);

      if (realPrice > 0) {
        setCurrentPrice(realPrice);
      } else if (data.length > 0) {
        setCurrentPrice(data[data.length - 1].close);
      }

      if (data.length >= 2) {
        setPrevClose(data[data.length - 2].close);
      }

      setLastUpdated(new Date());
      console.log(
        `[useStockData] ${ticker} (${period}) ${data.length}개 캔들 로드`,
        apiCandles.length === 0 ? '(모의 데이터)' : ''
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : '데이터 로드 실패');
    } finally {
      setIsLoading(false);
      setIsLoadingStore(false);
    }
  }

  useEffect(() => {
    if (!ticker) return;

    fetchData(true);

    // 장 중에는 30초마다 자동 갱신
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      if (isMarketOpen()) {
        fetchData();
        console.log(`[useStockData] 30초 자동 갱신: ${ticker}`);
      }
    }, 30_000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [ticker, period]);

  const change     = currentPrice - prevClose;
  const changePct  = prevClose > 0 ? (change / prevClose) * 100 : 0;

  return { candles, currentPrice, prevClose, change, changePct, isLoading, error, lastUpdated };
}
