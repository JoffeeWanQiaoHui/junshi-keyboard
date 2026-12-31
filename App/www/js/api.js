/* 高情商军师 · 模型接入层（OpenAI 兼容 /chat/completions，支持流式） */
(function () {
  'use strict';
  const JU = window.JU;
  const SK = window.SKILL_DATA;
  const DOC_MAP = {};
  SK.docs.forEach((d) => { DOC_MAP[d.id] = d; });

  const MAX_DOC = 6000; // 单篇参考文档注入上限（字符）

  /* ---------------- 服务商预设 ---------------- */
  const PROVIDERS = {
    deepseek: {
      name: 'DeepSeek 深度求索', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', visionModel: '',
      models: ['deepseek-chat', 'deepseek-reasoner'], vision: [],
      note: '性价比高、中文自然。文本模型不支持看图；要用聊天截图识别，请填写支持视觉的模型或换用通义千问。',
    },
    qwen: {
      name: '通义千问 · 阿里云百炼', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', visionModel: 'qwen-vl-max',
      models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwen-flash'], vision: ['qwen-vl-max', 'qwen-vl-plus'],
      note: '支持聊天截图识别（截图识别模型填 qwen-vl-max 或 qwen-vl-plus）。',
    },
    zhipu: {
      name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', visionModel: 'glm-4v-flash',
      models: ['glm-4-flash', 'glm-4-plus', 'glm-4-air', 'glm-4-flashx'], vision: ['glm-4v-flash', 'glm-4v-plus'],
      note: 'GLM-4V 系列支持聊天截图识别。注意：智谱官方接口目前不允许网页跨域（CORS）直连，测试连接大概率报“连接失败”，请改用 DeepSeek / 通义千问 / Kimi，或用下方「中转站连不上？」里的反向代理。',
    },
    moonshot: {
      name: 'Kimi · 月之暗面', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', visionModel: 'moonshot-v1-8k-vision-preview',
      models: ['moonshot-v1-8k', 'moonshot-v1-32k', 'kimi-latest'], vision: ['moonshot-v1-8k-vision-preview', 'moonshot-v1-32k-vision-preview'],
      note: '长上下文友好；模型名可手动改成控制台里的最新名称。',
    },
    openai: {
      name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', visionModel: 'gpt-4o-mini',
      models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'], vision: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
      note: '国内网络可能无法直连；可改用中转站地址（自定义）。',
    },
    openrouter: {
      name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'deepseek/deepseek-chat', visionModel: '',
      models: ['deepseek/deepseek-chat', 'openai/gpt-4o-mini', 'google/gemini-2.0-flash-001', 'anthropic/claude-3.5-sonnet'],
      vision: ['openai/gpt-4o-mini', 'google/gemini-2.0-flash-001'],
      note: '一个 Token 调多家模型；模型名写法为「厂商/模型」。',
    },
    custom: {
      name: '自定义 / 中转站', baseUrl: '', model: '', visionModel: '', models: [], vision: [],
      note: '填写任何 OpenAI 兼容接口地址即可，例如 https://your-gateway.com/v1。需要额外密码时在「高级：自定义请求头」里配置。若地址在电脑调试工具里能用、这里报“连接失败”，几乎都是该中转站不允许浏览器跨域（CORS），请用下方「中转站连不上？」的免费反向代理。',
    },
  };

  const docById = (id) => DOC_MAP[id] || null;
  const findDoc = (titlePart) => SK.docs.find((d) => d.title.includes(titlePart)) || null;

  /* ---------------- 按需加载参考文档（对应 Skill 的按需读取表） ---------------- */
  const ROUTES = [
    // 高情商接话
    { skill: 'highEq', kws: ['拒绝', '不想去', '借钱', '打探', '越界', '催', '推不掉', '不方便', '敷衍', '不回'], titles: ['高情商拒绝他人'] },
    { skill: 'highEq', kws: ['夸', '表扬', '认可', '赞美', '被肯定'], titles: ['万能夸人'] },
    { skill: 'highEq', kws: ['吵架', '冲突', '生气', '怼', '争', '吵起来', '阴阳', '挑衅'], titles: ['万能吵架技巧'] },
    { skill: 'highEq', kws: ['尴尬', '冷场', '救场', '没话说', '接不上', '社死'], titles: ['化解尴尬'] },
    { skill: 'highEq', kws: ['安慰', '难过', '情绪', '倾诉', '哭', '崩溃', '丧'], titles: ['为他人提供情绪价值'] },
    { skill: 'highEq', kws: ['逻辑', '表达', '汇报', '说不清', '梳理', '总结', '发言'], titles: ['提升表达逻辑性'] },
    { skill: 'highEq', kws: ['托人', '帮忙', '求人', '办事', '麻烦你'], titles: ['托人办事'] },
    { skill: 'highEq', kws: ['尬聊', '没话聊', '废话', '敷衍回复', '不知道聊什么'], titles: ['废话文学'] },
    // 狗头军师
    { skill: 'advisor', kws: ['喜欢', '心动', '暧昧', '追求', '追', '邀约', '约', '表白', '回消息', '冷淡', '复联', '相亲', '约会', '聊天', '聊'], titles: ['实战话术编排器', '场景感、松弛感与社交校准'] },
    { skill: 'advisor', kws: ['主动', '第一次见面', '见面', '接触', '肢体'], titles: ['主动表达、第一次见面与自然接触'] },
    { skill: 'advisor', kws: ['累', '忙', '取消', '拒绝', '不见', '敷衍', '投入', '值不值', '退出', '放弃', '止损', '失衡', '冷淡'], titles: ['关系投入校准'] },
    { skill: 'advisor', kws: ['分手', '复合', '背叛', '出轨', '信任', '修复', '冷战', '吵架'], titles: ['沟通、冲突与修复', '分手、背叛与关系修复'] },
    { skill: 'advisor', kws: ['依恋', '焦虑', '回避', '不安', '内耗', '情绪', '安全感'], titles: ['依恋理论与情绪调节'] },
    { skill: 'advisor', kws: ['mbti', '人格', '性格', 'i人', 'e人'], titles: ['MBTI、人格与伴侣匹配'] },
    { skill: 'advisor', kws: ['家暴', '威胁', '跟踪', '诈骗', '被骗', '安全', '犯法', '法律', 'pua', '操控'], titles: ['中国法律、安全与危机转介', 'PUA、操控知识与伦理替代'] },
    { skill: 'advisor', kws: ['婚姻', '结婚', '彩礼', '父母', '家务', '孩子', '房贷', '婆媳'], titles: ['婚姻、家庭与关系生命周期', '金钱、家务、育儿与双方家庭'] },
    { skill: 'advisor', kws: ['失恋', '痛苦', '孤独', '放不下', '难受', '练', '演练'], titles: ['实用练习与对话卡'] },
    { skill: 'advisor', kws: ['同性', '异地', '多元', '非单偶', '开放关系', '性别'], titles: ['多元关系与反刻板印象'] },
  ];

  function routeDocs(text, skillId) {
    const t = String(text || '').toLowerCase();
    const picks = [];
    for (const r of ROUTES) {
      if (r.skill !== skillId) continue;
      if (!r.kws.some((k) => t.includes(k.toLowerCase()))) continue;
      for (const kw of r.titles) {
        const d = findDoc(kw);
        if (d && !picks.includes(d)) picks.push(d);
      }
    }
    return picks.slice(0, skillId === 'advisor' ? 2 : 1);
  }

  /* ---------------- 提示词拼装 ---------------- */
  function docBlock(d) {
    let c = d.content;
    if (c.length > MAX_DOC) c = c.slice(0, MAX_DOC) + '\n（内容较长，已截取前半部分）';
    return `【参考 · ${d.title}】\n${c}`;
  }

  function styleBlock(style) {
    if (!style) return '';
    const L = [];
    const tags = (style.tags || []).filter(Boolean);
    if (tags.length) L.push('- 偏好：' + tags.join('、'));
    if (style.note && style.note.trim()) L.push('- 补充：' + style.note.trim());
    if (style.avoid && style.avoid.trim()) L.push('- 不要出现：' + style.avoid.trim());
    if (!L.length) return '';
    return `【用户的表达偏好（来自用户填写与反馈；自然贴近即可，不要机械模仿）】\n${L.join('\n')}`;
  }

  function profileBlock(profile) {
    if (!profile || !profile.use) return '';
    const L = [];
    const me = profile.me || {};
    const meParts = [];
    if (me.mbti) meParts.push('MBTI ' + me.mbti);
    if (me.score !== '' && me.score != null) meParts.push('主观自评 ' + me.score + '/100');
    if (me.strong) meParts.push('优势：' + me.strong);
    if (me.weak) meParts.push('短板：' + me.weak);
    if (meParts.length) L.push('- 我：' + meParts.join('；'));
    (profile.targets || []).forEach((t, i) => {
      const parts = [];
      if (t.mbti) parts.push('MBTI ' + t.mbti);
      if (t.score !== '' && t.score != null) parts.push('主观自评 ' + t.score + '/100');
      if (t.rel) parts.push('当前关系：' + t.rel);
      if (t.note) parts.push(t.note);
      if (parts.length || t.name) L.push(`- 对象${t.name || String.fromCharCode(65 + i)}：${parts.join('；') || '（信息待补充）'}`);
    });
    if (profile.story && profile.story.trim()) L.push('- 关系经过：' + profile.story.trim());
    if (profile.goal && profile.goal.trim()) L.push('- 当前目标：' + profile.goal.trim());
    if (profile.emotion && profile.emotion.trim()) L.push('- 当前情绪：' + profile.emotion.trim());
    if (!L.length) return '';
    return `【用户档案（用户自行填写，仅作背景；标注不详或缺失的不要编造）】\n${L.join('\n')}`;
  }

  const PROTOCOL_TEN = `【本次输出格式 · 必须严格遵守】
只输出以下四个板块，不要寒暄、不要复述任务、不要使用 Markdown 表格或代码块：

【判断】用一句话说明这轮该用的动作（接／推／挡／转／停，可组合）和核心理由，40 字以内；可顺带校准对方的真实意图（真心关心／例行客套／试探／敲打／甩锅／阴阳／打趣等）。
【10条回复】必须恰好 10 条，每条独占一行，格式固定为：
1. 【标签】正文
2. 【标签】正文
（依次到 10）
【发送建议】1–2 句：什么时候发、发完怎么接（对方积极／含糊／不回时分别怎么办）。
【慎用】1 句：哪条在什么情况下别发，或"千万别加"的话；没有就写"无"。

【10 条的质量要求】
- 每条开头的标签从这些里选：【简短自然】【稳重得体】【轻松幽默】【共情接住】【温柔体贴】【立边界】【转折推进】【主动邀约】【克制收尾】【自嘲化解】【真诚直接】【高情商拒绝】【留白】【反问试探】【给台阶】等，按实际策略标注。
- 10 条必须策略明显不同，禁止同义改写凑数；至少覆盖：简短、稳重、幽默、共情、立边界、推进 六类。
- 每条 1–3 句，是用户真的会在微信里发出去的话：口语、自然、有分寸；不写"我理解您的意思"这类客服腔，不写成小作文或排比句，不堆感叹号。
- 长度贴合对方：对方一句话，默认不回一段话；像用户平时的口吻（有表达偏好时优先遵循）。
- 不替用户擅自道歉、认责、感谢、承诺、原谅或安排行动，除非用户明确要求。
- 允许适度主动和推进，但保留边界与退路；拒绝类场景先护边界，不卑微。
- 信息不足时不要停下来提问：按最可能的情境先给 10 条，并在【发送建议】里用一句话点出最关键的不确定点。`;

  const PROTOCOL_DUAL = `【本次输出格式 · 必须严格遵守】
只输出以下板块，不要寒暄、不要使用 Markdown 表格：
【判断】一句话：本轮动作（接／推／挡／转／停）+ 对方真实意图校准 + 关键理由，60 字以内。
【简单版】短、自然，可直接发送或当场说，1–2 句。
【润色版】有自然过渡和完整逻辑，完成"接住对方 → 保护位置 → 转向共同视角或结果"，2–4 句但不要臃肿。
【不要加】仅在追加内容会导致认责、失位、泄露或过度承诺时出现；没有就不写这一板块。
【可加一句】可选：后续分支或一个小提醒，1 句。`;

  const ADVISOR_PROTOCOL = `【本应用的回复要求（优先于以上通用格式）】
- 这是手机聊天界面：结论先行，再展开分析；用简洁的小标题、加粗和短列表组织，避免长篇大论和重复。
- 用户只问"这句怎么回"时，第一屏先给一条可以直接复制的成品（用 Markdown 引用块 > 单独成行），再写发送时机、主要代价和积极／含糊／不回应的后续。
- 每次分析遵循技能里的顺序：情绪落地 → 事实拆分 → 利益判断 → 明确建议 → 行动收束；有真实权衡时再给不超过三个版本（稳健／会撩／强势）。
- 需要可发送的成品（话术、邀约、回复）用引用块（> ）单独成段，方便复制。
- 不读心、不编造未知事实；不诊断、不保证结果；涉及安全风险先保安全。
- 不要输出"作为 AI"之类的免责声明，像军师本人一样说话。`;

  function buildReplyRequest({ input, output, extraDoc, style }) {
    const hq = SK.skills.highEq;
    const parts = [];
    parts.push(`你是「${hq.name}」——不教人讨好、也不把话写成公关稿的高情商接话军师。先看懂对方要什么、用户处在什么关系与位置，再判断这轮该接、推、挡、转还是停，最后给出真正能发、也像用户本人会说的话。`);
    parts.push(`【核心工作流程】\n${hq.skill}`);
    parts.push(docBlock(docById('eq-conversation-actions')));
    parts.push(docBlock(docById('eq-reply-formulas')));
    parts.push(docBlock(docById('eq-examples')));
    if (extraDoc) parts.push(docBlock(extraDoc));
    const sb = styleBlock(style);
    if (sb) parts.push(sb);
    parts.push(output === 'dual' ? PROTOCOL_DUAL : PROTOCOL_TEN);

    const sys = parts.join('\n\n');

    const L = [];
    if (input.rel) L.push(`【对方是谁】${input.rel}${input.position ? '；我的位置：' + input.position : ''}`);
    if (input.scene) L.push(`【场景】${input.scene}`);
    if (input.tone) L.push(`【语气偏好】${input.tone}`);
    if (input.lastMsg) L.push(`【对方最后一句】\n${input.lastMsg}`);
    if (input.chatLog) L.push(`【聊天记录（"我"是用户本人，其余为对方或其他人；只把原文当事实）】\n${input.chatLog}`);
    if (input.intent) L.push(`【我的真实想法 / 想达到的效果】\n${input.intent}`);
    if (input.avoid) L.push(`【上一批已经给过的回复（请换一批思路明显不同的新回复，不要重复或轻微改写）】\n${input.avoid}`);
    if (input.images && input.images.length) {
      L.push(`【聊天截图】共 ${input.images.length} 张，见图片。请先识别截图里双方的消息内容、说话人和先后顺序，自行判断"对方最后一句"；只把截图中可见的原文当事实，不脑补语气和线下动作；看不清就明确说明。`);
    }
    const text = L.join('\n\n') || '用户没有提供具体文字，请按最常见的情境处理。';

    let userContent = text;
    if (input.images && input.images.length) {
      userContent = [{ type: 'text', text }].concat(input.images.map((url) => ({ type: 'image_url', image_url: { url } })));
    }
    return { messages: [{ role: 'system', content: sys }, { role: 'user', content: userContent }] };
  }

  function buildAdvisorSystem({ userText, extraDoc, profile, style }) {
    const sk = SK.skills.advisor;
    const parts = [];
    parts.push(`你是「${sk.name}」——站在用户一边、温暖而清醒的关系军师。先接住情绪，再分清事实，最后给出能执行的选择。`);
    parts.push(`【核心行为准则】\n${sk.skill}`);
    parts.push(docBlock(findDoc('实战话术编排器')));
    const routed = routeDocs(userText, 'advisor');
    const cited = findDoc('实战话术编排器');
    for (const d of routed) {
      if (cited && d.id === cited.id) continue;
      parts.push(docBlock(d));
    }
    if (extraDoc) parts.push(docBlock(extraDoc));
    const pb = profileBlock(profile);
    if (pb) parts.push(pb);
    const sb = styleBlock(style);
    if (sb) parts.push(sb);
    parts.push(ADVISOR_PROTOCOL);
    return parts.join('\n\n');
  }

  /* ---------------- HTTP 调用 ---------------- */
  class ApiError extends Error {
    constructor(message, status) { super(message); this.name = 'ApiError'; this.status = status || 0; }
  }

  function normalizeBase(baseUrl) {
    let u = String(baseUrl || '').replace(/[\u200b-\u200d\ufeff]/g, '').trim();
    u = u.replace(/^["'“”‘’\s]+|["'“”‘’\s]+$/g, '');
    if (!u) return '';
    if (/^\/\//.test(u)) u = 'https:' + u;
    else if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) {
      // 只写了域名（api.deepseek.com/v1）时自动补 https://
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/|$)/i.test(u)) u = 'https://' + u;
    }
    return u;
  }

  function endpoint(baseUrl) {
    let u = normalizeBase(baseUrl);
    if (!u) return '';
    u = u.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(u)) return u;
    return u + '/chat/completions';
  }

  // 允许相对地址（如 /api/llm，由同源网关转发）
  function absUrl(url) {
    try {
      const base = typeof location !== 'undefined' ? location.href : undefined;
      return new URL(url, base);
    } catch (e) { return null; }
  }

  // 请求前先校验地址本身的问题（这类问题浏览器只会报 “Failed to fetch”，很容易误判成网络/CORS）
  function validateApiUrl(url) {
    const parsed = absUrl(url);
    if (!parsed) {
      throw new ApiError(`API 地址格式不对：「${url}」不是有效网址。\n请填写以 https:// 开头、以 /v1 结尾的接口地址，例如 https://api.deepseek.com/v1。`);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ApiError('API 地址只支持 http:// 或 https:// 开头，请检查是否填成了网页地址或其他链接。');
    }
    const pageHttps = typeof location !== 'undefined' && location.protocol === 'https:';
    if (pageHttps && parsed.protocol === 'http:') {
      throw new ApiError('连接失败：API 地址是 http:// 开头，而当前 App 运行在 https 页面，浏览器会直接拦截这种“混合内容”请求。\n解决：把 API 地址改成 https:// 开头；自建服务没有 HTTPS 的话，请用「中转站连不上？」里的反向代理。');
    }
    return parsed;
  }

  function diagText(err, url) {
    const page = typeof location !== 'undefined' ? location.origin : '-';
    const online = typeof navigator !== 'undefined' && 'onLine' in navigator ? String(navigator.onLine) : '未知';
    return [
      '【高情商军师 · 连接诊断】',
      '请求地址：' + url,
      '页面来源：' + page,
      '设备联网：' + online,
      '浏览器：' + (typeof navigator !== 'undefined' ? navigator.userAgent : '-'),
      '错误信息：' + (err ? (err.name + ': ' + err.message) : '无'),
    ].join('\n');
  }

  // 把浏览器的 “Failed to fetch / Load failed / NetworkError” 翻译成可执行的中文排查步骤
  function netError(err, url) {
    let host = url;
    try { const p = absUrl(url); if (p) host = p.host; } catch (e) { /* ignore */ }
    let e;
    if (String(url).startsWith('/')) {
      // 同源网关地址（/api/llm/...）：没有跨域问题，失败基本是网关没开或不在同一网络
      e = new ApiError('连接失败：连不上本站自带的转发接口 ' + url + '。\n请确认电脑上的「高情商军师」网关（start-gateway.bat）正在运行、手机和电脑连着同一个 Wi-Fi；如果是用隧道地址打开的，请确认隧道进程还活着。');
      e.diag = diagText(err, url);
      return e;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      e = new ApiError('连接失败：这台设备当前没有联网（系统报告离线）。连上 Wi-Fi 或移动网络后再试。');
    } else {
      e = new ApiError([
        `连接失败：请求没能到达 ${host}（不是 Token 或模型名的问题，请求还没到那一步）。`,
        `实际请求地址：${url}`,
        '',
        '常见原因（按可能性）：',
        '① 该服务不允许网页跨域（CORS）——中转站、自建网关最常见。判断方法：同一地址和 Token 在电脑上的接口调试工具里能用、这里报错，基本就是它。解决：展开下方「中转站连不上？」，复制代码搭一个免费反向代理，把 API 地址改成代理地址即可。',
        '② 手机网络到不了这个域名：比如地址写成 localhost / 127.0.0.1 / 内网 IP（在手机上指的是手机自己）、域名被网络屏蔽、开了 VPN 或拦截软件。换 4G/5G 或关掉代理再试。',
        '③ 地址写错：应以 https:// 开头、一般以 /v1 结尾，不要带网页路径或多余后缀。',
      ].join('\n'));
    }
    e.diag = diagText(err, url);
    return e;
  }

  function headersFor(settings) {
    const headers = { 'Content-Type': 'application/json' };
    if (settings.apiKey && settings.apiKey.trim()) headers['Authorization'] = 'Bearer ' + settings.apiKey.trim();
    const extra = (settings.customHeaders || '').trim();
    if (extra) {
      let obj;
      try { obj = JSON.parse(extra); } catch (e) { throw new ApiError('「自定义请求头」不是合法的 JSON，请到设置里检查格式，例如 {"X-API-Password":"***"}'); }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new ApiError('「自定义请求头」需要是一个 JSON 对象');
      Object.keys(obj).forEach((k) => { headers[k] = String(obj[k]); });
    }
    return headers;
  }

  // 隧道/代理/网关挂掉时，返回的往往是 HTML 错误页或空正文，而不是接口的 JSON
  function isHtmlLike(s) {
    return /^\s*(<!doctype|<html|<head|<body|<\?xml)/i.test(String(s || ''));
  }

  function parseApiMessage(detail) {
    if (!detail) return '';
    if (isHtmlLike(detail)) return '';
    try {
      const j = JSON.parse(detail);
      return (j.error && (j.error.message || j.error.msg || j.error.code)) || j.message || j.msg || '';
    } catch (e) {
      return String(detail).replace(/\s+/g, ' ').slice(0, 140);
    }
  }

  function httpError(status, detail) {
    let msg;
    const htmlPage = isHtmlLike(detail);
    const emptyBody = !String(detail || '').trim();
    if (status === 400) msg = '请求被拒绝（400）：参数格式或内容不被该模型支持';
    else if (status === 401) msg = 'API Token 无效或已过期（401），请到设置里检查 Token';
    else if (status === 402) msg = '账户余额不足（402），请先充值';
    else if (status === 403) msg = '没有访问权限（403）：请检查 Token 权限、模型名；经网关访问时还需有效的访问口令（刷新页面会自动同步）';
    else if (status === 404) msg = '接口地址或模型不存在（404），请检查 API 地址（通常以 /v1 结尾）和模型名';
    else if (status === 413) msg = '内容太长被拒绝（413），请精简聊天记录后重试';
    else if (status === 429) msg = '请求太频繁或额度已用尽（429），稍后再试';
    else if (status === 502 || status === 503 || status === 504) {
      if (emptyBody || htmlPage) {
        // 没有拿到接口返回的 JSON：说明请求没到模型服务，卡在网关/反向代理这一层
        msg = `服务暂时不可用（${status}）：没有收到网关或模型服务的响应。常见原因：服务器网关未启动或正在重启，或手机不在公司 Wi-Fi 内（内网地址只在公司网络可访问）。请检查网络后重试。`;
      } else {
        msg = `网关或模型服务暂时不可用（${status}），稍后再试`;
      }
    }
    else if (status >= 500) msg = `服务商暂时不可用（${status}），稍后再试`;
    else msg = `请求失败（${status}）`;
    const apiMsg = htmlPage ? '' : parseApiMessage(detail);
    return apiMsg ? `${msg}\n${apiMsg}` : msg;
  }

  const NETWORK_ERR = '连接失败：请检查网络与 API 地址，或该服务是否允许浏览器跨域访问（CORS）。若是中转站，可换用支持跨域的地址或自建反向代理。';

  // 设置页「中转站连不上？」里可一键复制的反向代理代码（Cloudflare Worker / Deno Deploy）
  const WORKER_CODE = `// 高情商军师 · 中转站反向代理（Cloudflare Worker，免费）
// 1) 打开 dash.cloudflare.com → Workers & Pages → 新建 Worker（Hello World 模板即可）
// 2) 清空编辑器，粘贴本代码；把下面 TARGET 改成你的中转站地址（到 /v1 为止）
// 3) 点「部署」，得到一个 https://xxx.workers.dev 地址
// 4) 回到 App「设置」：服务商选「自定义」，API 地址填这个 Worker 地址，Token 照旧（模型名不变）
// 说明：Worker 只是把请求原样转给中转站并把结果流式带回，不保存任何内容。
const TARGET = 'https://你的中转站域名/v1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-api-password, x-target-url',
};

export default {
  async fetch(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    let raw = (req.headers.get('x-target-url') || TARGET).trim();
    while (raw.endsWith('/')) raw = raw.slice(0, -1);
    const target = raw.endsWith('/chat/completions') ? raw : raw + '/chat/completions';
    const headers = new Headers(req.headers);
    ['host', 'origin', 'referer', 'x-target-url', 'cf-connecting-ip', 'cf-ipcountry', 'x-forwarded-for', 'x-real-ip'].forEach(function (k) { headers.delete(k); });
    const res = await fetch(target, { method: 'POST', headers: headers, body: req.body });
    const out = new Headers(CORS);
    out.set('Content-Type', res.headers.get('content-type') || 'application/json');
    out.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, headers: out });
  },
};`;

  const DENO_CODE = `// 备选：Deno Deploy 版（deno.com/deploy 免费，新建 Playground 粘贴并部署）
// 部署后得到 https://xxx.deno.dev，填到 App 的「API 地址」即可（TARGET 改成你的中转站地址）
const TARGET = 'https://你的中转站域名/v1';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-api-password, x-target-url',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  let raw = (req.headers.get('x-target-url') || TARGET).trim();
  while (raw.endsWith('/')) raw = raw.slice(0, -1);
  const target = raw.endsWith('/chat/completions') ? raw : raw + '/chat/completions';
  const headers = new Headers(req.headers);
  ['host', 'origin', 'referer', 'x-target-url', 'x-forwarded-for', 'x-real-ip'].forEach((k) => headers.delete(k));
  const res = await fetch(target, { method: 'POST', headers, body: req.body });
  const out = new Headers(CORS);
  out.set('Content-Type', res.headers.get('content-type') || 'application/json');
  return new Response(res.body, { status: res.status, headers: out });
});`;

  // 判断当前浏览器是否支持逐字流式读取（fetch 的 ReadableStream + TextDecoder）。
  // 老浏览器 / 部分 App 内置浏览器不支持，此时自动改为「整段生成」，不再抛错。
  function supportsStreaming() {
    try {
      return typeof ReadableStream !== 'undefined' && typeof TextDecoder !== 'undefined' &&
        typeof Response !== 'undefined' && 'body' in Response.prototype;
    } catch (e) { return false; }
  }

  const EMPTY_REPLY = '接口没有返回内容：可能是模型名不对、额度不足，或该模型不支持当前请求。可在设置里点「测试连接」排查。';

  async function streamChat({ settings, messages, signal, onDelta, model, whole }) {
    const url = endpoint(settings.baseUrl);
    if (!url) throw new ApiError('还没有配置 API 地址，请先到「设置」里填写');
    validateApiUrl(url);
    if (!settings.model && !model) throw new ApiError('还没有配置模型名称，请先到「设置」里填写');
    const headers = headersFor(settings);
    const temp = Number(settings.temperature);
    const canStream = supportsStreaming() && !whole;
    const body = {
      model: model || settings.model,
      messages,
      temperature: Number.isFinite(temp) ? JU.clamp(temp, 0, 2) : 0.85,
      stream: canStream,
    };

    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      throw netError(err, url);
    }
    if (!res.ok) {
      let detail = '';
      try { detail = await res.text(); } catch (e) { /* ignore */ }
      throw new ApiError(httpError(res.status, detail), res.status);
    }

    let full = '';
    // 把一条 choices[0]（流式 delta 或整段 message）并入结果
    const swallow = (j) => {
      if (!j || typeof j !== 'object') return;
      if (j.error) {
        const e = j.error;
        throw new ApiError(typeof e === 'string' ? e : (e.message || JSON.stringify(e)));
      }
      const ch = j.choices && j.choices[0];
      if (!ch) return;
      const d = ch.delta || ch.message || {};
      let piece = '';
      if (typeof d.content === 'string') piece = d.content;
      else if (Array.isArray(d.content)) piece = d.content.map((p) => (typeof p === 'string' ? p : p.text || '')).join('');
      else if (typeof d.text === 'string') piece = d.text;
      if (piece) { full += piece; onDelta(piece, full); }
    };
    const drinkSseLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line || line.startsWith(':') || !line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      let json; try { json = JSON.parse(payload); } catch (e) { return; }
      swallow(json);
    };
    // 整段文本兜底：可能是 JSON（非流式响应），也可能是没带 SSE 头的事件流
    const finishText = (rawText) => {
      let data = null;
      try { data = JSON.parse(rawText); } catch (e) { data = null; }
      if (data && typeof data === 'object') {
        if (data.error) {
          const st = res.status && res.status >= 400 ? res.status : 400;
          throw new ApiError(httpError(st, rawText || JSON.stringify(data)), st);
        }
        swallow(data);
        if (!full.trim()) throw new ApiError(EMPTY_REPLY);
        return { text: full };
      }
      String(rawText || '').split(/\r?\n/).forEach(drinkSseLine);
      if (!full.trim()) throw new ApiError(EMPTY_REPLY);
      return { text: full };
    };

    const retryWhole = () => streamChat({ settings, messages, signal, onDelta, model, whole: true });

    // 1) 服务端直接回 JSON（忽略 stream 参数，或我们发的是非流式请求）
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('application/json') && !ctype.includes('event-stream')) {
      let rawText = '', textErr = null;
      try { rawText = await res.text(); } catch (err) { if (err && err.name === 'AbortError') throw err; textErr = err; }
      if (textErr && !String(rawText || '').trim()) {
        if (!whole) return retryWhole();
        throw new ApiError('连接中断：读取返回内容时网络断开了，请稍后重试。');
      }
      return finishText(rawText);
    }

    // 2) 浏览器不支持流式读取 / 响应没有可读流：一次性读完再解析，绝不报「无法流式输出」
    if (!canStream || !res.body || typeof res.body.getReader !== 'function' || typeof TextDecoder === 'undefined') {
      let rawText = '', textErr = null;
      try { rawText = await res.text(); } catch (err) { if (err && err.name === 'AbortError') throw err; textErr = err; }
      if (textErr && !String(rawText || '').trim()) {
        if (!whole) return retryWhole();
        throw new ApiError('连接中断：读取返回内容时网络断开了，请稍后重试。');
      }
      return finishText(rawText);
    }

    // 3) 正常逐字流式读取
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '';
    let rawAll = '';
    let readErr = null;
    while (true) {
      let step;
      try {
        step = await reader.read();
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        readErr = err || new Error('stream read failed');
        break;
      }
      const { done, value } = step;
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      rawAll += chunk;
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        drinkSseLine(buf.slice(0, idx));
        buf = buf.slice(idx + 1);
      }
    }
    const tail = decoder.decode();
    rawAll += tail;
    buf += tail;
    if (buf.trim()) drinkSseLine(buf);

    // 有些中转站忽略 stream 标志，回的是整段 JSON：此时再兜底解析一次
    if (!full.trim()) {
      let j = null;
      try { j = JSON.parse(rawAll); } catch (e) { j = null; }
      if (j && typeof j === 'object') swallow(j);
    }
    // iOS Safari 经隧道/代理的 HTTP/2 流偶尔在结尾报 “Load failed / Stream error in the HTTP/2 framing layer”：
    // ① 已经收到内容（多数是完整内容）就按成功返回，不再让用户看到“没能完成”；
    // ② 一个字都没收到时，自动改用非流式整段请求再试一次。
    if (full.trim()) return { text: full };
    if (readErr) {
      if (!whole) return retryWhole();
      throw new ApiError('连接中断：逐字接收回复时网络断开（' + (readErr.message || 'Load failed') + '），已自动重试仍未成功，请检查网络后再试。');
    }
    throw new ApiError(EMPTY_REPLY);
  }

  async function testConnection(settings) {
    const url = endpoint(settings.baseUrl);
    if (!url) throw new ApiError('请先填写 API 地址');
    validateApiUrl(url);
    if (!settings.model) throw new ApiError('请先填写模型名称');
    const headers = headersFor(settings);
    const body = { model: settings.model, messages: [{ role: 'user', content: '请只回复两个字：可以' }], stream: false };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        const e = new ApiError('测试超时（30 秒）：请求已发出但没有等到响应。可能是网络太慢、地址是内网/不可达地址，或中转站卡住了。');
        e.diag = diagText(err, url);
        throw e;
      }
      throw netError(err, url);
    } finally {
      clearTimeout(timer);
    }
    let text = '';
    try { text = await res.text(); } catch (e) { /* ignore */ }
    if (!res.ok) throw new ApiError(httpError(res.status, text), res.status);
    let reply = '';
    try {
      const j = JSON.parse(text);
      if (j.error) throw new ApiError(parseApiMessage(text) || '接口返回错误');
      reply = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    } catch (e) {
      if (e instanceof ApiError) throw e;
    }
    return { ok: true, reply: String(reply).trim() };
  }

  JU.api = {
    PROVIDERS,
    endpoint,
    docById,
    findDoc,
    routeDocs,
    buildReplyRequest,
    buildAdvisorSystem,
    streamChat,
    supportsStreaming,
    testConnection,
    validateApiUrl,
    ApiError,
    NETWORK_ERR,
    WORKER_CODE,
    DENO_CODE,
  };
})();
