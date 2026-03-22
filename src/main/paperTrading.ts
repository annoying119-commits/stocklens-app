import axios from 'axios';
import Store from 'electron-store';
import type { Order, Position } from '../renderer/types/trading';
import { getDb, DEFAULT_ACCOUNT_ID } from './db';

const store = new Store() as InstanceType<typeof Store> & {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
};

// ── KIS 현재가 조회 (메인 프로세스용) ─────────────────────────────────────
const KIS_BASE = 'https://openapi.koreainvestment.com:9443';

async function getKisToken(): Promise<string | null> {
  const cached = store.get('kis_token') as string | undefined;
  const expiry  = store.get('kis_token_expiry') as number | undefined;
  if (cached && expiry && Date.now() < expiry) return cached;

  const key    = store.get('kisAppKey')    as string | undefined;
  const secret = store.get('kisAppSecret') as string | undefined;
  if (!key || !secret) return null;

  const res = await axios.post(`${KIS_BASE}/oauth2/tokenP`, {
    grant_type: 'client_credentials',
    appkey: key,
    appsecret: secret,
  });
  const token = res.data.access_token as string;
  store.set('kis_token',        token);
  store.set('kis_token_expiry', Date.now() + 23 * 3600 * 1000);
  return token;
}

export async function getRealtimePriceMain(ticker: string): Promise<number> {
  try {
    const token = await getKisToken();
    if (!token) return 0;
    const key    = store.get('kisAppKey')    as string;
    const secret = store.get('kisAppSecret') as string;
    const res = await axios.get(
      `${KIS_BASE}/uapi/domestic-stock/v1/quotations/inquire-price`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          appkey: key, appsecret: secret,
          tr_id: 'FHKST01010100',
        },
        params: { fid_cond_mrkt_div_code: 'J', fid_input_iscd: ticker },
      }
    );
    return Number(res.data?.output?.stck_prpr ?? 0);
  } catch {
    return 0;
  }
}

// ── 유틸 ────────────────────────────────────────────────────────────────
function makeId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ── PaperOrderExecutor ────────────────────────────────────────────────────
export class PaperOrderExecutor {
  private accountId = DEFAULT_ACCOUNT_ID;

  async buyMarket(
    ticker: string,
    amount: number,
    companyName = ticker,
    triggeredBySignal?: string
  ): Promise<Order> {
    const db = getDb();

    const currentPrice = await getRealtimePriceMain(ticker);
    if (currentPrice <= 0) throw new Error(`${ticker} 현재가를 가져올 수 없습니다.`);

    const quantity   = Math.floor(amount / currentPrice);
    if (quantity <= 0) throw new Error('매수 수량이 0입니다.');

    const realAmount = quantity * currentPrice;
    const commission = realAmount * 0.00015;
    const totalCost  = realAmount + commission;

    const acc = db.prepare('SELECT cash_balance FROM paper_accounts WHERE id = ?').get(this.accountId) as { cash_balance: number };
    if (!acc || acc.cash_balance < totalCost) throw new Error('가용 현금이 부족합니다.');

    // 포지션 업데이트 (평균 단가 재계산)
    const pos = db.prepare('SELECT quantity, avg_price FROM positions WHERE account_id = ? AND ticker = ?')
      .get(this.accountId, ticker) as { quantity: number; avg_price: number } | undefined;

    if (pos) {
      const newQty      = pos.quantity + quantity;
      const newAvgPrice = (pos.quantity * pos.avg_price + quantity * currentPrice) / newQty;
      db.prepare('UPDATE positions SET quantity = ?, avg_price = ? WHERE account_id = ? AND ticker = ?')
        .run(newQty, newAvgPrice, this.accountId, ticker);
    } else {
      db.prepare('INSERT INTO positions (account_id, ticker, company_name, quantity, avg_price) VALUES (?, ?, ?, ?, ?)')
        .run(this.accountId, ticker, companyName, quantity, currentPrice);
    }

    // 잔고 차감
    db.prepare('UPDATE paper_accounts SET cash_balance = cash_balance - ? WHERE id = ?')
      .run(totalCost, this.accountId);

    const order: Order = {
      id: makeId(),
      accountId: this.accountId,
      ticker,
      type: 'BUY',
      quantity,
      price: currentPrice,
      amount: realAmount,
      commission,
      tax: 0,
      status: 'FILLED',
      triggeredBySignal: triggeredBySignal as Order['triggeredBySignal'],
      executedAt: new Date(),
    };

    db.prepare(`INSERT INTO orders
      (id, account_id, ticker, company_name, type, quantity, price, amount, commission, tax, realized_pnl, status, triggered_by_signal, executed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(order.id, this.accountId, ticker, companyName, 'BUY',
        quantity, currentPrice, realAmount, commission, 0, -commission,
        'FILLED', triggeredBySignal ?? null, order.executedAt.getTime());

    return order;
  }

  async sellMarket(
    ticker: string,
    quantity: number,
    _companyName = ticker,
    triggeredBySignal?: string
  ): Promise<Order> {
    const db = getDb();

    const pos = db.prepare('SELECT quantity, avg_price, company_name FROM positions WHERE account_id = ? AND ticker = ?')
      .get(this.accountId, ticker) as { quantity: number; avg_price: number; company_name: string } | undefined;
    if (!pos || pos.quantity < quantity) throw new Error('보유 수량이 부족합니다.');

    const currentPrice = await getRealtimePriceMain(ticker);
    if (currentPrice <= 0) throw new Error(`${ticker} 현재가를 가져올 수 없습니다.`);

    const amount     = currentPrice * quantity;
    const commission = amount * 0.00015;
    const tax        = amount * 0.0018;
    const net        = amount - commission - tax;
    const realizedPnl = (currentPrice - pos.avg_price) * quantity - commission - tax;

    // 포지션 업데이트
    const remaining = pos.quantity - quantity;
    if (remaining <= 0) {
      db.prepare('DELETE FROM positions WHERE account_id = ? AND ticker = ?').run(this.accountId, ticker);
    } else {
      db.prepare('UPDATE positions SET quantity = ? WHERE account_id = ? AND ticker = ?').run(remaining, this.accountId, ticker);
    }

    // 잔고 증가
    db.prepare('UPDATE paper_accounts SET cash_balance = cash_balance + ? WHERE id = ?').run(net, this.accountId);

    const order: Order = {
      id: makeId(),
      accountId: this.accountId,
      ticker,
      type: 'SELL',
      quantity,
      price: currentPrice,
      amount,
      commission,
      tax,
      status: 'FILLED',
      triggeredBySignal: triggeredBySignal as Order['triggeredBySignal'],
      executedAt: new Date(),
    };

    db.prepare(`INSERT INTO orders
      (id, account_id, ticker, company_name, type, quantity, price, amount, commission, tax, realized_pnl, status, triggered_by_signal, executed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(order.id, this.accountId, pos.company_name, 'SELL',
        quantity, currentPrice, amount, commission, tax, realizedPnl,
        'FILLED', triggeredBySignal ?? null, order.executedAt.getTime());

    return order;
  }

  async getBalance(): Promise<number> {
    const db  = getDb();
    const acc = db.prepare('SELECT cash_balance FROM paper_accounts WHERE id = ?').get(this.accountId) as { cash_balance: number } | undefined;
    return acc?.cash_balance ?? 0;
  }

  async getPositions(): Promise<Position[]> {
    const db   = getDb();
    const rows = db.prepare('SELECT * FROM positions WHERE account_id = ?').all(this.accountId) as {
      ticker: string; company_name: string; quantity: number; avg_price: number;
    }[];

    return Promise.all(rows.map(async (r) => {
      const currentPrice     = (await getRealtimePriceMain(r.ticker)) || r.avg_price;
      const unrealizedPnL    = (currentPrice - r.avg_price) * r.quantity;
      const unrealizedPnLRate = r.avg_price > 0 ? (currentPrice - r.avg_price) / r.avg_price * 100 : 0;
      return {
        accountId:       this.accountId,
        ticker:          r.ticker,
        companyName:     r.company_name,
        quantity:        r.quantity,
        avgPrice:        r.avg_price,
        currentPrice,
        unrealizedPnL,
        unrealizedPnLRate,
      };
    }));
  }

  getAccount() {
    const db  = getDb();
    const acc = db.prepare('SELECT * FROM paper_accounts WHERE id = ?').get(this.accountId) as {
      id: string; name: string; initial_balance: number; cash_balance: number; created_at: number;
    } | undefined;
    return acc ? {
      id: acc.id,
      name: acc.name,
      initialBalance: acc.initial_balance,
      cashBalance:    acc.cash_balance,
      createdAt:      new Date(acc.created_at),
    } : null;
  }

  getOrders(filter?: { period?: string; ticker?: string; type?: string }) {
    const db = getDb();
    let sql  = 'SELECT * FROM orders WHERE account_id = ?';
    const params: unknown[] = [this.accountId];

    if (filter?.period && filter.period !== '전체') {
      const days = filter.period === '오늘' ? 1 : filter.period === '1주' ? 7 : 30;
      params.push(Date.now() - days * 86400_000);
      sql += ' AND executed_at >= ?';
    }
    if (filter?.ticker) {
      params.push(`%${filter.ticker}%`);
      sql += ' AND (ticker LIKE ? OR company_name LIKE ?)';
      params.push(`%${filter.ticker}%`);
    }
    if (filter?.type && filter.type !== '전체') {
      params.push(filter.type);
      sql += ' AND type = ?';
    }
    sql += ' ORDER BY executed_at DESC';

    return (db.prepare(sql).all(...params) as {
      id: string; account_id: string; ticker: string; company_name: string;
      type: string; quantity: number; price: number; amount: number;
      commission: number; tax: number; realized_pnl: number;
      status: string; triggered_by_signal: string | null; executed_at: number;
    }[]).map(r => ({
      id:               r.id,
      accountId:        r.account_id,
      ticker:           r.ticker,
      companyName:      r.company_name,
      type:             r.type,
      quantity:         r.quantity,
      price:            r.price,
      amount:           r.amount,
      commission:       r.commission,
      tax:              r.tax,
      realizedPnl:      r.realized_pnl,
      status:           r.status,
      triggeredBySignal: r.triggered_by_signal,
      executedAt:       r.executed_at,
    }));
  }

  resetAccount() {
    const db = getDb();
    db.prepare('DELETE FROM positions WHERE account_id = ?').run(this.accountId);
    db.prepare('DELETE FROM orders WHERE account_id = ?').run(this.accountId);
    db.prepare('UPDATE paper_accounts SET cash_balance = initial_balance WHERE id = ?').run(this.accountId);
  }
}

export const executor = new PaperOrderExecutor();
