import axios from 'axios';
import { format, subDays, subWeeks, subMonths, subYears } from 'date-fns';
import type { CandleData } from '../types/stock';

const BASE_URL = 'https://openapi.koreainvestment.com:9443';
const TOKEN_KEY = 'kis_access_token';
const TOKEN_EXPIRY_KEY = 'kis_token_expiry';

// ── 인증 정보 (localStorage → Settings 화면에서 저장) ─────────────────────
function getCredentials() {
  return {
    kisAppKey: localStorage.getItem('kisAppKey') ?? '',
    kisAppSecret: localStorage.getItem('kisAppSecret') ?? '',
  };
}

// ── 토큰 발급 / 재사용 ────────────────────────────────────────────────────
export async function getToken(): Promise<string> {
  const cached = localStorage.getItem(TOKEN_KEY);
  const expiry = localStorage.getItem(TOKEN_EXPIRY_KEY);
  if (cached && expiry && Date.now() < Number(expiry)) return cached;

  const { kisAppKey, kisAppSecret } = getCredentials();
  if (!kisAppKey || !kisAppSecret) {
    throw new Error('KIS API 키가 설정되지 않았습니다. 설정 화면에서 입력해주세요.');
  }

  const res = await axios.post(`${BASE_URL}/oauth2/tokenP`, {
    grant_type: 'client_credentials',
    appkey: kisAppKey,
    appsecret: kisAppSecret,
  });

  const token: string = res.data.access_token;
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(TOKEN_EXPIRY_KEY, String(Date.now() + 23 * 60 * 60 * 1000));
  return token;
}

// ── 기간 → 조회 날짜 범위 ─────────────────────────────────────────────────
function periodToDates(period: string): { start: string; end: string } {
  const end = new Date();
  let start: Date;
  switch (period) {
    case '1W': start = subWeeks(end, 1); break;
    case '1M': start = subMonths(end, 1); break;
    case '3M': start = subMonths(end, 3); break;
    case '1Y': start = subYears(end, 1); break;
    default:   start = subDays(end, 90); // 1D → 최근 90 거래일
  }
  return { start: format(start, 'yyyyMMdd'), end: format(end, 'yyyyMMdd') };
}

// ── KIS 응답 행 → CandleData ──────────────────────────────────────────────
function parseRow(row: Record<string, string>): CandleData {
  const d = row['stck_bsop_date']; // 'YYYYMMDD'
  const timestamp = new Date(
    `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T00:00:00+09:00`
  ).getTime();
  return {
    timestamp,
    open:   Number(row['stck_oprc']),
    high:   Number(row['stck_hgpr']),
    low:    Number(row['stck_lwpr']),
    close:  Number(row['stck_clpr']),
    volume: Number(row['acml_vol']),
  };
}

// ── 일봉 캔들 조회 ────────────────────────────────────────────────────────
export async function getDailyCandles(
  ticker: string,
  period: '1D' | '1W' | '1M' | '3M' | '1Y'
): Promise<CandleData[]> {
  try {
    const token = await getToken();
    const { kisAppKey, kisAppSecret } = getCredentials();
    const { start, end } = periodToDates(period);

    const res = await axios.get(
      `${BASE_URL}/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          appkey: kisAppKey,
          appsecret: kisAppSecret,
          tr_id: 'FHKST03010100',
        },
        params: {
          fid_cond_mrkt_div_code: 'J',
          fid_input_iscd: ticker,
          fid_input_strt_dt: start,
          fid_input_end_dt: end,
          fid_period_div_code: 'D',
          fid_org_adj_prc: '1',
        },
      }
    );

    const rows: Record<string, string>[] = res.data?.output2 ?? [];
    const candles = rows
      .map(parseRow)
      .filter(c => c.open > 0)
      .reverse(); // KIS는 최신순 → 오름차순 정렬
    return candles;
  } catch (err) {
    console.error('[KIS] getDailyCandles 오류:', err);
    return [];
  }
}

// ── 현재가 조회 ───────────────────────────────────────────────────────────
export async function getRealtimePrice(ticker: string): Promise<number> {
  try {
    const token = await getToken();
    const { kisAppKey, kisAppSecret } = getCredentials();

    const res = await axios.get(
      `${BASE_URL}/uapi/domestic-stock/v1/quotations/inquire-price`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          appkey: kisAppKey,
          appsecret: kisAppSecret,
          tr_id: 'FHKST01010100',
        },
        params: {
          fid_cond_mrkt_div_code: 'J',
          fid_input_iscd: ticker,
        },
      }
    );
    return Number(res.data?.output?.stck_prpr ?? 0);
  } catch (err) {
    console.error('[KIS] getRealtimePrice 오류:', err);
    return 0;
  }
}

// ── 개발 / 데모용 모의 캔들 생성 ──────────────────────────────────────────
export function generateMockCandles(days = 200): CandleData[] {
  const candles: CandleData[] = [];
  let price = 70_000;
  const start = new Date();
  start.setDate(start.getDate() - days);

  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    if (d.getDay() === 0 || d.getDay() === 6) continue;

    const chg = (Math.random() - 0.47) * price * 0.025;
    const open  = price;
    const close = Math.max(1_000, price + chg);
    const high  = Math.max(open, close) * (1 + Math.random() * 0.012);
    const low   = Math.min(open, close) * (1 - Math.random() * 0.012);

    candles.push({
      timestamp: d.setHours(0, 0, 0, 0),
      open:   Math.round(open),
      high:   Math.round(high),
      low:    Math.round(low),
      close:  Math.round(close),
      volume: Math.floor(Math.random() * 8_000_000 + 500_000),
    });
    price = close;
  }
  return candles;
}
