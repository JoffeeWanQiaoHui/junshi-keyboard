/* 高情商军师 · 本地存储（localStorage） */
(function () {
  'use strict';
  const JU = window.JU;
  const KEY = 'junshi.app.v1';

  const baseDefaults = () => ({
    version: 1,
    settings: {
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      visionModel: '',
      temperature: 0.85,
      customHeaders: '',
      theme: 'auto',
      autoLock: true,
    },
    security: { hash: '', salt: '', len: 0 },
    profile: {
      use: true,
      me: { mbti: '', score: '', strong: '', weak: '' },
      targets: [],
      story: '',
      goal: '',
      emotion: '',
    },
    style: { tags: [], note: '', avoid: '' },
    favorites: [],
    history: [],
    // 定时自动清空历史：默认开启，每 10 分钟一次；lastAt 为上次清空（或开始计时）时间戳
    autoPurge: { enabled: true, minutes: 10, lastAt: 0, clearFav: false },
    draft: { mode: 'text', lastMsg: '', chatLog: '', imgNote: '', rel: '', scene: '', tone: '', position: '', intent: '', output: 'ten' },
    advisor: { messages: [], draft: '' },
    ui: { skillsSeg: 'core', memorySeg: 'profile' },
  });

  // 个人网关版：服务端下发的 JUNSHI_PRESET 作为默认配置（线上版为 null，不生效）
  const DEFAULTS = () => {
    const d = baseDefaults();
    return isObj(window.JUNSHI_PRESET) ? merge(d, window.JUNSHI_PRESET) : d;
  };

  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  function merge(base, saved) {
    if (!isObj(saved)) return base;
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    Object.keys(saved).forEach((k) => {
      if (isObj(base[k]) && isObj(saved[k])) out[k] = merge(base[k], saved[k]);
      else if (Array.isArray(base[k])) out[k] = Array.isArray(saved[k]) ? saved[k] : base[k];
      else if (saved[k] !== undefined) out[k] = saved[k];
    });
    return out;
  }

  let state = DEFAULTS();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = merge(DEFAULTS(), JSON.parse(raw));
  } catch (e) { /* 损坏则重置 */ }

  // 网关默认配置里的「访问口令」等受管请求头不能被旧的本机设置覆盖：
  // 早期版本保存的设置里 customHeaders 为空/是旧口令，会让 /api/llm 返回 403。
  function parseHeaderObject(s) {
    try {
      const o = JSON.parse(String(s || '').trim() || '{}');
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch (e) { return {}; }
  }
  function isGatewayBase(base) {
    const b = String(base || '').trim();
    if (!b) return false;
    if (b.startsWith('/')) return b.startsWith('/api/');
    try {
      const u = new URL(b, location.href);
      return u.origin === location.origin && u.pathname.startsWith('/api/');
    } catch (e) { return false; }
  }
  function applyPresetGate() {
    const p = isObj(window.JUNSHI_PRESET) && isObj(window.JUNSHI_PRESET.settings) ? window.JUNSHI_PRESET.settings : null;
    if (!p) return false;
    const st = state.settings;
    let changed = false;
    // 旧版默认的直连上游地址（192.168.0.68:7866）或空地址：迁移回网关同源接口 /api/llm
    const curBase = String(st.baseUrl || '').trim();
    if (p.baseUrl && (!curBase || /^https?:\/\/(192\.168\.0\.68|127\.0\.0\.1):7866(\/|$)/i.test(curBase))) {
      st.baseUrl = p.baseUrl; changed = true;
    }
    // 同源网关接口必须携带网关下发的口令头（以预设为准，本机其他自定义头保留）
    if (p.customHeaders && isGatewayBase(st.baseUrl)) {
      const want = parseHeaderObject(p.customHeaders);
      const has = parseHeaderObject(st.customHeaders);
      let hdrChanged = false;
      Object.keys(want).forEach((k) => { if (String(has[k]) !== String(want[k])) { has[k] = want[k]; hdrChanged = true; } });
      if (hdrChanged) { st.customHeaders = JSON.stringify(has); changed = true; }
    }
    return changed;
  }
  if (applyPresetGate()) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  const store = {
    KEY,
    get() { return state; },
    save() {
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 配额满忽略 */ }
    },
    saveSoon: JU.debounce(() => store.save(), 280),
    reset() {
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      state = DEFAULTS();
    },
    replace(next) {
      state = merge(DEFAULTS(), next || {});
      store.save();
    },
    defaults: DEFAULTS,
  };
  JU.store = store;
})();
