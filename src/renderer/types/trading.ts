import type { Grade } from './stock';

// 모의 투자 계좌
export interface PaperAccount {
  id: string;
  name: string;
  initialBalance: number;
  cashBalance: number;
  createdAt: Date;
}

// 보유 포지션
export interface Position {
  accountId: string;
  ticker: string;
  companyName: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  unrealizedPnL: number;
  unrealizedPnLRate: number;
}

// 주문/체결 내역
export type OrderType = 'BUY' | 'SELL';
export type OrderStatus = 'FILLED' | 'CANCELLED';

export interface Order {
  id: string;
  accountId: string;
  ticker: string;
  type: OrderType;
  quantity: number;
  price: number;
  amount: number;
  commission: number;
  tax: number;
  status: OrderStatus;
  triggeredBySignal?: Grade;
  executedAt: Date;
}

// 주문 실행기 인터페이스 (모의/실거래 공통 추상화)
export interface OrderExecutor {
  buyMarket(ticker: string, amount: number): Promise<Order>;
  sellMarket(ticker: string, quantity: number): Promise<Order>;
  getBalance(): Promise<number>;
  getPositions(): Promise<Position[]>;
}

// 리스크 관리 설정
export interface RiskConfig {
  accountId: string;
  ticker: string;
  maxPositionRatio: number;
  stopLossPct: number;
  takeProfitPct: number;
  autoTradeOnSignal: boolean;
  autoTradeGrade: Grade;
}
