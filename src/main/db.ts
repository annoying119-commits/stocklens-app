import Database from 'better-sqlite3';
import path from 'node:path';
import { app } from 'electron';

export const DEFAULT_ACCOUNT_ID = 'default';
export const DEFAULT_BALANCE    = 10_000_000;

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!_db) {
    const dbPath = path.join(app.getPath('userData'), 'stocklens.db');
    _db = new Database(dbPath);
    _db.pragma('journal_mode = WAL');
    initSchema(_db);
  }
  return _db;
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS paper_accounts (
      id              TEXT    PRIMARY KEY,
      name            TEXT    NOT NULL,
      initial_balance REAL    NOT NULL,
      cash_balance    REAL    NOT NULL,
      created_at      INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS positions (
      account_id   TEXT    NOT NULL,
      ticker       TEXT    NOT NULL,
      company_name TEXT    NOT NULL,
      quantity     INTEGER NOT NULL,
      avg_price    REAL    NOT NULL,
      PRIMARY KEY (account_id, ticker)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id                 TEXT    PRIMARY KEY,
      account_id         TEXT    NOT NULL,
      ticker             TEXT    NOT NULL,
      company_name       TEXT    NOT NULL DEFAULT '',
      type               TEXT    NOT NULL,
      quantity           INTEGER NOT NULL,
      price              REAL    NOT NULL,
      amount             REAL    NOT NULL,
      commission         REAL    NOT NULL,
      tax                REAL    NOT NULL,
      realized_pnl       REAL    NOT NULL DEFAULT 0,
      status             TEXT    NOT NULL,
      triggered_by_signal TEXT,
      executed_at        INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS risk_configs (
      account_id          TEXT NOT NULL,
      ticker              TEXT NOT NULL,
      max_position_ratio  REAL    DEFAULT 20,
      stop_loss_pct       REAL    DEFAULT -5,
      take_profit_pct     REAL    DEFAULT 10,
      auto_trade_on_signal INTEGER DEFAULT 0,
      auto_trade_grade    TEXT    DEFAULT 'A',
      PRIMARY KEY (account_id, ticker)
    );

    CREATE TABLE IF NOT EXISTS signal_history (
      id              TEXT    PRIMARY KEY,
      ticker          TEXT    NOT NULL,
      grade           TEXT    NOT NULL,
      composite_score REAL    NOT NULL,
      recorded_at     INTEGER NOT NULL
    );
  `);

  // 기본 계좌 생성 (없을 때만)
  const row = db.prepare('SELECT COUNT(*) as cnt FROM paper_accounts').get() as { cnt: number };
  if (row.cnt === 0) {
    db.prepare(
      'INSERT INTO paper_accounts (id, name, initial_balance, cash_balance, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(DEFAULT_ACCOUNT_ID, '모의 투자 계좌', DEFAULT_BALANCE, DEFAULT_BALANCE, Date.now());
  }
}
