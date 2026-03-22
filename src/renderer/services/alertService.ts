import { useAppStore } from '../store/useAppStore';

// 등급 순서 (높을수록 좋음)
const GRADE_ORDER: Record<string, number> = { A: 5, B: 4, C: 3, D: 2, E: 1 };

// localStorage 키
const HISTORY_KEY = 'stocklens_grade_history';

function loadHistory(): Record<string, string> {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch { return {}; }
}

function saveHistory(history: Record<string, string>) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

function shouldAlert(newGrade: string, prevGrade: string, minGrade: string): boolean {
  const newOrder  = GRADE_ORDER[newGrade]  ?? 0;
  const minOrder  = GRADE_ORDER[minGrade]  ?? 0;
  const prevOrder = GRADE_ORDER[prevGrade] ?? 0;
  // 등급이 변화했고, 새 등급이 최소 알림 등급 이상일 때만 알림
  return newGrade !== prevGrade && newOrder >= minOrder && newOrder !== prevOrder;
}

class AlertService {
  private intervalId: ReturnType<typeof setInterval> | null = null;

  start() {
    if (this.intervalId) return;

    this.intervalId = setInterval(async () => {
      const store = useAppStore.getState();
      const { watchlistItems, settings } = store;

      const history = loadHistory();
      let changed = false;

      for (const item of watchlistItems) {
        if (!item.alertEnabled) continue;
        if (!item.grade) continue;

        const prev = history[item.ticker] ?? '';
        if (shouldAlert(item.grade, prev, settings.minAlertGrade)) {
          await this.sendNotification(
            item.ticker,
            item.companyName || item.ticker,
            prev || '?',
            item.grade,
          );
        }
        if (item.grade !== prev) {
          history[item.ticker] = item.grade;
          changed = true;
        }
      }

      if (changed) saveHistory(history);
    }, 60 * 1000); // 1분마다 체크
  }

  async sendNotification(
    _ticker: string,
    companyName: string,
    prevGrade: string,
    newGrade: string,
  ) {
    const title = `StockLens — ${companyName} 신호 변화`;
    const body  = `${prevGrade} → ${newGrade} 등급으로 변경되었습니다.`;
    try {
      await window.ipcRenderer.invoke('send-notification', title, body);
    } catch (e) {
      console.error('[alertService] 알림 발송 오류:', e);
    }
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}

export const alertService = new AlertService();
