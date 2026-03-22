import notifier from 'node-notifier';
import type { Grade } from '../renderer/types/stock';
import { getDb, DEFAULT_ACCOUNT_ID } from './db';
import { executor, getRealtimePriceMain } from './paperTrading';

const GRADE_ORDER: Record<string, number> = { A: 5, B: 4, C: 3, D: 2, E: 1 };

function gradeNum(g: string): number { return GRADE_ORDER[g] ?? 0; }

function notify(title: string, message: string) {
  try {
    notifier.notify({ title, message, appID: 'StockLens', wait: false });
  } catch { /* ignore */ }
}

class RiskManager {
  private intervalId: ReturnType<typeof setInterval> | null = null;

  startMonitoring(accountId = DEFAULT_ACCOUNT_ID): void {
    if (this.intervalId) return;

    this.intervalId = setInterval(async () => {
      try {
        const db   = getDb();
        const rows = db.prepare(
          'SELECT ticker, company_name, quantity, avg_price FROM positions WHERE account_id = ?'
        ).all(accountId) as { ticker: string; company_name: string; quantity: number; avg_price: number }[];

        for (const pos of rows) {
          const cfg = db.prepare(
            'SELECT stop_loss_pct, take_profit_pct FROM risk_configs WHERE account_id = ? AND ticker = ?'
          ).get(accountId, pos.ticker) as { stop_loss_pct: number; take_profit_pct: number } | undefined;

          if (!cfg) continue;

          const currentPrice = await getRealtimePriceMain(pos.ticker);
          if (currentPrice <= 0) continue;

          const pnlRate = (currentPrice - pos.avg_price) / pos.avg_price * 100;

          if (pnlRate <= cfg.stop_loss_pct) {
            await executor.sellMarket(pos.ticker, pos.quantity, pos.company_name, '손절');
            notify(
              `StockLens — ${pos.company_name} 손절 청산`,
              `${pnlRate.toFixed(2)}% 손절 기준 도달 — 전량 매도 체결`
            );
          } else if (pnlRate >= cfg.take_profit_pct) {
            await executor.sellMarket(pos.ticker, pos.quantity, pos.company_name, '익절');
            notify(
              `StockLens — ${pos.company_name} 익절 청산`,
              `+${pnlRate.toFixed(2)}% 익절 기준 도달 — 전량 매도 체결`
            );
          }
        }
      } catch (e) {
        console.error('[RiskManager] 모니터링 오류:', e);
      }
    }, 60_000);
  }

  stopMonitoring(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  async checkSignalAutoTrade(
    ticker: string,
    grade: Grade,
    companyName: string,
    accountId = DEFAULT_ACCOUNT_ID
  ): Promise<void> {
    try {
      const db  = getDb();
      const cfg = db.prepare(
        'SELECT * FROM risk_configs WHERE account_id = ? AND ticker = ?'
      ).get(accountId, ticker) as {
        auto_trade_on_signal: number;
        auto_trade_grade: string;
        max_position_ratio: number;
      } | undefined;

      if (!cfg || !cfg.auto_trade_on_signal) return;
      if (gradeNum(grade) < gradeNum(cfg.auto_trade_grade)) return;

      const cashBalance = await executor.getBalance();
      const investAmount = cashBalance * (cfg.max_position_ratio / 100);
      if (investAmount < 1000) return;

      await executor.buyMarket(ticker, investAmount, companyName, grade);
      notify(
        `StockLens — ${companyName} 신호 자동 매수`,
        `${grade}등급 신호 감지 — ${investAmount.toLocaleString()}원 자동 매수 체결`
      );
    } catch (e) {
      console.error('[RiskManager] 자동 매수 오류:', e);
    }
  }
}

export const riskManager = new RiskManager();
