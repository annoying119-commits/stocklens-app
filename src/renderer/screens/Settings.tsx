import { useState, useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';

const S = {
  container: {
    display: 'flex', flexDirection: 'column' as const,
    height: '100%', overflowY: 'auto' as const, padding: 24, gap: 20,
    maxWidth: 640, margin: '0 auto',
  },
  section: {
    background: '#1E222D', borderRadius: 8,
    padding: 20, border: '1px solid #363A45',
  },
  title: { fontSize: 15, fontWeight: 700, marginBottom: 16, color: '#D1D4DC' },
  row: { display: 'flex', flexDirection: 'column' as const, gap: 6, marginBottom: 14 },
  label: { fontSize: 12, color: '#787B86' },
  input: {
    background: '#2A2E39', border: '1px solid #363A45',
    borderRadius: 4, padding: '7px 10px', color: '#D1D4DC',
    fontSize: 13, outline: 'none', width: '100%', boxSizing: 'border-box' as const,
  },
  slider: { width: '100%', accentColor: '#2962FF' },
  select: {
    background: '#2A2E39', border: '1px solid #363A45',
    borderRadius: 4, padding: '7px 10px', color: '#D1D4DC', fontSize: 13,
  },
  saveBtn: {
    background: '#2962FF', color: '#fff', border: 'none',
    borderRadius: 6, padding: '10px 28px', fontSize: 14, fontWeight: 600,
    cursor: 'pointer', marginTop: 4,
  },
  toast: {
    background: '#26A69A', color: '#fff', borderRadius: 6,
    padding: '8px 16px', fontSize: 13, marginTop: 8,
  },
};

const Settings = () => {
  const settings    = useAppStore(s => s.settings);
  const setSettings = useAppStore(s => s.setSettings);

  const [form, setForm] = useState({ ...settings });
  const [saved, setSaved] = useState(false);

  // electron-store에서 설정 로드
  useEffect(() => {
    (async () => {
      const keys: (keyof typeof settings)[] = [
        'kisAppKey', 'kisAppSecret', 'claudeApiKey',
        'naverClientId', 'naverClientSecret',
        'techWeight', 'newsWeight', 'refreshSec', 'minAlertGrade',
      ];
      const loaded: Partial<typeof settings> = {};
      for (const key of keys) {
        const val = await window.ipcRenderer.invoke('get-setting', key);
        if (val !== undefined && val !== null) {
          (loaded as Record<string, unknown>)[key] = val;
        }
      }
      if (Object.keys(loaded).length > 0) {
        setSettings(loaded);
        setForm(prev => ({ ...prev, ...loaded }));
      }
    })();
  }, []);

  function update<K extends keyof typeof form>(key: K, value: typeof form[K]) {
    setForm(prev => {
      const next = { ...prev, [key]: value };
      // 가중치 합계 100 유지
      if (key === 'techWeight') next.newsWeight = 100 - (value as number);
      if (key === 'newsWeight') next.techWeight = 100 - (value as number);
      return next;
    });
  }

  async function handleSave() {
    // electron-store에 저장
    for (const [key, value] of Object.entries(form)) {
      await window.ipcRenderer.invoke('set-setting', key, value);
    }
    setSettings(form);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div style={S.container}>
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>설정</h2>

      {/* KIS API */}
      <div style={S.section}>
        <div style={S.title}>KIS OpenAPI 키</div>

        <div style={S.row}>
          <label style={S.label}>App Key</label>
          <input
            style={S.input} type="password"
            value={form.kisAppKey}
            onChange={e => update('kisAppKey', e.target.value)}
            placeholder="KIS App Key"
          />
        </div>
        <div style={S.row}>
          <label style={S.label}>App Secret</label>
          <input
            style={S.input} type="password"
            value={form.kisAppSecret}
            onChange={e => update('kisAppSecret', e.target.value)}
            placeholder="KIS App Secret"
          />
        </div>
      </div>

      {/* 뉴스 API */}
      <div style={S.section}>
        <div style={S.title}>뉴스 API 키</div>

        <div style={{ fontSize: 11, color: '#787B86', marginBottom: 14, lineHeight: 1.6 }}>
          네이버 검색 API: developers.naver.com → 앱 등록 → 검색 권한 추가 (미입력 시 RSS만 사용)
        </div>

        <div style={S.row}>
          <label style={S.label}>네이버 Client ID</label>
          <input
            style={S.input} type="password"
            value={form.naverClientId}
            onChange={e => update('naverClientId', e.target.value)}
            placeholder="Naver Client ID"
          />
        </div>
        <div style={S.row}>
          <label style={S.label}>네이버 Client Secret</label>
          <input
            style={S.input} type="password"
            value={form.naverClientSecret}
            onChange={e => update('naverClientSecret', e.target.value)}
            placeholder="Naver Client Secret"
          />
        </div>
      </div>

      {/* Claude API */}
      <div style={S.section}>
        <div style={S.title}>Claude API 키</div>
        <div style={S.row}>
          <label style={S.label}>API Key</label>
          <input
            style={S.input} type="password"
            value={form.claudeApiKey}
            onChange={e => update('claudeApiKey', e.target.value)}
            placeholder="sk-ant-..."
          />
        </div>
      </div>

      {/* 분석 가중치 */}
      <div style={S.section}>
        <div style={S.title}>분석 가중치 (합계 100%)</div>

        <div style={S.row}>
          <label style={S.label}>기술 분석 비중: {form.techWeight}%</label>
          <input
            style={S.slider} type="range" min={0} max={100} step={5}
            value={form.techWeight}
            onChange={e => update('techWeight', Number(e.target.value))}
          />
        </div>
        <div style={S.row}>
          <label style={S.label}>뉴스 감성 비중: {form.newsWeight}%</label>
          <input
            style={S.slider} type="range" min={0} max={100} step={5}
            value={form.newsWeight}
            onChange={e => update('newsWeight', Number(e.target.value))}
          />
        </div>
      </div>

      {/* 신호 갱신 주기 */}
      <div style={S.section}>
        <div style={S.title}>신호 갱신 주기</div>
        <div style={S.row}>
          <label style={S.label}>자동 갱신 간격</label>
          <select
            style={S.select}
            value={form.refreshSec}
            onChange={e => update('refreshSec', Number(e.target.value))}
          >
            <option value={30}>30초</option>
            <option value={60}>1분</option>
            <option value={300}>5분</option>
          </select>
        </div>
      </div>

      {/* 알림 설정 */}
      <div style={S.section}>
        <div style={S.title}>알림 설정</div>
        <div style={S.row}>
          <label style={S.label}>알림 받을 최소 등급</label>
          <select
            style={S.select}
            value={form.minAlertGrade}
            onChange={e => update('minAlertGrade', e.target.value)}
          >
            <option value="A">A등급만</option>
            <option value="B">B등급 이상</option>
            <option value="C">C등급 이상</option>
          </select>
        </div>
      </div>

      <button style={S.saveBtn} onClick={handleSave}>저장</button>
      {saved && <div style={S.toast}>설정이 저장되었습니다.</div>}
    </div>
  );
};

export default Settings;
