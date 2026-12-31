/* 高情商军师 · 应用主体（页面渲染 + 交互 + 流式生成） */
(function () {
  'use strict';
  const { $, $$, esc, ic, md, toast, copy, uid, fmtTime, haptic, clamp, sha256, dialog, cleanReply } = JU;
  const SK = window.SKILL_DATA;
  const DOCS = SK.docs;
  const store = JU.store;
  const api = JU.api;
  const docById = api.docById;
  let D = store.get();

  /* =========================================================
     常量与状态
     ========================================================= */
  const TABS = [
    { id: 'reply', label: '接话', icon: 'chat' },
    { id: 'advisor', label: '军师', icon: 'compass' },
    { id: 'skills', label: '技能', icon: 'book' },
    { id: 'memory', label: '档案', icon: 'id' },
    { id: 'settings', label: '设置', icon: 'sliders' },
  ];
  const RELS = ['领导', '同事', '客户', '朋友', '暧昧对象', '伴侣', '家人', '相亲对象', '陌生人'];
  const SCENES = ['被夸', '被追问', '被甩锅', '被阴阳', '拒绝', '邀约', '安慰', '冲突', '冷场', '打探', '日常'];
  const TONES = ['自动', '简短', '自然', '稳重', '幽默', '暧昧', '克制', '直接'];
  const POSITIONS = ['下属', '平级', '负责人', '新人', '乙方', '长辈', '晚辈'];
  const STYLE_TAGS = ['句子短一点', '别太正式', '别太卑微', '少用感叹号', '口语化一点', '可以带点玩笑', '不用表情包', '不要客服腔', '少用排比'];
  const EXAMPLE = { lastMsg: '最近有点忙，下次吧', rel: '暧昧对象', scene: '邀约', intent: '想再约一次，但不想显得纠缠' };
  const FEEDBACK_MAP = { '太正式了': '别太正式', '有点卑微': '别太卑微', '太长了': '句子短一点', '很像我': '保持这种口吻' };

  const S = {
    tab: 'reply',
    reply: { loading: false, stream: true, raw: '', error: '', parsed: null, images: [], abort: null, gen: 0, liked: new Set(), faved: new Set(), fb: new Set() },
    advisor: { loading: false, raw: '', error: '', abort: null },
    skills: { seg: 'core', q: '', cat: '全部' },
    memory: { seg: 'profile' },
    settings: { showKey: false, testing: false, testResult: null },
    lock: { buf: '' },
    sheet: null,
    extraDoc: null, // { tab:'reply'|'advisor', docId }
    hiddenAt: 0,
    imported: false,
  };

  /* =========================================================
     启动
     ========================================================= */
  function init() {
    D = store.get();
    applyTheme();
    bootUrl();
    bindGlobal();
    renderTabbar();
    render();
    if (D.security.hash) showLock(); else $('#lock').classList.add('hidden');
    startAutoPurge();
    registerSW();
    if (S.imported) setTimeout(() => toast('已从快捷指令导入文字', 2400), 350);
  }

  function bootUrl() {
    if (!location.search && !location.hash) return;
    let params;
    try {
      params = new URLSearchParams(location.search.replace(/^\?/, '') + '&' + location.hash.replace(/^#/, ''));
    } catch (e) { return; }
    const text = params.get('text') || params.get('chat') || params.get('q');
    if (text) {
      const t = text.trim();
      if (t) {
        if (looksLikeChat(t)) { D.draft.chatLog = t; const p = parseChat(t); if (p.lastOther) D.draft.lastMsg = p.lastOther; }
        else D.draft.lastMsg = t.slice(0, 2000);
        D.draft.mode = 'text';
        S.tab = 'reply';
        S.imported = true;
        store.save();
      }
    }
    const tab = params.get('tab');
    if (tab && TABS.some((x) => x.id === tab)) S.tab = tab;
    if (params.get('view') === 'advisor') S.tab = 'advisor';
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* ignore */ }
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* 离线缓存不可用时忽略 */ });
    });
  }

  /* =========================================================
     主题
     ========================================================= */
  const mqDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  function resolvedTheme() {
    const t = D.settings.theme;
    return t === 'dark' || (t === 'auto' && mqDark.matches) ? 'dark' : 'light';
  }
  function applyTheme() {
    const t = resolvedTheme();
    document.documentElement.dataset.theme = t;
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', t === 'dark' ? '#0D0F15' : '#F5F2EC');
  }
  if (mqDark.addEventListener) mqDark.addEventListener('change', () => { if (D.settings.theme === 'auto') applyTheme(); });

  /* =========================================================
     通用小工具
     ========================================================= */
  const hasApi = () => !!(D.settings.baseUrl && D.settings.model && (D.settings.apiKey || D.settings.provider === 'custom'));
  const visionReady = () => !!(D.settings.visionModel || '').trim();
  const extraDocFor = (tab) => (S.extraDoc && S.extraDoc.tab === tab ? docById(S.extraDoc.docId) : null);
  const nearBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 150;
  const scrollBottom = (smooth) => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  const scrollToEl = (id, offset) => { const el = document.getElementById(id); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - (offset || 64), behavior: 'smooth' }); };
  const segHtml = (act, pairs, cur) => `<div class="seg seg-full" style="margin-bottom:14px">${pairs.map(([v, l]) => `<button class="seg-btn ${cur === v ? 'on' : ''}" data-act="${act}" data-val="${v}">${l}</button>`).join('')}</div>`;
  const headHtml = (title, sub) => `<div class="view-head"><h1 class="display">${title}</h1><p class="sub">${sub}</p></div>`;

  function promptApi() {
    dialog({ title: '先配置 API', text: '需要填写 API 地址、Token 和模型名称后才能生成。配置只保存在本机。', okText: '去设置', cancelText: '稍后' }).then((ok) => { if (ok) switchTab('settings'); });
  }
  function addStyleTag(tag) {
    if (!tag) return;
    if (!D.style.tags.includes(tag)) { D.style.tags.push(tag); store.save(); }
  }
  function addHistory(item) {
    D.history.unshift(Object.assign({ id: uid(), at: Date.now() }, item));
    if (D.history.length > 40) D.history.length = 40;
    store.saveSoon();
  }
  function historyTitle(input) {
    const bits = [];
    if (input.rel) bits.push(input.rel);
    if (input.scene) bits.push(input.scene);
    const base = input.lastMsg || (input.chatLog ? '聊天记录' : '聊天截图');
    return (bits.length ? '[' + bits.join(' · ') + '] ' : '') + String(base).replace(/\s+/g, ' ').slice(0, 26);
  }
  const DRAFT_BLANK = () => ({ mode: 'text', lastMsg: '', chatLog: '', imgNote: '', rel: '', scene: '', tone: '', position: '', intent: '', output: 'ten' });
  const PURGE_TICK_MS = 15000;

  function purgeConfig() {
    const ap = D.autoPurge || {};
    const minutes = clamp(Math.round(Number(ap.minutes) || 10), 1, 1440);
    return { enabled: ap.enabled !== false, minutes, lastAt: Number(ap.lastAt) || 0, clearFav: !!ap.clearFav };
  }
  function fmtSpan(ms) {
    const m = Math.max(0, Math.ceil(ms / 60000));
    if (m < 1) return '不到 1 分钟';
    if (m < 60) return m + ' 分钟';
    const h = Math.floor(m / 60), mm = m % 60;
    return mm ? `${h} 小时 ${mm} 分钟` : `${h} 小时`;
  }
  function purgeLeftMs() {
    const cfg = purgeConfig();
    const base = cfg.lastAt || Date.now();
    return base + cfg.minutes * 60000 - Date.now();
  }

  // 清空所有历史痕迹：生成历史 + 军师对话 + 接话输入/当前结果 + 进行中的生成
  // 保留：设置（含 Token）、应用锁、我的档案、表达偏好；收藏仅在 clearFav 开启时一起清空
  let purgeNotice = false;
  function purgeHistory(auto) {
    const cfg = purgeConfig();
    const R = S.reply, A = S.advisor;
    // 先中止进行中的生成，并把计数推进，避免清空后异步回调又把内容写回来
    if (R.abort) { try { R.abort.abort(); } catch (e) { /* ignore */ } }
    R.gen++;
    cancelResultUpdate();
    R.loading = false; R.stream = true; R.raw = ''; R.error = ''; R.parsed = null; R.images = []; R.abort = null;
    R.liked = new Set(); R.faved = new Set(); R.fb = new Set();
    if (A.abort) { try { A.abort.abort(); } catch (e) { /* ignore */ } }
    A.loading = false; A.raw = ''; A.error = ''; A.abort = null;
    S.extraDoc = null;
    if (S.sheet && S.sheet.kind === 'history') closeSheet();

    const output = D.draft && D.draft.output === 'dual' ? 'dual' : 'ten';
    D.draft = Object.assign(DRAFT_BLANK(), { output });
    D.history = [];
    D.advisor = { messages: [], draft: '' };
    if (cfg.clearFav) D.favorites = [];
    const nextAp = Object.assign({}, D.autoPurge, { minutes: cfg.minutes, lastAt: Date.now() });
    delete nextAp.hours;
    D.autoPurge = nextAp;
    store.save();

    if (S.tab === 'reply') renderReply();
    else if (S.tab === 'advisor') renderAdvisor();
    else if (S.tab === 'memory') renderMemory();
    else if (S.tab === 'settings' && !auto) renderSettings();

    if (auto) {
      const lock = $('#lock');
      if (lock && !lock.classList.contains('hidden')) purgeNotice = true;
      else toast('已按设定自动清空历史记录', 2400);
    }
  }

  function checkAutoPurge() {
    const ap = D.autoPurge || {};
    if (!ap.lastAt) {
      // 首次升级：从现在开始计时，不立刻删已有记录
      D.autoPurge = Object.assign({}, ap, { lastAt: Date.now() });
      store.save();
      return false;
    }
    const cfg = purgeConfig();
    if (!cfg.enabled) return false;
    if (Date.now() - cfg.lastAt < cfg.minutes * 60000) return false;
    purgeHistory(true);
    return true;
  }

  function startAutoPurge() {
    checkAutoPurge();
    setInterval(checkAutoPurge, PURGE_TICK_MS);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkAutoPurge(); });
    window.addEventListener('pageshow', () => { checkAutoPurge(); });
    window.addEventListener('focus', () => { checkAutoPurge(); });
  }

  function errorHtml(msg, act) {
    return `<div class="error-card">${ic('info')}<div style="flex:1;min-width:0"><b>没能完成</b><span>${esc(msg).replace(/\n/g, '<br>')}</span><div style="margin-top:8px"><button class="soft-btn danger-soft" data-act="${act || 'reply:generate'}">${ic('refresh', 14)} 重试</button></div></div></div>`;
  }
  function autosize(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 118) + 'px';
  }

  /* =========================================================
     壳层渲染
     ========================================================= */
  function render() {
    D = store.get();
    $('#topbar').innerHTML = topbarHtml();
    renderTabbar();
    renderCurrentView();
  }
  function renderCurrentView() {
    const map = { reply: renderReply, advisor: renderAdvisor, skills: renderSkills, memory: renderMemory, settings: renderSettings };
    (map[S.tab] || renderReply)();
  }
  function topbarHtml() {
    let right = '';
    if (S.tab === 'reply') right = `<button class="icon-btn" data-act="reply:reset" aria-label="清空输入">${ic('refresh', 18)}</button>`;
    else if (S.tab === 'advisor') right = `<button class="text-btn" data-act="advisor:new">新对话</button>`;
    return `<div class="brand"><img class="brand-img" src="icons/icon-192.png" alt=""><div class="brand-txt"><b>高情商军师</b><span>高情商接话 · 狗头军师</span></div></div>${right}`;
  }
  function renderTabbar() {
    $('#tabbar').innerHTML = TABS.map((t) => `<button class="tab ${S.tab === t.id ? 'on' : ''}" data-act="tab" data-tab="${t.id}">${ic(t.icon, 23)}<span>${t.label}</span></button>`).join('');
    TABS.forEach((t) => $('#view-' + t.id).classList.toggle('active', t.id === S.tab));
  }
  function switchTab(id) {
    if (!TABS.some((t) => t.id === id)) return;
    if (S.sheet) closeSheet();
    S.tab = id;
    renderTabbar();
    renderCurrentView();
    $('#topbar').innerHTML = topbarHtml();
    window.scrollTo({ top: 0 });
    if (id === 'advisor' && (D.advisor.messages || []).length) requestAnimationFrame(() => scrollBottom(false));
  }

  /* =========================================================
     聊天记录解析
     ========================================================= */
  const SELF_NAMES = ['我', 'me', '我自己', '自己', '本人'];
  const isSelfName = (n) => SELF_NAMES.includes(String(n || '').trim().toLowerCase());

  function parseSpeakerLine(line) {
    let s = String(line || '').trim();
    if (!s) return null;
    s = s.replace(/^[-*•]\s+/, '').replace(/^\d{1,3}[.、)）]\s+/, '');
    let m = s.match(/^[\[\(]?(\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?)[\]\)]?\s*(.*)$/);
    if (m) s = m[2].trim();
    m = s.match(/^[\[\(]?(\d{1,2}:\d{2}(?::\d{2})?)[\]\)]?\s*(.*)$/);
    if (m) s = m[2].trim();
    if (!s) return null;
    m = s.match(/^([^\s:：]{1,16})\s*[:：]\s*(.+)$/);
    if (m && !/^https?$/i.test(m[1]) && !/^\d+$/.test(m[1])) return { name: m[1], text: m[2].trim() };
    m = s.match(/^(.{1,16}?)\s+\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?$/);
    if (m) return { name: m[1].trim(), text: '' };
    return null;
  }

  function parseChat(raw) {
    const lines = String(raw || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
    const turns = [];
    let i = 0;
    while (i < lines.length) {
      const r = parseSpeakerLine(lines[i]);
      if (r) {
        if (r.text) { turns.push({ name: r.name, text: r.text }); i++; }
        else {
          let j = i + 1; const buf = [];
          while (j < lines.length && !parseSpeakerLine(lines[j])) { buf.push(lines[j]); j++; }
          if (buf.length) turns.push({ name: r.name, text: buf.join(' ') });
          i = j;
        }
      } else {
        if (turns.length) turns[turns.length - 1].text += '\n' + lines[i];
        else turns.push({ name: '', text: lines[i] });
        i++;
      }
    }
    const names = [];
    turns.forEach((t) => { if (t.name && !names.includes(t.name)) names.push(t.name); });
    const selfName = names.find(isSelfName) || '';
    const others = names.filter((n) => !isSelfName(n));
    let otherName = '';
    if (others.length) {
      const counts = {};
      turns.forEach((t) => { if (others.includes(t.name)) counts[t.name] = (counts[t.name] || 0) + 1; });
      otherName = others.slice().sort((a, b) => counts[b] - counts[a])[0];
    }
    const out = turns.map((t) => ({ who: isSelfName(t.name) ? 'me' : 'other', name: t.name, text: t.text }));
    const lastOther = [...out].reverse().find((t) => t.who === 'other' && t.text.trim());
    return { turns: out, speakers: names, selfName, otherName, lastOther: lastOther ? lastOther.text.trim() : '', count: out.length, unnamed: names.length === 0 };
  }

  function looksLikeChat(t) {
    const lines = String(t || '').split(/\n/).map((s) => s.trim()).filter(Boolean);
    if (lines.length < 2) return false;
    const speaker = lines.filter((l) => /^.{1,16}?\s*[:：]\s*\S/.test(l) || /^\[?\d{1,2}:\d{2}/.test(l)).length;
    return speaker >= 2;
  }

  function chatHintHtml(raw) {
    const t = String(raw || '').trim();
    if (!t) return '一条一行粘贴即可，例如「小鹿：最近有点忙，下次吧」。把你自己的消息以「我：」开头，军师能分清双方，判断更准。';
    const p = parseChat(t);
    if (!p.count) return '没识别出对话结构，会把原文直接交给军师。';
    const seg = [`已识别 <b>${p.count}</b> 条消息`];
    if (p.otherName) seg.push(`对话方：<b>${esc(p.otherName)}</b>`);
    if (p.selfName) seg.push('已区分「我」');
    else if (p.unnamed) seg.push('未标注说话人，默认都视为对方');
    const last = p.lastOther ? `对方最后一句：「${esc(p.lastOther.length > 30 ? p.lastOther.slice(0, 30) + '…' : p.lastOther)}」` : '';
    return seg.join(' · ') + (last ? `<br>${last}` : '') + (!p.selfName && !p.unnamed ? '<br>提示：把你自己的消息改成以「我：」开头，区分会更准确。' : '');
  }

  /* =========================================================
     接话页
     ========================================================= */
  function chipsScroll(group, items, cur, normalize, wrap) {
    return `<div class="chips-scroll ${wrap ? 'wrap' : ''}">${items.map((v) => {
      const on = normalize ? normalize(cur) === v : cur === v;
      return `<button class="chip ${on ? 'on' : ''}" data-act="chip:${group}" data-val="${esc(v)}">${esc(v)}</button>`;
    }).join('')}</div>`;
  }

  function renderReply() {
    const d = D.draft, R = S.reply;
    const extra = extraDocFor('reply');
    const hasStyle = (D.style.tags || []).length || (D.style.note || '').trim() || (D.style.avoid || '').trim();
    const styleLine = hasStyle
      ? `<b>已结合你的表达偏好</b>：${esc((D.style.tags || []).slice(0, 3).join('、') || '自定义说明')}`
      : `<b>想让回复更像你？</b>在结果下点几次反馈，或在「档案」里填写表达偏好`;

    let h = `<div class="view-head"><h1 class="display">这句话，<em>怎么回？</em></h1><p class="sub">贴入对方的话或微信聊天截图，先判断局势，再给你 10 条能直接发的参考。</p></div>`;

    h += `<section class="card input-card">
      <div class="seg seg-full">
        <button class="seg-btn ${d.mode !== 'image' ? 'on' : ''}" data-act="reply:mode" data-mode="text">${ic('chat', 15)} 文字</button>
        <button class="seg-btn ${d.mode === 'image' ? 'on' : ''}" data-act="reply:mode" data-mode="image">${ic('image', 15)} 聊天截图</button>
      </div>`;

    if (d.mode === 'image') {
      h += `<div class="upload" data-act="reply:pick-image" role="button" tabindex="0">
          ${ic('image', 28)}<div class="upload-t">选择微信聊天截图</div><div class="upload-s">最多 3 张 · 自动识别双方消息与最后一句</div>
        </div>`;
      if (R.images.length) h += `<div class="thumbs">${R.images.map((im, i) => `<div class="thumb"><img src="${im.url}" alt="聊天截图 ${i + 1}"><button class="thumb-x" data-act="reply:remove-image" data-i="${i}" aria-label="移除截图">${ic('close')}</button></div>`).join('')}</div>`;
      if (!visionReady()) h += `<div class="warn-line">${ic('info')} 还没配置「截图识别模型」：可先用文字粘贴，或到设置里填写支持看图的模型（如 qwen-vl-max、gpt-4o-mini）。<button class="link-inline" data-act="go" data-tab="settings">去设置</button></div>`;
      h += `<div class="field" style="margin-top:12px"><div class="field-label">补充说明（选填）</div><textarea id="fImgNote" class="ta" rows="2" data-draft="imgNote" placeholder="对方是谁、什么场景、你想达到什么效果">${esc(d.imgNote)}</textarea></div>`;
    } else {
      h += `<div class="field">
          <div class="field-label">对方最后说了什么 <span class="req">*</span></div>
          <textarea id="fLast" class="ta" rows="3" data-draft="lastMsg" placeholder="例：最近有点忙，下次吧 / 你周末有空吗 / 辛苦了">${esc(d.lastMsg)}</textarea>
          <div class="field-tools">
            <button class="tool-btn" data-act="reply:clipboard">${ic('clipboard', 15)} 读取剪贴板</button>
            <button class="tool-btn" data-act="reply:example">${ic('sparkle', 14)} 填入示例</button>
          </div>
        </div>
        <details class="more" ${d.chatLog ? 'open' : ''}>
          <summary>${ic('chat', 15)} 粘贴完整聊天记录（选填，判断更准）</summary>
          <textarea id="fChat" class="ta mt8" rows="5" data-draft="chatLog" placeholder="把小鹿：最近有点忙，下次吧&#10;我：那等你忙完这阵子&#10;小鹿：好呀，到时候看&#10;这样粘贴进来就行">${esc(d.chatLog)}</textarea>
          <div id="chatHint" class="hint">${chatHintHtml(d.chatLog)}</div>
        </details>`;
    }

    h += `<div class="chips-label">对方是谁</div>${chipsScroll('rel', RELS, d.rel)}
      <div class="chips-label">现在的情况</div>${chipsScroll('scene', SCENES, d.scene)}
      <div class="field" style="margin-top:14px"><div class="field-label">你想达到什么效果？（选填）</div>
        <input class="inp" data-draft="intent" value="${esc(d.intent)}" placeholder="例：不想背锅，但也不想撕破脸" autocomplete="off">
      </div>
      <details class="more" ${(d.tone || d.position || d.output === 'dual') ? 'open' : ''}>
        <summary>更多选项：语气 · 我的位置 · 输出方式</summary>
        <div class="chips-label">语气</div>${chipsScroll('tone', TONES, d.tone || '自动', (c) => c || '自动', true)}
        <div class="chips-label">我的位置</div>${chipsScroll('position', POSITIONS, d.position, null, true)}
        <div class="chips-label">输出方式</div>
        <div class="seg seg-full" style="margin-bottom:0">
          <button class="seg-btn ${d.output !== 'dual' ? 'on' : ''}" data-act="chip:output" data-val="ten">10 条参考</button>
          <button class="seg-btn ${d.output === 'dual' ? 'on' : ''}" data-act="chip:output" data-val="dual">简单版 + 润色版</button>
        </div>
      </details>
      <button class="style-strip" data-act="go" data-tab="memory">${ic('sparkle', 16)}<span>${styleLine}</span></button>`;

    if (R.loading) {
      h += `<button class="cta cta-ghost" data-act="reply:stop">${ic('stop', 15)} 停止生成</button>`;
    } else {
      h += `<button class="cta" data-act="reply:generate">${ic('sparkle', 18)} ${d.output === 'dual' ? '生成 简单版 + 润色版' : '生成 10 条回复'}</button>`;
    }
    h += `<p class="cta-hint">参考「高情商接话系统」${extra ? ` + 《${esc(extra.title)}》` : ''} · 结果只供参考，发不发你决定</p>

    </section>
    <div id="replyResult" class="result-area${R.loading ? ' no-anim' : ''}">${renderReplyResult()}</div>
    ${R.loading ? thinkingHtml() : ''}`;

    $('#view-reply').innerHTML = h;
  }

  function renderReplyResult() {
    const R = S.reply, p = R.parsed;
    if (R.error && !(p && p.items.length)) return errorHtml(R.error, 'reply:generate');
    if (R.loading && !(p && (p.judge || p.items.length))) return skeletonHtml();
    if (!p) return placeholderTips();

    let h = '';
    if (p.judge) h += judgeHtml(p.judge);
    if (p.items.length) h += `<div class="reply-list">${p.items.map((it, idx) => replyCardHtml(it, idx, idx === p.items.length - 1 && R.loading)).join('')}</div>`;
    if (p.advice || p.caution || p.extra) h += tailHtml(p);
    if (p.fallback && p.raw) h += `<div class="card md" style="margin-top:12px">${md(p.raw)}</div>`;
    if (R.error) h += `<div style="margin-top:12px">${errorHtml(R.error, 'reply:generate')}</div>`;
    if (!R.loading && !R.error && p.items.length) h += feedbackHtml();
    return h;
  }

  function thinkingHtml() {
    const slow = S.reply.stream === false;
    const text = slow ? '该浏览器不支持逐字显示，正在整段生成，请稍候' : '军师正在拆解这句话';
    return `<div id="replyBusy" class="thinking" style="margin-top:12px"><span class="spinner dark"></span><span class="thinking-txt">${text} <span class="dots"><i></i><i></i><i></i></span></span></div>`;
  }
  function skeletonHtml() {
    const card = `<div class="card card-skeleton"><div class="sk-line"></div><div class="sk-line"></div><div class="sk-line"></div></div>`;
    return `<div class="reply-list" style="margin-top:12px">${card}${card}</div>`;
  }
  function placeholderTips() {
    return `<div class="placeholder-tips">
      <div class="tips-title">${ic('sparkle')} 怎么问更准</div>
      <ul>
        <li>「对方最后说了什么」越接近原文越好，一句也行</li>
        <li>选一下对方是谁、现在的情况，10 条回复会明显更贴</li>
        <li>写上你的真实想法，比如「想拒绝但不想冷场」</li>
        <li>微信里长按复制对方的话，或上传聊天截图，再点「读取剪贴板」/「聊天截图」</li>
      </ul>
    </div>`;
  }
  function judgeHtml(text) {
    const m = String(text).match(/接|推|挡|转|停/);
    const act = m ? m[0] : '师';
    return `<div class="card judge-card"><div class="action-badge act-${act}">${act}</div><div class="judge-main"><div class="judge-label">本轮判断</div><div class="judge-text">${JU.inlineMd(text)}</div></div></div>`;
  }
  function replyCardHtml(it, idx, streaming) {
    const liked = S.reply.liked.has(idx);
    const faved = S.reply.faved.has(idx);
    return `<article class="reply-card" data-idx="${idx}">
      <div class="reply-head">
        <span class="reply-no">${String(idx + 1).padStart(2, '0')}</span>
        <span class="tone-tag">${esc(it.tag || '参考')}</span>
        <button class="mini-link ${liked ? 'liked' : ''}" data-act="reply:like" data-idx="${idx}">${liked ? ic('check', 13) + ' 像我了' : '像我'}</button>
      </div>
      <p class="reply-text ${streaming ? 'streaming' : ''}">${JU.inlineMd(it.text)}</p>
      <div class="reply-actions">
        <button class="soft-btn accent-soft" data-act="reply:copy" data-idx="${idx}">${ic('copy', 15)} 复制</button>
        <button class="soft-btn ${faved ? 'done' : ''}" data-act="reply:save" data-idx="${idx}">${ic(faved ? 'check' : 'heart', 15)} ${faved ? '已收藏' : '收藏'}</button>
      </div>
    </article>`;
  }
  function tailHtml(p) {
    let h = '<div class="tail-card">';
    if (p.advice) h += `<div class="tail-row"><div class="tail-label">${ic('send', 13)} 发送建议</div><div class="tail-text">${JU.inlineMd(p.advice).replace(/\n/g, '<br>')}</div></div>`;
    if (p.extra) h += `<div class="tail-row"><div class="tail-label">${ic('plus', 13)} 可加一句</div><div class="tail-text">${JU.inlineMd(p.extra).replace(/\n/g, '<br>')}</div></div>`;
    if (p.caution) h += `<div class="tail-row"><div class="tail-label">${ic('info', 13)} 慎用</div><div class="tail-text warn">${JU.inlineMd(p.caution).replace(/\n/g, '<br>')}</div></div>`;
    h += '</div>';
    return h;
  }
  function feedbackHtml() {
    const FB = ['太正式了', '有点卑微', '太长了', '很像我'];
    return `<div class="feedback">
      <div class="fb-title">整体感觉如何？点一下，下一批更像你</div>
      <div class="chips">${FB.map((label) => `<button class="chip ${S.reply.fb.has(label) ? 'on' : ''}" data-act="reply:feedback" data-val="${label}">${label}</button>`).join('')}</div>
      <div class="fb-actions">
        <button class="soft-btn" data-act="reply:again">${ic('refresh', 15)} 换一批</button>
        <button class="soft-btn" data-act="reply:copy-all">${ic('copy', 15)} 复制全部</button>
      </div>
    </div>`;
  }

  /* ---------- 结果解析 ---------- */
  function splitSections(raw) {
    const lines = String(raw || '').replace(/\r/g, '').split('\n');
    const secs = [];
    let cur = null;
    const headRe = /^\s*(?:#{1,4}\s*)?(?:\*\*)?[【\[]([^】\]]{1,24})[】\]](?:\*\*)?\s*[:：]?\s*(.*)$/;
    for (const line of lines) {
      const m = line.match(headRe);
      if (m) {
        cur = { name: m[1].trim(), lines: [] };
        secs.push(cur);
        const rest = m[2].trim();
        if (rest) cur.lines.push(rest);
      } else if (cur) cur.lines.push(line);
    }
    return secs.map((s) => ({ name: s.name, body: s.lines.join('\n').trim() }));
  }

  function parseItems(body) {
    const lines = String(body || '').replace(/\r/g, '').split('\n');
    const rawItems = [];
    let cur = null;
    const startRe = /^\s*(?:[-*•]\s*)?(\d{1,2})\s*[.、)）:：]\s*(.+)$/;
    for (const line of lines) {
      const m = line.match(startRe);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= 15) {
        cur = { n: Number(m[1]), buf: [m[2].trim()] };
        rawItems.push(cur);
      } else if (cur && line.trim()) {
        cur.buf.push(line.trim());
      }
    }
    return rawItems.map((it) => {
      let text = it.buf.join('\n').trim();
      let tag = '';
      const tm = text.match(/^(?:\*\*)?【([^】]{1,16})】(?:\*\*)?\s*[:：]?\s*([\s\S]+)$/) || text.match(/^(?:\*\*)?\[([^\]]{1,16})\](?:\*\*)?\s*[:：]?\s*([\s\S]+)$/);
      if (tm && tm[2].trim()) { tag = tm[1].trim(); text = tm[2].trim(); }
      text = cleanReply(text);
      return { n: it.n, tag: tag || '参考', text, plain: text };
    }).filter((it) => it.text);
  }

  function makeItem(body, tag) {
    const text = cleanReply(body);
    return { n: 0, tag, text, plain: text };
  }

  function parseReply(raw, output) {
    const res = { judge: '', items: [], advice: '', caution: '', extra: '', raw: String(raw || ''), mode: output || 'ten', fallback: false };
    const text = String(raw || '').replace(/\r/g, '');
    if (!text.trim()) return res;
    const secs = splitSections(text);
    if (secs.length) {
      const j = secs.find((s) => /判断|结论/.test(s.name));
      if (j) res.judge = cleanReply(j.body).replace(/\n+/g, ' ').trim();
      const ten = secs.find((s) => /(10|十)\s*条|回复参考|候选|回复/.test(s.name) && !/建议|慎用|不要加|后续/.test(s.name));
      if (ten) res.items = parseItems(ten.body);
      const s1 = secs.find((s) => /简单版/.test(s.name));
      const s2 = secs.find((s) => /润色版/.test(s.name));
      if (s1 && !res.items.some((x) => x.tag === '简单版')) res.items.push(makeItem(s1.body, '简单版'));
      if (s2 && !res.items.some((x) => x.tag === '润色版')) res.items.push(makeItem(s2.body, '润色版'));
      const a = secs.find((s) => /发送建议|发送时机|建议/.test(s.name));
      if (a) res.advice = a.body.trim();
      const c = secs.find((s) => /慎用|不要加|避免/.test(s.name));
      if (c) res.caution = c.body.trim();
      const e = secs.find((s) => /可加一句|后续|加分/.test(s.name));
      if (e) res.extra = e.body.trim();
    }
    if (!res.items.length && !res.judge) {
      res.items = parseItems(text);
      if (!res.items.length) res.fallback = true;
    } else if (!res.items.length && res.judge) {
      res.items = parseItems(text);
    }
    return res;
  }

  /* ---------- 生成 ---------- */
  function collectReplyInput() {
    const d = D.draft;
    return {
      mode: d.mode,
      lastMsg: (d.lastMsg || '').trim(),
      chatLog: (d.chatLog || '').trim(),
      intent: (d.intent || '').trim(),
      imgNote: (d.imgNote || '').trim(),
      rel: d.rel || '',
      scene: d.scene || '',
      tone: d.tone || '',
      position: d.position || '',
      images: d.mode === 'image' ? S.reply.images.map((i) => i.url) : [],
    };
  }

  // 流式输出时限频刷新结果区（默认 ~110ms 一次），避免每个字都重建 DOM；配合 .no-anim 关闭入场动画，页面不再闪烁
  let replyTimer = 0;
  function cancelResultUpdate() {
    if (replyTimer) { clearTimeout(replyTimer); replyTimer = 0; }
  }
  function scheduleResultUpdate() {
    if (replyTimer) return;
    replyTimer = setTimeout(() => {
      replyTimer = 0;
      const el = $('#replyResult');
      if (!el) return;
      el.innerHTML = renderReplyResult();
      el.classList.toggle('no-anim', !!S.reply.loading);
    }, 110);
  }

  async function startReply(regen) {
    const R = S.reply;
    if (R.loading) return;
    const d = D.draft;
    const input = collectReplyInput();
    if (d.mode === 'image') {
      if (!R.images.length) { toast('先选择聊天截图'); return; }
      if (!visionReady()) { toast('还没配置截图识别模型，去设置里填一个支持看图的模型'); return; }
    } else if (!input.lastMsg && !input.chatLog) {
      toast('先贴上对方说的话，或粘贴聊天记录');
      const el = $('#fLast'); if (el) el.focus();
      return;
    }
    if (!hasApi()) { promptApi(); return; }

    if (regen && R.parsed && R.parsed.items.length) {
      input.avoid = R.parsed.items.map((it, i) => `${i + 1}. ${it.plain}`).join('\n');
    }

    const genId = ++R.gen;
    cancelResultUpdate();
    R.loading = true; R.stream = api.supportsStreaming();
    R.error = ''; R.raw = ''; R.parsed = null; R.liked = new Set(); R.faved = new Set(); R.fb = new Set();
    R.abort = new AbortController();
    renderReply();
    requestAnimationFrame(() => scrollToEl('replyResult', 70));

    const req = api.buildReplyRequest({ input, output: d.output, extraDoc: extraDocFor('reply'), style: D.style });
    // 截图模式下把补充说明并入文字
    if (d.mode === 'image' && input.imgNote) {
      const u = req.messages[1];
      if (Array.isArray(u.content) && u.content[0] && u.content[0].type === 'text') u.content[0].text = `【补充说明】${input.imgNote}\n\n` + u.content[0].text;
    }
    const model = input.images.length ? (D.settings.visionModel || D.settings.model) : D.settings.model;

    try {
      await api.streamChat({
        settings: D.settings, messages: req.messages, model, signal: R.abort.signal,
        onDelta: (piece, full) => {
          if (genId !== R.gen) return;
          R.raw = full;
          R.parsed = parseReply(full, d.output);
          scheduleResultUpdate();
        },
      });
      if (genId !== R.gen) return;
      cancelResultUpdate();
      R.parsed = parseReply(R.raw, d.output);
      R.loading = false; R.abort = null;
      if (R.parsed.items.length) {
        addHistory({ type: 'reply', title: historyTitle(input), raw: R.raw, context: { rel: input.rel, scene: input.scene, lastMsg: input.lastMsg } });
      } else {
        toast('模型没有按约定格式返回，已原样展示');
      }
      renderReply();
    } catch (err) {
      if (genId !== R.gen) return;
      cancelResultUpdate();
      R.loading = false; R.abort = null;
      if (err && err.name === 'AbortError') {
        R.parsed = R.raw ? parseReply(R.raw, d.output) : null;
        renderReply();
        toast('已停止生成');
      } else {
        R.error = (err && err.message) || '生成失败，请稍后重试';
        renderReply();
      }
    }
  }

  function stopReply() {
    const R = S.reply;
    if (R.abort) { try { R.abort.abort(); } catch (e) { /* ignore */ } }
  }

  async function readClipboard() {
    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) throw new Error('unsupported');
      const t = await navigator.clipboard.readText();
      if (!t || !t.trim()) { toast('剪贴板里没有文字'); return; }
      applyChatText(t);
    } catch (e) {
      toast('无法直接读取剪贴板，请长按输入框手动粘贴');
      const el = $('#fLast'); if (el) el.focus();
    }
  }

  function applyChatText(t) {
    t = String(t || '').trim();
    if (!t) return;
    D.draft.mode = 'text';
    if (looksLikeChat(t)) {
      D.draft.chatLog = t;
      const p = parseChat(t);
      if (p.lastOther) D.draft.lastMsg = p.lastOther;
      toast(p.lastOther ? '已读取聊天记录，并识别出对方最后一句' : '已读取聊天记录');
    } else {
      D.draft.lastMsg = t.length > 1500 ? t.slice(0, 1500) : t;
      toast('已读取到「对方最后说了什么」');
    }
    store.save();
    renderReply();
  }

  function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => (f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|heic|heif|bmp)$/i.test(f.name || ''));
    if (!files.length) { toast('请选择图片文件'); return; }
    const room = 3 - S.reply.images.length;
    if (room <= 0) { toast('最多 3 张截图，先移除一张'); return; }
    if (files.length > room) toast(`最多 3 张，已选取前 ${room} 张`);
    (async () => {
      for (const f of files.slice(0, room)) {
        try {
          const url = await compressImage(f);
          S.reply.images.push({ url, name: f.name || '截图' });
        } catch (e) { toast(e.message || '图片处理失败，请换一张'); }
      }
      if (D.draft.mode !== 'image') { D.draft.mode = 'image'; store.save(); }
      renderReply();
    })();
  }

  function compressImage(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('图片读取失败，请换一张试试'));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('这张图片无法识别，请换成 PNG / JPG 截图'));
        img.onload = () => {
          try {
            const maxSide = 1600;
            let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
            const scale = Math.min(1, maxSide / Math.max(w, h));
            w = Math.max(1, Math.round(w * scale)); h = Math.max(1, Math.round(h * scale));
            const c = document.createElement('canvas'); c.width = w; c.height = h;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            let q = 0.86;
            let url = c.toDataURL('image/jpeg', q);
            let guard = 0;
            while (url.length > 1100000 && guard < 4) { q -= 0.12; url = c.toDataURL('image/jpeg', Math.max(0.45, q)); guard++; }
            resolve(url);
          } catch (e) { reject(new Error('图片处理失败，请换一张试试')); }
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  function resetReply() {
    if (S.reply.loading) stopReply();
    cancelResultUpdate();
    S.reply.gen++;
    S.reply.loading = false; S.reply.stream = true; S.reply.raw = ''; S.reply.error = ''; S.reply.parsed = null; S.reply.images = []; S.reply.abort = null;
    S.reply.liked = new Set(); S.reply.faved = new Set(); S.reply.fb = new Set();
    D.draft = { mode: D.draft.mode === 'image' ? 'text' : D.draft.mode, lastMsg: '', chatLog: '', imgNote: '', rel: '', scene: '', tone: '', position: '', intent: '', output: D.draft.output || 'ten' };
    store.save();
    renderReply();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('已清空');
  }

  /* =========================================================
     军师页
     ========================================================= */
  function profileHasData() {
    const p = D.profile, me = p.me || {};
    return !!(me.mbti || me.strong || me.weak || (me.score !== '' && me.score != null) || (p.targets || []).length || p.story || p.goal);
  }
  function profileSummary() {
    const p = D.profile, me = p.me || {};
    const parts = [];
    if (me.mbti) parts.push('我 ' + me.mbti);
    if ((p.targets || []).length) parts.push(p.targets.map((t, i) => t.name || ('对象' + 'ABCDEFGH'[i % 8])).join('、'));
    if (p.goal) parts.push('目标：' + p.goal);
    return parts.length ? parts.join(' · ') : '还没建档，点这里填几项';
  }

  function heroHtml() {
    const quick = [
      ['梳理现在的关系，下一步怎么走', '帮我梳理一下现在的关系，告诉我下一步该怎么走。'],
      ['这句话怎么回', '这句话我不知道怎么回，帮我看一下：'],
      ['想推进 / 约 TA 出来', '我想推进关系 / 约 TA 出来，帮我设计一个具体、低压力的方案。'],
      ['要不要继续投入', '我最近投入很多，但对方回应越来越淡，帮我判断要不要继续。'],
      ['陪我演练一次对话', '陪我演练一下：你来模拟对方，我们练一次对话，每轮只回一条。'],
    ];
    return `<div class="hero card">
      <div class="hero-orb"><img src="icons/icon-192.png" alt=""></div>
      <h2>今天想聊什么？</h2>
      <p>从心动、暧昧、邀约，到冷淡、冲突、复合。先接住情绪，再拆事实，最后给能走的下一步。</p>
      <div class="quick-list">${quick.map(([label, q]) => `<button class="quick" data-act="advisor:quick" data-q="${esc(q)}">${ic('sparkle', 16)}<span>${label}</span></button>`).join('')}</div>
      <button class="profile-strip" data-act="memory:edit-profile">${ic('user')}<div><b>我的档案</b><span>${esc(profileSummary())}</span></div>${ic('chevron')}</button>
    </div>`;
  }

  function renderMsg(m, i) {
    if (m.role === 'user') return `<div class="msg user"><div class="bubble">${esc(m.content)}</div></div>`;
    return `<div class="msg ai"><div class="ai-mark">师</div><div class="ai-body"><div class="bubble md" data-msg="${i}">${md(m.content)}</div><div class="msg-tools"><button class="mini-link" data-act="advisor:copy" data-i="${i}">${ic('copy', 13)} 复制</button></div></div></div>`;
  }

  function composerHtml() {
    const A = S.advisor;
    const hint = D.profile.use && profileHasData() ? '已带上你的档案 · 不读心，不编造' : '点「我的档案」填几项，分析会更准';
    return `<div class="composer-wrap"><div class="composer">
      <textarea id="advisorInput" rows="1" placeholder="说说现在的情况，或贴一句不知道怎么回的话…" enterkeyhint="send">${esc(D.advisor.draft || '')}</textarea>
      <button class="send-btn" data-act="advisor:send" aria-label="${A.loading ? '停止' : '发送'}">${A.loading ? ic('stop') : ic('send')}</button>
    </div><div class="composer-hint">${hint}</div></div>`;
  }

  function renderAdvisor() {
    const A = S.advisor;
    const msgs = D.advisor.messages || [];
    let h = `<div class="view-head"><h1 class="display">军师在听</h1><p class="sub">先说事，再说情绪。不读心，只给能走的下一步。</p></div>`;
    if (!msgs.length && !A.loading && !A.error) h += heroHtml();
    h += `<div class="chat" id="chat">${msgs.map((m, i) => renderMsg(m, i)).join('')}`;
    if (A.loading && !A.raw) h += `<div class="typing-bubble"><i></i><i></i><i></i></div>`;
    h += `</div>`;
    if (A.error) h += `<div style="margin-top:12px">${errorHtml(A.error, 'advisor:retry')}</div>`;
    h += composerHtml();
    $('#view-advisor').innerHTML = h;
    autosize($('#advisorInput'));
  }

  let streamRaf = 0;
  function appendStreamingBubble() {
    const chat = $('#chat'); if (!chat) return;
    const tb = chat.querySelector('.typing-bubble'); if (tb) tb.remove();
    const wrap = document.createElement('div');
    wrap.className = 'msg ai'; wrap.id = 'streamMsg';
    wrap.innerHTML = `<div class="ai-mark">师</div><div class="ai-body"><div class="bubble md" id="streamBubble"></div></div>`;
    chat.appendChild(wrap);
  }
  function pushStream(full) {
    S.advisor.raw = full;
    if (streamRaf) return;
    streamRaf = requestAnimationFrame(() => {
      streamRaf = 0;
      const el = $('#streamBubble'); if (!el) return;
      const stick = nearBottom();
      el.innerHTML = md(S.advisor.raw);
      if (stick) scrollBottom(false);
    });
  }

  async function sendAdvisor(text) {
    const A = S.advisor;
    text = String(text || '').trim();
    if (A.loading) { toast('军师还在回答，稍等一下'); return; }
    if (!text) { toast('先说点什么吧'); return; }
    if (!hasApi()) { promptApi(); return; }
    D.advisor.messages.push({ role: 'user', content: text });
    D.advisor.draft = '';
    store.save();
    A.error = ''; A.raw = '';
    await runAdvisor();
  }

  async function runAdvisor() {
    const A = S.advisor;
    A.loading = true; A.raw = ''; A.error = '';
    const ctrl = new AbortController(); A.abort = ctrl;
    renderAdvisor();
    requestAnimationFrame(() => scrollBottom(false));
    const msgs = D.advisor.messages || [];
    const lastUser = ([...msgs].reverse().find((m) => m.role === 'user') || {}).content || '';
    let sys;
    try {
      sys = api.buildAdvisorSystem({ userText: lastUser, extraDoc: extraDocFor('advisor'), profile: D.profile, style: D.style });
    } catch (e) { sys = ''; }
    const history = msgs.slice(-16).map((m) => ({ role: m.role, content: m.content }));
    appendStreamingBubble();
    try {
      await api.streamChat({
        settings: D.settings, messages: [{ role: 'system', content: sys }].concat(history), signal: ctrl.signal,
        onDelta: (piece, full) => { if (!ctrl.signal.aborted) pushStream(full); },
      });
      const text = A.raw.trim();
      if (text) {
        D.advisor.messages.push({ role: 'assistant', content: text });
        addHistory({ type: 'advisor', title: lastUser.replace(/\s+/g, ' ').slice(0, 26) || '军师问答', raw: text });
        store.save();
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (A.raw.trim()) { D.advisor.messages.push({ role: 'assistant', content: A.raw.trim() }); store.save(); }
      } else {
        A.error = (err && err.message) || '请求失败，请稍后重试';
      }
    } finally {
      A.loading = false; A.abort = null; A.raw = '';
      if (S.tab === 'advisor') {
        renderAdvisor();
        if (A.error) requestAnimationFrame(() => scrollBottom(false));
        else if (nearBottom()) scrollBottom(false);
      }
    }
  }

  function stopAdvisor() {
    const A = S.advisor;
    if (A.abort) { try { A.abort.abort(); } catch (e) { /* ignore */ } }
  }

  /* =========================================================
     技能页
     ========================================================= */
  const DOC_CATS = ['全部', '话术编排', '场景指南', '关系知识', '接话公式', '核心心法', '接话示例'];

  function renderSkills() {
    const sk = S.skills;
    let h = `<div class="view-head"><h1 class="display">技能</h1><p class="sub">两套内置 Skill · ${DOCS.length} 篇参考指南。全部离线存在本机，生成时会按问题自动引用最相关的几篇。</p></div>`;
    h += segHtml('skills:seg', [['core', '核心技能'], ['docs', '参考指南']], sk.seg);
    if (S.extraDoc) {
      const d = docById(S.extraDoc.docId);
      if (d) h += `<div class="cite-banner">${ic('book', 17)}<span>已引用《${esc(d.title)}》到${S.extraDoc.tab === 'reply' ? '接话' : '军师'}</span><button data-act="cite:clear">移除</button></div>`;
    }
    h += sk.seg === 'core' ? skillCardsHtml() : docBrowserHtml();
    $('#view-skills').innerHTML = h;
  }

  function skillCardsHtml() {
    const cards = [
      { id: 'highEq', icon: 'chat', grad: 'grad-warm', goTab: 'reply', goLabel: '去接话' },
      { id: 'advisor', icon: 'compass', grad: 'grad-ink', goTab: 'advisor', goLabel: '去问军师' },
    ];
    let h = '';
    cards.forEach((c) => {
      const s = SK.skills[c.id];
      const n = DOCS.filter((d) => d.skill === c.id).length;
      h += `<article class="skill-card">
        <div class="skill-top"><div class="skill-ic ${c.grad}">${ic(c.icon, 23)}</div><div><h3>${esc(s.name)}</h3><p class="skill-tag">${esc(s.tagline)}</p></div></div>
        <p class="skill-desc">${esc(s.desc)}</p>
        <div class="skill-meta"><span class="pill live">● 已启用</span><span class="pill">SKILL.md 内置</span><span class="pill">${c.id === 'highEq' ? '接话页调用' : '军师页调用'}</span></div>
        <div class="skill-actions"><button class="cta cta-sm" data-act="go" data-tab="${c.goTab}">${c.goLabel}</button><button class="soft-btn" data-act="skills:read-skill" data-id="${c.id}">阅读规则</button><span class="pill" style="margin-left:auto">${n} 篇参考</span></div>
      </article>`;
    });
    h += `<div class="placeholder-tips" style="margin-top:14px"><div class="tips-title">${ic('info')} 这些技能怎么工作</div><ul>
      <li>每个问题只加载 1–3 篇最相关的参考，而不是把整个知识库塞给模型</li>
      <li>「高情商接话」负责接、推、挡、转、停；「狗头军师」负责情绪、事实与关系判断</li>
      <li>在「参考指南」里读任意一篇，并能一键引用到接话或军师</li>
    </ul></div>`;
    return h;
  }

  function docBrowserHtml() {
    return `<div class="search-box">${ic('search', 17)}<input id="docSearch" type="search" placeholder="搜索 ${DOCS.length} 篇指南：拒绝、邀约、吵架、依恋…" value="${esc(S.skills.q)}" autocomplete="off" enterkeyhint="search"></div>
      <div class="chips-scroll" style="margin:12px -16px 0;padding:2px 16px 4px">${DOC_CATS.map((c) => `<button class="chip ${S.skills.cat === c ? 'on' : ''}" data-act="skills:cat" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="doc-list" id="docList">${renderDocList()}</div>`;
  }

  function filteredDocs() {
    const q = (S.skills.q || '').trim().toLowerCase();
    return DOCS.filter((d) => {
      if (S.skills.cat !== '全部' && d.cat !== S.skills.cat) return false;
      if (!q) return true;
      return (d.title + ' ' + d.excerpt + ' ' + d.content).toLowerCase().includes(q);
    });
  }
  function renderDocList() {
    const list = filteredDocs();
    if (!list.length) return `<div class="empty">${ic('search')}没有找到相关指南。<br>换个关键词，或切到「全部」看看。</div>`;
    const filtering = !!(S.skills.q || '').trim() || S.skills.cat !== '全部';
    return `<div class="hint" style="margin:2px 2px 0">${filtering ? `找到 ${list.length} 篇` : `共 ${list.length} 篇指南`}</div>` + list.map((d, i) => `<button class="doc-item" data-act="skills:open" data-id="${d.id}">
      <span class="doc-main"><span class="cat-pill c${i % 2}">${esc(d.cat)}</span><span class="doc-title" style="display:block">${esc(d.title)}</span><span class="doc-ex">${esc(d.excerpt || '')}</span></span>${ic('chevron')}
    </button>`).join('');
  }

  function openDoc(id) {
    const d = docById(id); if (!d) return;
    let bodyMd = d.content.replace(/^#\s+[^\n]*\n+/, '');
    bodyMd = bodyMd.replace(/^(?:[ \t]*\n)*#{1,4}\s+([^\n]+)\n+/, (m, t) => (t.trim() === d.title.trim() ? '' : m));
    openSheet({
      title: d.title,
      sub: `${d.cat} · 约 ${d.content.length} 字`,
      body: `<div class="md doc-md">${md(bodyMd)}</div><p class="setting-note">来源：${esc(d.path)}（MIT 开源）</p>`,
      foot: `<button class="soft-btn" data-act="doc:cite" data-tab="advisor" data-id="${d.id}">引用到军师</button><button class="cta" data-act="doc:cite" data-tab="reply" data-id="${d.id}">引用到接话</button>`,
    });
  }

  function openSkillSheet(id) {
    const s = SK.skills[id]; if (!s) return;
    const refs = DOCS.filter((d) => d.skill === id);
    const goTab = id === 'highEq' ? 'reply' : 'advisor';
    openSheet({
      title: s.name,
      sub: s.tagline,
      body: `<div class="skill-meta" style="margin-bottom:12px"><span class="pill live">● 已启用</span><span class="pill">${id === 'highEq' ? '接话页默认调用' : '军师页默认调用'}</span></div>
        <div class="md">${md(s.desc)}</div>
        <div class="soft-card mt12"><div class="card-title" style="font-size:13px">核心规则（SKILL.md 全文）</div><div class="md mt8">${md(s.skill)}</div></div>
        <div class="soft-card mt12"><div class="card-title" style="font-size:13px">包含 ${refs.length} 篇参考</div><div class="chips mt8">${refs.map((d) => `<button class="chip" data-act="skills:open" data-id="${d.id}">${esc(d.title.length > 15 ? d.title.slice(0, 15) + '…' : d.title)}</button>`).join('')}</div></div>`,
      foot: `<button class="cta" data-act="go" data-tab="${goTab}">${id === 'highEq' ? '去接话' : '去问军师'}</button>`,
    });
  }

  function citeTo(tab, docId) {
    const d = docById(docId); if (!d) return;
    S.extraDoc = { tab, docId };
    closeSheet();
    S.tab = tab;
    renderTabbar();
    renderCurrentView();
    $('#topbar').innerHTML = topbarHtml();
    window.scrollTo({ top: 0 });
    toast(`已引用《${d.title.length > 12 ? d.title.slice(0, 12) + '…' : d.title}》到${tab === 'reply' ? '接话' : '军师'}，下次生成时生效`, 2600);
  }

  /* =========================================================
     档案页
     ========================================================= */
  function renderMemory() {
    const seg = S.memory.seg || 'profile';
    let h = `<div class="view-head"><h1 class="display">档案</h1><p class="sub">你的档案、表达偏好与收藏都在这里，只保存在本机，随时可改可删。</p></div>`;
    h += segHtml('memory:seg', [['profile', '我的档案'], ['fav', '收藏'], ['history', '历史']], seg);
    h += seg === 'profile' ? renderProfilePanel() : seg === 'fav' ? renderFavPanel() : renderHistoryPanel();
    $('#view-memory').innerHTML = h;
  }

  function renderProfilePanel() {
    const p = D.profile, me = p.me || {};
    const hasMe = !!(me.mbti || me.strong || me.weak || (me.score !== '' && me.score != null));
    let h = `<section class="card profile-hero">
      <div class="ph-top">
        <div class="avatar">${me.mbti ? esc(me.mbti.slice(0, 1)) : '我'}</div>
        <div class="ph-main"><h3>我${me.mbti ? ' · ' + esc(me.mbti) : ''}${(me.score !== '' && me.score != null) ? `<span class="pill">自评 ${esc(me.score)}</span>` : ''}</h3><p>${hasMe ? '档案仅保存在本机，生成时自动带入' : '还没填写，军师只能靠猜'}</p></div>
        <button class="soft-btn ${hasMe ? '' : 'accent-soft'}" data-act="memory:edit-profile">${hasMe ? '编辑' : '建档'}</button>
      </div>
      <div class="kv">
        <div class="kv-row"><span class="kv-k">优势</span><span class="kv-v ${me.strong ? '' : 'muted'}">${me.strong ? esc(me.strong) : '—'}</span></div>
        <div class="kv-row"><span class="kv-k">短板</span><span class="kv-v ${me.weak ? '' : 'muted'}">${me.weak ? esc(me.weak) : '—'}</span></div>
        <div class="kv-row"><span class="kv-k">经过</span><span class="kv-v ${p.story ? '' : 'muted'}">${p.story ? esc(p.story) : '—'}</span></div>
        <div class="kv-row"><span class="kv-k">目标</span><span class="kv-v ${p.goal ? '' : 'muted'}">${p.goal ? esc(p.goal) : '—'}</span></div>
        <div class="kv-row"><span class="kv-k">情绪</span><span class="kv-v ${p.emotion ? '' : 'muted'}">${p.emotion ? esc(p.emotion) : '—'}</span></div>
      </div>
    </section>`;

    const ts = p.targets || [];
    h += `<div class="sec-head"><h3>对象档案</h3><button class="mini-link" data-act="memory:edit-profile">${ic('edit', 14)} 编辑</button></div>`;
    if (!ts.length) h += `<button class="add-target" data-act="memory:edit-profile">${ic('plus', 16)} 添加对象 A</button>`;
    else {
      h += ts.map((t, i) => `<article class="card target-card">
        <div class="avatar alt sm">${esc((t.name || '?').slice(0, 1))}</div>
        <div class="tc-main"><div class="tc-name">${esc(t.name || ('对象' + 'ABCDEFGH'[i % 8]))}${t.rel ? `<span class="pill accent">${esc(t.rel)}</span>` : ''}</div>
        <div class="tc-sub">${esc([t.mbti && 'MBTI ' + t.mbti, (t.score !== '' && t.score != null) && '自评 ' + t.score, t.note].filter(Boolean).join(' · ') || '信息很少，军师会先问关键项')}</div></div>
        <button class="icon-btn" data-act="memory:edit-profile" aria-label="编辑对象档案">${ic('edit', 16)}</button>
      </article>`).join('');
      h += `<button class="add-target" data-act="memory:edit-profile">${ic('plus', 16)} 添加 / 编辑对象</button>`;
    }

    h += `<section class="card row-card" style="margin-top:12px"><div><div class="row-t">分析时带上我的档案</div><div class="row-s">关闭后军师不会主动使用这些信息，但你仍可在对话里告诉它。</div></div><button class="switch ${p.use ? 'on' : ''}" data-act="memory:toggle-use" role="switch" aria-checked="${p.use}"><i></i></button></section>`;

    h += `<section class="card" style="margin-top:12px">
      <div class="card-title">我的表达偏好</div>
      <p class="card-sub">在接话结果下点「太正式了 / 有点卑微 / 很像我」，这里会自动积累，下一批回复会更像你。</p>
      <div class="chips" style="margin-top:12px">${STYLE_TAGS.map((t) => `<button class="chip ${D.style.tags.includes(t) ? 'on' : ''}" data-act="style:toggle" data-val="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <div class="field" style="margin-top:14px"><div class="field-label">补充说明</div><textarea id="styleNote" class="ta" rows="2" data-style="note" placeholder="例：我平时说话比较短，爱用「哈哈」，不用表情包">${esc(D.style.note)}</textarea></div>
      <div class="field" style="margin-top:12px"><div class="field-label">别这么说（禁用词或句式）</div><input id="styleAvoid" class="inp" data-style="avoid" placeholder="例：别用「呢」「哦」「亲爱的」" value="${esc(D.style.avoid)}" autocomplete="off"></div>
    </section>`;
    return h;
  }

  function renderFavPanel() {
    const favs = D.favorites || [];
    if (!favs.length) return `<div class="empty">${ic('heart')}还没有收藏的话术。<br>在接话结果里点「收藏」，好用的句子会留在这里。</div>`;
    return `<div class="sec-head"><h3>已收藏 ${favs.length} 条</h3><button class="mini-link danger-t" data-act="fav:clear">清空</button></div>` +
      favs.map((f) => `<article class="card fav-card">
        <p class="fav-text">${esc(f.text)}</p>
        <div class="fav-meta">${f.tag ? `<span class="tone-tag">${esc(f.tag)}</span>` : ''}<span class="fav-time">${fmtTime(f.createdAt)}</span>
        <button class="soft-btn accent-soft" data-act="fav:copy" data-id="${f.id}">${ic('copy', 14)} 复制</button>
        <button class="icon-btn" data-act="fav:del" data-id="${f.id}" aria-label="删除收藏" style="width:34px;height:34px">${ic('trash', 15)}</button></div>
      </article>`).join('');
  }

  function renderHistoryPanel() {
    const hs = D.history || [];
    const ap = purgeConfig();
    const autoTip = ap.enabled ? `<p class="row-hint" style="margin:-2px 0 10px">${ic('clock', 13)} 每 ${ap.minutes} 分钟自动清空一次，约 ${fmtSpan(purgeLeftMs())}后清空。</p>` : '';
    if (!hs.length) return `<div class="empty">${ic('clock')}还没有记录。<br>每次生成的结果会自动留在这里（最多 40 条）${ap.enabled ? `，并每 ${ap.minutes} 分钟自动清空` : ''}。</div>`;
    return `<div class="sec-head"><h3>最近 ${hs.length} 条</h3><button class="mini-link danger-t" data-act="hist:clear">清空</button></div>` + autoTip +
      hs.map((it) => `<button class="hist-item" data-act="hist:open" data-id="${it.id}">
        <span class="hist-ic ${it.type === 'advisor' ? 'advisor' : ''}">${ic(it.type === 'advisor' ? 'compass' : 'chat', 18)}</span>
        <span class="hist-main"><span class="hist-title" style="display:block">${esc(it.title || '未命名')}</span><span class="hist-sub" style="display:block">${it.type === 'advisor' ? '军师问答' : '接话'} · ${fmtTime(it.at)}</span></span>${ic('chevron')}
      </button>`).join('<div style="height:8px"></div>');
  }

  /* ---------- 档案编辑抽屉 ---------- */
  let pDraft = null;
  const MBTI_LIST = ['INTJ', 'INTP', 'ENTJ', 'ENTP', 'INFJ', 'INFP', 'ENFJ', 'ENFP', 'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ', 'ISTP', 'ISFP', 'ESTP', 'ESFP'];
  const REL_LIST = ['暧昧中', '追求中', '恋爱中', '异地', '前任', '朋友', '相亲对象', '同事', '冷战', '已分手', '婚姻中'];
  const TRAP_LIST = ['回避型', '焦虑型', '安全型', '忽冷忽热', '很忙', '慢热', '主动', '礼貌客气'];

  function openProfileSheet() {
    pDraft = JSON.parse(JSON.stringify(D.profile));
    if (!Array.isArray(pDraft.targets)) pDraft.targets = [];
    if (!pDraft.me) pDraft.me = { mbti: '', score: '', strong: '', weak: '' };
    openSheet({
      title: '我的档案',
      sub: '只保存在本机 · 不知道的可以留空，军师会先问关键项',
      body: profileFormHtml(),
      foot: `<button class="soft-btn" data-act="sheet:close">取消</button><button class="cta" data-act="profile:save">保存档案</button>`,
    });
  }

  function profileFormHtml() {
    const p = pDraft;
    const dl = `<datalist id="dlMbti">${MBTI_LIST.map((v) => `<option value="${v}">`).join('')}</datalist><datalist id="dlRel">${REL_LIST.map((v) => `<option value="${v}">`).join('')}</datalist>`;
    let h = dl;
    h += `<div class="form-sec"><div class="form-sec-title">我</div>
      <div class="form-grid">
        <div><div class="field-label">MBTI</div><input class="inp" data-pf="me.mbti" list="dlMbti" placeholder="选填" value="${esc(p.me.mbti || '')}" autocapitalize="characters" autocomplete="off"></div>
        <div><div class="field-label">自评 0–100</div><input class="inp" data-pf="me.score" type="number" inputmode="numeric" min="0" max="100" placeholder="选填" value="${esc(p.me.score == null ? '' : p.me.score)}"></div>
      </div>
      <div class="form-item"><div class="field-label">主要优势</div><textarea class="ta" rows="2" data-pf="me.strong" placeholder="例：情绪稳定、会倾听、生活有趣">${esc(p.me.strong || '')}</textarea></div>
      <div class="form-item"><div class="field-label">主要短板</div><textarea class="ta" rows="2" data-pf="me.weak" placeholder="例：容易焦虑、不太会主动、说话太直">${esc(p.me.weak || '')}</textarea></div>
    </div>`;

    h += `<div class="form-sec"><div class="form-sec-title">对象档案</div>`;
    if (!p.targets.length) h += `<p class="setting-note" style="margin:0 0 10px">还没有对象档案。可以添加一位正在心动、暧昧、交往或让你纠结的人。</p>`;
    p.targets.forEach((t, i) => {
      h += `<div class="target-edit">
        <div class="target-edit-head"><b>对象 ${String.fromCharCode(65 + i)}</b><button class="mini-link danger-t" data-act="profile:del-target" data-i="${i}">${ic('trash', 13)} 删除</button></div>
        <div class="form-grid">
          <div><div class="field-label">代号</div><input class="inp" data-pf="targets.${i}.name" placeholder="例：小鹿" value="${esc(t.name || '')}" autocomplete="off"></div>
          <div><div class="field-label">当前关系</div><input class="inp" data-pf="targets.${i}.rel" list="dlRel" placeholder="例：暧昧中" value="${esc(t.rel || '')}" autocomplete="off"></div>
        </div>
        <div class="form-grid" style="margin-top:10px">
          <div><div class="field-label">MBTI</div><input class="inp" data-pf="targets.${i}.mbti" list="dlMbti" placeholder="选填" value="${esc(t.mbti || '')}" autocapitalize="characters" autocomplete="off"></div>
          <div><div class="field-label">自评 0–100</div><input class="inp" data-pf="targets.${i}.score" type="number" inputmode="numeric" min="0" max="100" placeholder="选填" value="${esc(t.score == null ? '' : t.score)}"></div>
        </div>
        <div class="form-item"><div class="field-label">备注</div><input class="inp" data-pf="targets.${i}.note" placeholder="例：认识两个月，最近回复变慢，但会主动分享日常" value="${esc(t.note || '')}"></div>
      </div>`;
    });
    h += `<button class="add-target" data-act="profile:add-target">${ic('plus', 16)} 添加对象</button></div>`;

    h += `<div class="form-sec"><div class="form-sec-title">关系经过与当前状态</div>
      <div class="form-item"><div class="field-label">关系经过</div><textarea class="ta" rows="3" data-pf="story" placeholder="怎么认识的、多久了、最近三件关键事、联系与双方投入…">${esc(p.story || '')}</textarea></div>
      <div class="form-item"><div class="field-label">当前目标</div><input class="inp" data-pf="goal" placeholder="例：推进 / 确认 / 修复 / 比较选择 / 退出" value="${esc(p.goal || '')}"></div>
      <div class="form-item"><div class="field-label">现在最难受的点（可带强度 0–10）</div><input class="inp" data-pf="emotion" placeholder="例：对方回得很慢，焦虑 7/10；今晚必须回一句话" value="${esc(p.emotion || '')}"></div>
    </div>`;
    return h;
  }

  function setPath(obj, path, val) {
    const keys = path.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (cur[k] == null) cur[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
      cur = cur[k];
    }
    cur[keys[keys.length - 1]] = val;
  }
  function collectProfileDraft() {
    $$('#sheetBody [data-pf]').forEach((inp) => { setPath(pDraft, inp.dataset.pf, inp.value); });
  }
  function rerenderSheetBody(keepScroll) {
    const body = $('#sheetBody'); if (!body) return;
    const top = keepScroll ? body.scrollTop : 0;
    body.innerHTML = profileFormHtml();
    if (keepScroll) body.scrollTop = top;
  }
  function saveProfileDraft() {
    collectProfileDraft();
    const p = pDraft;
    const clean = (v) => String(v == null ? '' : v).trim();
    const targets = (p.targets || []).map((t) => ({
      name: clean(t.name), rel: clean(t.rel), mbti: clean(t.mbti).toUpperCase(), score: clean(t.score), note: clean(t.note),
    })).filter((t) => t.name || t.rel || t.mbti || t.note || t.score !== '');
    const me = { mbti: clean(p.me.mbti).toUpperCase(), score: clean(p.me.score), strong: clean(p.me.strong), weak: clean(p.me.weak) };
    D.profile = Object.assign({}, D.profile, { me, targets, story: clean(p.story), goal: clean(p.goal), emotion: clean(p.emotion) });
    store.save();
    closeSheet();
    if (S.tab === 'memory') renderMemory(); else if (S.tab === 'advisor') renderAdvisor();
    toast('档案已保存');
  }

  /* =========================================================
     设置页
     ========================================================= */
  function rowBtn(act, icon, label, cls) {
    return `<button class="row row-btn ${cls || ''}" data-act="${act}">${ic(icon, 18)}<span>${label}</span><span class="row-arrow">${ic('chevron')}</span></button>`;
  }

  function renderSettings() {
    const st = D.settings;
    const prov = api.PROVIDERS[st.provider] || api.PROVIDERS.custom;
    const hasPass = !!D.security.hash;
    const tr = S.settings.testResult;
    const temp = Number(st.temperature);
    const tempShown = Number.isFinite(temp) ? temp.toFixed(2) : '0.85';
    const ap = purgeConfig();
    const apLeft = fmtSpan(purgeLeftMs());

    let h = `<div class="view-head"><h1 class="display">设置</h1><p class="sub">API、安全与外观。所有配置只保存在这台设备上，请求从手机直连你填写的服务。</p></div>`;

    h += `<section class="card group">
      <div class="group-title">${ic('sparkle', 15)} API 服务</div>
      <div class="row stack"><label class="row-label" for="providerSel">服务商</label>
        <select class="sel" id="providerSel">${Object.keys(api.PROVIDERS).map((k) => `<option value="${k}" ${k === st.provider ? 'selected' : ''}>${esc(api.PROVIDERS[k].name)}</option>`).join('')}</select>
        <p class="row-hint">${esc(prov.note || '')}</p></div>
      <div class="row stack"><label class="row-label" for="setBaseUrl">API 地址（Base URL）</label>
        <input class="inp" id="setBaseUrl" data-set="baseUrl" value="${esc(st.baseUrl)}" placeholder="https://api.deepseek.com/v1" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="url"></div>
      <div class="row stack"><label class="row-label" for="apiKeyInput">API Token</label>
        <div class="inp-wrap"><input class="inp" id="apiKeyInput" type="${S.settings.showKey ? 'text' : 'password'}" data-set="apiKey" value="${esc(st.apiKey)}" placeholder="sk-…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"><button class="icon-btn in-abs" style="border:0;background:transparent" data-act="settings:toggle-key" aria-label="显示或隐藏 Token">${ic(S.settings.showKey ? 'eyeOff' : 'eye', 18)}</button></div>
        <p class="row-hint">只保存在本机，仅随请求发送给你填写的 API 服务商。</p></div>
      <div class="row stack"><label class="row-label" for="setModel">对话模型</label>
        <input class="inp" id="setModel" data-set="model" list="modelList" value="${esc(st.model)}" placeholder="例：deepseek-chat" autocapitalize="off" autocorrect="off" spellcheck="false">
        <datalist id="modelList">${(prov.models || []).map((m) => `<option value="${esc(m)}">`).join('')}</datalist></div>
      <div class="row stack"><label class="row-label" for="setVision">截图识别模型（看图用）</label>
        <input class="inp" id="setVision" data-set="visionModel" list="visionList" value="${esc(st.visionModel)}" placeholder="留空则不支持识别聊天截图" autocapitalize="off" autocorrect="off" spellcheck="false">
        <datalist id="visionList">${(prov.vision || []).map((m) => `<option value="${esc(m)}">`).join('')}</datalist>
        <p class="row-hint">需要支持图片输入的模型，例如 qwen-vl-max、glm-4v-flash、gpt-4o-mini。</p></div>
      <div class="row"><div><div class="row-t">回复发散度</div><div class="row-s">越高越有创意，越低越稳妥</div></div>
        <div class="range-wrap"><input type="range" min="0" max="1.4" step="0.05" data-set="temperature" value="${Number.isFinite(temp) ? temp : 0.85}" aria-label="回复发散度"><span id="tempVal">${tempShown}</span></div></div>
      <details class="more"><summary>高级：自定义请求头（JSON）</summary>
        <textarea class="ta mt8" rows="2" data-set="customHeaders" placeholder='{"X-API-Password":"你的密码"}' spellcheck="false">${esc(st.customHeaders)}</textarea>
        <p class="row-hint">自建网关或中转站需要额外密码／请求头时填写，会随每次请求一起发送。</p></details>
      <div class="test-row"><button class="soft-btn accent-soft" data-act="settings:test" ${S.settings.testing ? 'disabled' : ''}>${S.settings.testing ? '<span class="spinner dark"></span> 测试中…' : '测试连接'}</button><span id="testStatus" class="test-status ${S.settings.testing ? 'run' : (tr ? (tr.ok ? 'ok' : 'err') : '')}">${S.settings.testing ? '正在测试连接…' : (tr ? esc(tr.msg).replace(/\n/g, '<br>') : '')}</span></div>
      ${tr && !tr.ok && tr.diag ? `<button class="link-btn" data-act="settings:copy-diag">复制诊断信息</button>` : ''}
      <details class="more"><summary>中转站 / 智谱连不上？搭一个免费反向代理</summary>
        <p class="row-hint" style="margin-top:8px">如果同一个地址和 Token 在电脑的接口工具里能用、这里却报“连接失败”，基本就是对方没开跨域（CORS），浏览器不允许网页直接连它。用你自己的免费转发脚本把结果带回来即可，Token 只经过你的代理：</p>
        <ol class="proxy-steps">
          <li>注册 Cloudflare（免费）→ 左侧 Workers &amp; Pages → 新建 Worker。</li>
          <li>清空模板，粘贴下面代码，把 <code>TARGET</code> 改成你的中转站地址（到 <code>/v1</code> 为止）。</li>
          <li>点「部署」，得到 <code>https://xxx.workers.dev</code>。</li>
          <li>回到这里：服务商选「自定义 / 中转站」，API 地址填这个 Worker 地址，Token、模型名照旧，再点「测试连接」。</li>
        </ol>
        <pre class="codebox" id="workerCode">${esc(api.WORKER_CODE)}</pre>
        <div class="code-actions"><button class="soft-btn accent-soft" data-act="settings:copy-worker">复制 Worker 代码</button><button class="soft-btn" data-act="settings:copy-deno">复制 Deno 版代码</button></div>
        <p class="row-hint">不想改代码：<code>TARGET</code> 随便填，在「高级：自定义请求头」里填 <code>{"X-Target-URL":"https://你的中转站/v1"}</code> 即可。若 <code>*.workers.dev</code> 在你的网络打不开，可给 Worker 绑定自己的域名，或改用 deno.com/deploy 的 Deno 版。官方服务商中 DeepSeek、通义千问、Kimi、OpenRouter 已实测支持浏览器直连；智谱官方接口目前不支持，需要走代理。</p>
      </details>
    </section>`;

    h += `<section class="card group">
      <div class="group-title">${ic('shield', 15)} 安全</div>
      <div class="row"><div><div class="row-t">应用锁密码</div><div class="row-s">${hasPass ? `已开启 · ${D.security.len} 位数字密码，打开 App 时需要输入` : '未设置。设置后打开 App 需先输入密码'}</div></div>
        <button class="soft-btn ${hasPass ? '' : 'accent-soft'}" data-act="security:set-pass">${hasPass ? '修改' : '设置'}</button></div>
      ${hasPass ? `<div class="row"><div><div class="row-t">切到后台自动锁定</div><div class="row-s">离开 App 后回来需要重新输入密码</div></div><button class="switch ${st.autoLock ? 'on' : ''}" data-act="security:toggle-autolock" role="switch" aria-checked="${st.autoLock}"><i></i></button></div>
      <button class="row row-btn danger-t" data-act="security:remove-pass">${ic('lock', 18)}<span>关闭应用锁</span></button>` : ''}
      <p class="row-hint" style="padding-top:10px;border-top:1px solid var(--line)">密码只以加盐哈希保存在本机，用于打开时的隐私遮挡，不会加密 API Token。请同时开启手机锁屏密码。</p>
      <div class="row"><div><div class="row-t">每 ${ap.minutes} 分钟自动清空历史</div><div class="row-s">${ap.enabled ? `已开启 · 约 ${apLeft}后自动清空一次` : '已关闭，历史记录会一直保留'}</div></div>
        <button class="switch ${ap.enabled ? 'on' : ''}" data-act="purge:toggle" role="switch" aria-checked="${ap.enabled}"><i></i></button></div>
      ${ap.enabled ? `<div class="row"><div><div class="row-t">清空时一并删除收藏</div><div class="row-s">关闭时只清历史与对话，收藏保留</div></div><button class="switch ${ap.clearFav ? 'on' : ''}" data-act="purge:toggle-fav" role="switch" aria-checked="${ap.clearFav}"><i></i></button></div>
      <p class="row-hint">清空范围：生成历史、军师对话、接话输入与当前结果${ap.clearFav ? '、收藏' : ''}；设置、应用锁、我的档案与表达偏好不会被清空。App 打开期间到点自动清空；未打开时，下次打开会立即补清。</p>
      ${rowBtn('purge:now', 'trash', '立即清空历史记录', 'danger-t')}` : ''}
    </section>`;

    h += `<section class="card group">
      <div class="group-title">${ic('moon', 15)} 外观</div>
      <div class="seg seg-full" style="margin-bottom:4px">${[['light', '浅色'], ['dark', '深色'], ['auto', '跟随系统']].map(([v, l]) => `<button class="seg-btn ${st.theme === v ? 'on' : ''}" data-act="settings:theme" data-val="${v}">${l}</button>`).join('')}</div>
    </section>`;

    h += `<section class="card group">
      <div class="group-title">${ic('download', 15)} 数据</div>
      ${rowBtn('data:export', 'download', '导出备份（JSON）')}
      ${rowBtn('data:import', 'upload', '导入备份')}
      ${rowBtn('data:clear', 'trash', '清空全部数据', 'danger-t')}
      <p class="row-hint" style="padding-top:10px">备份文件包含 API Token、档案、收藏与历史，请只保存在自己的设备上。</p>
    </section>`;

    h += `<section class="card group">
      <div class="group-title">${ic('info', 15)} 关于</div>
      <div class="about-row"><b>高情商军师 1.0.11</b><br>把「高情商接话系统」与「狗头军师」两套开源 Skill 装进手机：贴入对方的话或聊天截图，生成 10 条能直接发的回复参考；也能建档分析关系、给出下一步。</div>
      <div class="about-row"><b>技能来源：</b>high-eq-reply-system · goutoujunshi（均为 MIT 开源许可）。内置 ${DOCS.length} 篇参考文档，生成时按需引用其中 1–3 篇，不批量塞给模型。</div>
      <div class="about-row"><b>隐私：</b>没有账号、没有自建服务器。API Token、档案、收藏与历史只存在本机浏览器；回复由手机直接向你配置的 API 发起请求。</div>
      <div class="about-row"><b>安装到桌面：</b><ul class="install-steps">
        <li><i>1</i>iPhone：用 Safari 打开本页 → 底部「分享」→「添加到主屏幕」。</li>
        <li><i>2</i>Android：用 Chrome 打开 → 右上角菜单 →「安装应用 / 添加到主屏幕」。</li>
        <li><i>3</i>从主屏幕启动即为全屏 App，界面可离线打开（生成回复仍需联网）。</li>
      </ul></div>
      <div class="about-row" style="color:var(--text-3)">提醒：AI 建议仅供决策参考，不替代心理治疗、医疗、法律意见或紧急救助；如遇人身安全风险，请先联系可信的人与当地紧急服务。</div>
    </section>`;

    $('#view-settings').innerHTML = h;
  }

  async function runTest() {
    if (S.settings.testing) return;
    S.settings.testing = true; S.settings.testResult = null;
    renderSettings();
    try {
      const r = await api.testConnection(D.settings);
      S.settings.testResult = { ok: true, msg: '连接成功 · ' + (r.reply ? `模型回复「${r.reply.slice(0, 24)}」` : '接口已响应') };
    } catch (e) {
      S.settings.testResult = { ok: false, msg: (e && e.message) || '测试失败', diag: (e && e.diag) || '' };
    }
    S.settings.testing = false;
    if (S.tab === 'settings') renderSettings();
  }

  async function exportData() {
    const ok = await dialog({ title: '导出备份', text: '会把设置（含 API Token）、档案、收藏与历史打包成 JSON 文件。\n文件含敏感信息，请只保存在自己的设备上。', okText: '导出' });
    if (!ok) return;
    try {
      const blob = new Blob([JSON.stringify(D, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `junshi-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('备份已导出');
    } catch (e) { toast('导出失败，当前环境不支持下载'); }
  }

  async function handleImportFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data || typeof data !== 'object' || !data.settings) throw new Error('文件内容不是本应用的备份');
      const ok = await dialog({ title: '导入备份', text: '导入会覆盖本机当前的设置、档案、收藏与历史。确定继续？', okText: '导入并覆盖', danger: true });
      if (!ok) return;
      store.replace(data);
      toast('导入成功，正在重新载入…');
      setTimeout(() => location.reload(), 600);
    } catch (e) {
      toast('导入失败：' + (e && e.message ? e.message : '文件无法读取'));
    }
  }

  /* =========================================================
     应用锁
     ========================================================= */
  function lockHtml() {
    const n = D.security.len || 4;
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    return `<div class="lock-inner" id="lockInner">
      <div class="lock-mark"><img src="icons/icon-192.png" alt=""></div>
      <div class="lock-title">高情商军师</div>
      <div class="lock-sub">输入密码解锁</div>
      <div class="lock-dots" id="lockDots">${Array.from({ length: n }).map(() => '<i></i>').join('')}</div>
      <div class="lock-err" id="lockErr"></div>
      <div class="keypad">${keys.map((k) => k === '' ? '<span class="key ghost"></span>' : k === 'del' ? `<button class="key ghost" data-act="lock:key" data-k="del" aria-label="删除">${ic('backspace')}</button>` : `<button class="key" data-act="lock:key" data-k="${k}">${k}</button>`).join('')}</div>
      <button class="lock-forgot" data-act="lock:forgot">忘记密码？</button>
    </div>`;
  }
  function showLock() {
    const el = $('#lock');
    el.innerHTML = lockHtml();
    el.classList.remove('hidden');
    S.lock.buf = '';
  }
  function hideLock() { $('#lock').classList.add('hidden'); S.lock.buf = ''; }
  function updateLockDots() {
    $$('#lockDots i').forEach((d, i) => d.classList.toggle('on', i < S.lock.buf.length));
    const err = $('#lockErr'); if (err && S.lock.buf.length) err.textContent = '';
  }
  async function pressKey(k) {
    const L = S.lock;
    const len = D.security.len || 4;
    if (k === 'del') { L.buf = L.buf.slice(0, -1); updateLockDots(); return; }
    if (L.buf.length >= len) return;
    L.buf += k; haptic(8); updateLockDots();
    if (L.buf.length === len) {
      const hash = await sha256(D.security.salt + ':' + L.buf);
      if (hash === D.security.hash) {
        hideLock(); haptic(18);
        if (purgeNotice) { purgeNotice = false; toast('已按设定自动清空历史记录', 2400); }
        if (S.tab === 'advisor') renderAdvisor();
      } else {
        const err = $('#lockErr'); if (err) err.textContent = '密码不对，再试一次';
        const inner = $('#lockInner');
        if (inner) { inner.classList.remove('shake'); void inner.offsetWidth; inner.classList.add('shake'); }
        haptic([20, 40, 20]);
        L.buf = ''; setTimeout(updateLockDots, 220);
      }
    }
  }
  async function forgotPass() {
    const ok = await dialog({ title: '忘记密码', text: '密码无法找回。只能清空本机上的全部数据（含 API Token、档案、收藏与历史）后重新开始。', okText: '清空并重置', danger: true });
    if (!ok) return;
    store.reset();
    location.reload();
  }
  function openPassSheet() {
    openSheet({
      title: '设置应用锁密码',
      sub: '4–8 位数字 · 打开 App 时需要输入',
      body: `<div class="form-item"><div class="field-label">新密码</div><input id="pass1" class="inp pass-inp" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="new-password" placeholder="••••"></div>
        <div class="form-item"><div class="field-label">再输一次</div><input id="pass2" class="inp pass-inp" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="new-password" placeholder="••••"></div>
        <p class="setting-note">密码只以加盐哈希保存在本机，用于打开 App 时的隐私遮挡，不上传、不联网。忘记密码只能清空本地数据重置。</p>`,
      foot: `<button class="soft-btn" data-act="sheet:close">取消</button><button class="cta" data-act="pass:save">确认设置</button>`,
    });
  }
  async function savePass() {
    const a = (($('#pass1') || {}).value || '').trim();
    const b = (($('#pass2') || {}).value || '').trim();
    if (!/^\d{4,8}$/.test(a)) { toast('请输入 4–8 位数字密码'); return; }
    if (a !== b) { toast('两次输入的密码不一致'); return; }
    const salt = uid() + uid();
    const hash = await sha256(salt + ':' + a);
    D.security = { hash, salt, len: a.length };
    store.save();
    closeSheet();
    if (S.tab === 'settings') renderSettings();
    toast('应用锁已开启，下次打开需要输入密码');
  }

  /* =========================================================
     抽屉 / 历史详情
     ========================================================= */
  function openSheet({ title, sub, body, foot, kind }) {
    const root = $('#sheetRoot');
    root.innerHTML = `<div class="sheet-mask" data-act="sheet:close"></div>
      <section class="sheet" role="dialog" aria-modal="true">
        <div class="sheet-grip"></div>
        <div class="sheet-head"><div><h3>${esc(title || '')}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div><button class="icon-btn" data-act="sheet:close" aria-label="关闭">${ic('close', 17)}</button></div>
        <div class="sheet-body" id="sheetBody">${body || ''}</div>
        ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}
      </section>`;
    S.sheet = { title, kind: kind || '' };
    requestAnimationFrame(() => root.classList.add('open'));
    document.body.classList.add('no-scroll');
  }
  function closeSheet() {
    const root = $('#sheetRoot');
    if (!root || !S.sheet) return;
    S.sheet = null; pDraft = null;
    root.classList.remove('open');
    document.body.classList.remove('no-scroll');
    setTimeout(() => { if (!S.sheet) root.innerHTML = ''; }, 320);
  }
  function openHistorySheet(id) {
    const it = (D.history || []).find((x) => x.id === id); if (!it) return;
    openSheet({
      title: it.type === 'advisor' ? '军师问答' : '接话记录',
      sub: it.title + ' · ' + fmtTime(it.at),
      body: `<div class="md">${md(it.raw)}</div>`,
      foot: `<button class="soft-btn" data-act="hist:del" data-id="${it.id}">删除</button><button class="cta" data-act="hist:copy" data-id="${it.id}">复制全文</button>`,
      kind: 'history',
    });
  }

  /* =========================================================
     事件处理
     ========================================================= */
  function bindGlobal() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      handleAct(el.dataset.act, el.dataset, el, e);
    });
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', onKeydown);
    window.addEventListener('scroll', () => { const tb = $('#topbar'); if (tb) tb.classList.toggle('scrolled', window.scrollY > 4); }, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { S.hiddenAt = Date.now(); return; }
      if (S.hiddenAt && D.security.hash && D.settings.autoLock && Date.now() - S.hiddenAt > 2500) {
        if (S.lock.buf === '') showLock();
      }
      S.hiddenAt = 0;
    });
  }

  function onInput(e) {
    const t = e.target;
    if (!t) return;
    // 接话输入
    if (t.dataset && t.dataset.draft) {
      const key = t.dataset.draft;
      D.draft[key] = t.value;
      store.saveSoon();
      if (key === 'chatLog') {
        const p = parseChat(t.value);
        const hint = $('#chatHint'); if (hint) hint.innerHTML = chatHintHtml(t.value);
        if (p.lastOther && !(D.draft.lastMsg || '').trim()) {
          D.draft.lastMsg = p.lastOther;
          const f = $('#fLast'); if (f) f.value = p.lastOther;
        }
      }
      return;
    }
    // 军师输入框
    if (t.id === 'advisorInput') {
      D.advisor.draft = t.value;
      autosize(t);
      store.saveSoon();
      return;
    }
    // 表达偏好
    if (t.dataset && t.dataset.style) {
      D.style[t.dataset.style] = t.value;
      store.saveSoon();
      return;
    }
    // 文档搜索
    if (t.id === 'docSearch') {
      S.skills.q = t.value;
      const list = $('#docList'); if (list) list.innerHTML = renderDocList();
      return;
    }
    // 设置项
    if (t.dataset && t.dataset.set) {
      const key = t.dataset.set;
      if (key === 'temperature') {
        const v = clamp(Number(t.value), 0, 2);
        D.settings.temperature = v;
        const out = $('#tempVal'); if (out) out.textContent = v.toFixed(2);
      } else {
        D.settings[key] = t.value;
      }
      store.saveSoon();
      return;
    }
  }

  function onChange(e) {
    const t = e.target;
    if (!t) return;
    if (t.id === 'providerSel') {
      const key = t.value;
      const prov = api.PROVIDERS[key]; if (!prov) return;
      D.settings.provider = key;
      if (key !== 'custom') {
        D.settings.baseUrl = prov.baseUrl;
        D.settings.model = prov.model;
        D.settings.visionModel = prov.visionModel || '';
      }
      S.settings.testResult = null;
      store.save();
      renderSettings();
      toast(`已切换到 ${prov.name}`);
      return;
    }
    if (t.id === 'filePicker') {
      handleFiles(t.files);
      t.value = '';
      return;
    }
    if (t.id === 'importPicker') {
      handleImportFile(t.files && t.files[0]);
      t.value = '';
      return;
    }
  }

  function onKeydown(e) {
    if (e.key === 'Escape') { if (S.sheet) { closeSheet(); return; } }
    if (e.key === 'Enter' && e.target && e.target.id === 'advisorInput' && !e.shiftKey && !e.isComposing) {
      const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (!coarse) { e.preventDefault(); const v = e.target.value; if (v.trim()) sendAdvisor(v); }
    }
    if (e.key === 'Enter' && e.target && (e.target.id === 'fLast' || e.target.id === 'fIntent') && (e.metaKey || e.ctrlKey)) {
      e.preventDefault(); startReply(false);
    }
  }

  async function handleAct(act, ds, el, ev) {
    const R = S.reply, A = S.advisor;
    switch (act) {
      /* ---- 导航 ---- */
      case 'tab': switchTab(ds.tab); break;
      case 'go': switchTab(ds.tab); break;
      case 'sheet:close': closeSheet(); break;

      /* ---- 接话 ---- */
      case 'reply:mode':
        if (R.loading) { toast('正在生成中，稍等一下'); break; }
        D.draft.mode = ds.mode; store.save(); renderReply();
        break;
      case 'reply:clipboard': readClipboard(); break;
      case 'reply:example':
        D.draft.mode = 'text';
        D.draft.lastMsg = EXAMPLE.lastMsg; D.draft.rel = EXAMPLE.rel; D.draft.scene = EXAMPLE.scene; D.draft.intent = EXAMPLE.intent;
        store.save(); renderReply(); toast('已填入示例，可直接点「生成 10 条回复」');
        break;
      case 'reply:pick-image':
        if (R.images.length >= 3) { toast('最多 3 张截图，先移除一张'); break; }
        $('#filePicker').click();
        break;
      case 'reply:remove-image':
        R.images.splice(Number(ds.i), 1); renderReply();
        break;
      case 'reply:generate': startReply(false); break;
      case 'reply:again': startReply(true); break;
      case 'reply:stop': stopReply(); break;
      case 'reply:reset': resetReply(); break;
      case 'reply:copy': {
        const it = R.parsed && R.parsed.items[Number(ds.idx)]; if (!it) break;
        const ok = await copy(it.plain); toast(ok ? '已复制，去微信粘贴吧' : '复制失败，请长按文字手动复制');
        break;
      }
      case 'reply:save': {
        const idx = Number(ds.idx); const it = R.parsed && R.parsed.items[idx]; if (!it || R.faved.has(idx)) break;
        D.favorites.unshift({ id: uid(), text: it.plain, tag: it.tag, createdAt: Date.now() });
        if (D.favorites.length > 120) D.favorites.length = 120;
        R.faved.add(idx); store.save(); scheduleResultUpdate(); toast('已收藏，可在「档案 → 收藏」查看');
        break;
      }
      case 'reply:like': {
        const idx = Number(ds.idx); const it = R.parsed && R.parsed.items[idx]; if (!it) break;
        if (!R.liked.has(idx)) {
          R.liked.add(idx); addStyleTag('保持这种口吻');
          toast('已记住：这种口吻更像你', 1800);
          scheduleResultUpdate();
        }
        break;
      }
      case 'reply:feedback': {
        const label = ds.val; const tag = FEEDBACK_MAP[label]; if (!tag) break;
        R.fb.add(label); addStyleTag(tag);
        if (label === '很像我') addStyleTag('保持这种口吻');
        toast(`已记下「${label}」，下一批会更贴近你`, 1700);
        scheduleResultUpdate();
        break;
      }
      case 'reply:copy-all': {
        const p = R.parsed; if (!p || !p.items.length) break;
        const text = p.items.map((it, i) => `${i + 1}. 【${it.tag}】${it.plain}`).join('\n');
        const ok = await copy(text); toast(ok ? `已复制全部 ${p.items.length} 条` : '复制失败');
        break;
      }
      case 'chip:rel': D.draft.rel = D.draft.rel === ds.val ? '' : ds.val; store.save(); renderReply(); break;
      case 'chip:scene': D.draft.scene = D.draft.scene === ds.val ? '' : ds.val; store.save(); renderReply(); break;
      case 'chip:tone': D.draft.tone = (ds.val === '自动' || D.draft.tone === ds.val) ? '' : ds.val; store.save(); renderReply(); break;
      case 'chip:position': D.draft.position = D.draft.position === ds.val ? '' : ds.val; store.save(); renderReply(); break;
      case 'chip:output': D.draft.output = ds.val === 'dual' ? 'dual' : 'ten'; store.save(); renderReply(); break;

      /* ---- 军师 ---- */
      case 'advisor:quick': {
        const q = ds.q || '';
        if (!q.trim()) break;
        if (/[：:]\s*$/.test(q)) {
          D.advisor.draft = q; store.save();
          const ta = $('#advisorInput'); if (ta) { ta.value = q; autosize(ta); ta.focus(); }
          toast('把这句话补在后面，再点发送');
        } else {
          if (!hasApi()) { promptApi(); break; }
          sendAdvisor(q);
        }
        break;
      }
      case 'advisor:send':
        if (A.loading) { stopAdvisor(); break; }
        { const ta = $('#advisorInput'); sendAdvisor(ta ? ta.value : ''); }
        break;
      case 'advisor:retry': {
        const ms = D.advisor.messages || [];
        if (A.loading) break;
        if (ms.length && ms[ms.length - 1].role === 'user') {
          const last = ms.pop(); A.error = ''; store.save(); sendAdvisor(last.content);
        }
        break;
      }
      case 'advisor:new': {
        if (A.loading) { toast('军师还在回答，稍等一下'); break; }
        if (!(D.advisor.messages || []).length) { toast('当前没有对话'); break; }
        const ok = await dialog({ title: '开始新对话？', text: '当前对话会从界面清空；已完成的问答仍保留在「档案 → 历史」里。', okText: '新对话' });
        if (ok) { D.advisor.messages = []; D.advisor.draft = ''; A.error = ''; store.save(); renderAdvisor(); window.scrollTo({ top: 0 }); }
        break;
      }
      case 'advisor:copy': {
        const m = (D.advisor.messages || [])[Number(ds.i)]; if (!m || m.role !== 'assistant') break;
        const ok = await copy(m.content); toast(ok ? '已复制' : '复制失败，请长按文字手动复制');
        break;
      }

      /* ---- 技能 ---- */
      case 'skills:seg': S.skills.seg = ds.val === 'docs' ? 'docs' : 'core'; renderSkills(); break;
      case 'skills:cat': S.skills.cat = ds.cat || '全部'; renderSkills(); break;
      case 'skills:open': openDoc(ds.id); break;
      case 'skills:read-skill': openSkillSheet(ds.id); break;
      case 'doc:cite': citeTo(ds.tab === 'advisor' ? 'advisor' : 'reply', ds.id); break;
      case 'cite:clear': S.extraDoc = null; renderCurrentView(); toast('已移除引用'); break;

      /* ---- 档案 ---- */
      case 'memory:seg': S.memory.seg = ['profile', 'fav', 'history'].includes(ds.val) ? ds.val : 'profile'; renderMemory(); break;
      case 'memory:edit-profile': openProfileSheet(); break;
      case 'memory:toggle-use': D.profile.use = !D.profile.use; store.save(); renderMemory(); break;
      case 'profile:add-target':
        collectProfileDraft();
        pDraft.targets.push({ name: '', rel: '', mbti: '', score: '', note: '' });
        rerenderSheetBody(true);
        break;
      case 'profile:del-target': {
        collectProfileDraft();
        const i = Number(ds.i);
        if (pDraft.targets[i]) pDraft.targets.splice(i, 1);
        rerenderSheetBody(true);
        break;
      }
      case 'profile:save': saveProfileDraft(); break;
      case 'style:toggle': {
        const v = ds.val; const arr = D.style.tags;
        const i = arr.indexOf(v);
        if (i >= 0) arr.splice(i, 1); else arr.push(v);
        store.save(); renderMemory();
        break;
      }
      case 'fav:copy': {
        const f = (D.favorites || []).find((x) => x.id === ds.id); if (!f) break;
        const ok = await copy(f.text); toast(ok ? '已复制' : '复制失败');
        break;
      }
      case 'fav:del': D.favorites = (D.favorites || []).filter((x) => x.id !== ds.id); store.save(); renderMemory(); break;
      case 'fav:clear': {
        const ok = await dialog({ title: '清空收藏？', text: '已收藏的 ' + (D.favorites || []).length + ' 条话术会被删除。', okText: '清空', danger: true });
        if (ok) { D.favorites = []; store.save(); renderMemory(); }
        break;
      }
      case 'hist:open': openHistorySheet(ds.id); break;
      case 'hist:copy': {
        const it = (D.history || []).find((x) => x.id === ds.id); if (!it) break;
        const ok = await copy(it.raw); toast(ok ? '已复制全文' : '复制失败');
        break;
      }
      case 'hist:del': {
        D.history = (D.history || []).filter((x) => x.id !== ds.id); store.save();
        closeSheet();
        if (S.tab === 'memory') renderMemory();
        break;
      }
      case 'hist:clear': {
        const ok = await dialog({ title: '清空历史？', text: '最近 ' + (D.history || []).length + ' 条生成记录会被删除，收藏不受影响。', okText: '清空', danger: true });
        if (ok) { D.history = []; store.save(); renderMemory(); }
        break;
      }

      /* ---- 设置 ---- */
      case 'settings:toggle-key': S.settings.showKey = !S.settings.showKey; renderSettings(); break;
      case 'settings:test': runTest(); break;
      case 'settings:copy-diag': {
        const d = S.settings.testResult && S.settings.testResult.diag;
        if (!d) { toast('先点一次「测试连接」才有诊断信息'); break; }
        copy(d).then((ok) => toast(ok ? '诊断信息已复制' : '复制失败，请手动截图'));
        break;
      }
      case 'settings:copy-worker': copy(api.WORKER_CODE).then((ok) => toast(ok ? 'Worker 代码已复制' : '复制失败')); break;
      case 'settings:copy-deno': copy(api.DENO_CODE).then((ok) => toast(ok ? 'Deno 版代码已复制' : '复制失败')); break;
      case 'settings:theme': D.settings.theme = ['light', 'dark', 'auto'].includes(ds.val) ? ds.val : 'auto'; store.save(); applyTheme(); renderSettings(); break;
      case 'security:set-pass': openPassSheet(); break;
      case 'security:toggle-autolock': D.settings.autoLock = !D.settings.autoLock; store.save(); renderSettings(); break;
      case 'security:remove-pass': {
        const ok = await dialog({ title: '关闭应用锁？', text: '关闭后打开 App 不再需要密码。', okText: '关闭', danger: true });
        if (ok) { D.security = { hash: '', salt: '', len: 0 }; store.save(); renderSettings(); toast('已关闭应用锁'); }
        break;
      }
      case 'pass:save': savePass(); break;
      case 'purge:toggle': {
        const cur = purgeConfig();
        const nextAp = Object.assign({}, D.autoPurge, { enabled: !cur.enabled, minutes: cur.minutes, lastAt: Date.now() });
        delete nextAp.hours;
        D.autoPurge = nextAp;
        store.save(); renderSettings();
        toast(!cur.enabled ? `已开启：每 ${cur.minutes} 分钟自动清空历史` : '已关闭自动清空，历史会一直保留');
        break;
      }
      case 'purge:toggle-fav': {
        const cur = purgeConfig();
        D.autoPurge = Object.assign({}, D.autoPurge, { clearFav: !cur.clearFav });
        store.save(); renderSettings();
        break;
      }
      case 'purge:now': {
        const cfg = purgeConfig();
        const n = (D.history || []).length;
        const favN = (D.favorites || []).length;
        const ok = await dialog({
          title: '立即清空历史记录？',
          text: `会清空 ${n} 条生成历史、军师对话、接话输入与当前结果` + (cfg.clearFav ? `，并删除全部 ${favN} 条收藏` : '（收藏保留）') + '。设置、应用锁与档案不受影响。',
          okText: '清空', danger: true,
        });
        if (ok) { purgeHistory(false); renderSettings(); toast('已清空历史记录'); }
        break;
      }
      case 'data:export': exportData(); break;
      case 'data:import': $('#importPicker').click(); break;
      case 'data:clear': {
        const ok = await dialog({ title: '清空全部数据？', text: '会删除本机上的 API Token、应用锁密码、档案、偏好、收藏与历史，且无法恢复。\n建议先导出备份。', okText: '全部清空', danger: true });
        if (ok) { store.reset(); location.reload(); }
        break;
      }

      /* ---- 应用锁 ---- */
      case 'lock:key': pressKey(ds.k); break;
      case 'lock:forgot': forgotPass(); break;
      default: break;
    }
  }

  /* 启动 */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
