import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import type { IndicatorResult, FinalPrediction } from '../types/stock';

export function useIndicators() {
  const candleData     = useAppStore(s => s.candleData);
  const selectedTicker = useAppStore(s => s.selectedTicker);
  const companyName    = useAppStore(s => s.selectedCompanyName);
  const setIndicators  = useAppStore(s => s.setIndicators);
  const setPrediction  = useAppStore(s => s.setPrediction);

  useEffect(() => {
    if (candleData.length === 0) return;

    (async () => {
      try {
        const [indicators, newsScore]: [IndicatorResult[], number] = await Promise.all([
          window.ipcRenderer.invoke('calculate-indicators', candleData),
          selectedTicker
            ? window.ipcRenderer.invoke('fetch-news-score', selectedTicker, companyName || selectedTicker)
            : Promise.resolve(0),
        ]);
        setIndicators(indicators);

        const prediction: FinalPrediction = await window.ipcRenderer.invoke(
          'calculate-final-score', indicators, newsScore ?? 0
        );
        setPrediction(prediction);

        if (selectedTicker && prediction.grade) {
          window.ipcRenderer.invoke(
            'check-signal-auto-trade', selectedTicker, prediction.grade, companyName || selectedTicker
          ).catch(() => {/* ignore */});
        }
      } catch (e) {
        console.error('[useIndicators] IPC 오류:', e);
      }
    })();
  }, [candleData]);
}
