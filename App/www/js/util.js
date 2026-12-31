/* 高情商军师 · 基础工具：DOM、图标、Markdown、复制、轻提示、对话框 */
(function () {
  'use strict';
  const JU = (window.JU = window.JU || {});

  JU.$ = (sel, root) => (root || document).querySelector(sel);
  JU.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  JU.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  JU.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  JU.sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  JU.clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  JU.debounce = (fn, ms) => {
    let t = null;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  };

  JU.fmtTime = (ts) => {
    const d = new Date(ts);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const sameDay = d.toDateString() === now.toDateString();
    const yest = new Date(now.getTime() - 86400000).toDateString() === d.toDateString();
    if (sameDay) return '今天 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (yest) return '昨天 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
  };

  JU.haptic = (pattern) => {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern == null ? 8 : pattern);
    } catch (e) { /* ignore */ }
  };

  /* ---------------- 图标（线性，24×24） ---------------- */
  const PATHS = {
    chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.4c-.5.4-1.3.1-1.3-.6v-2.9A2.5 2.5 0 0 1 4 13.5z"/><path d="M8.5 9.5h7M8.5 12.5h4"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="M15.4 8.6l-2 4.8-4.8 2 2-4.8z"/>',
    book: '<path d="M12 6.5C10.4 5.2 8.3 4.5 5.5 4.5H4v13h1.5c2.8 0 4.9.7 6.5 2 1.6-1.3 3.7-2 6.5-2H20v-13h-1.5c-2.8 0-4.9.7-6.5 2z"/><path d="M12 6.5v13"/>',
    id: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="11" r="2"/><path d="M6.2 16.2c.5-1.2 1.6-1.9 2.8-1.9s2.3.7 2.8 1.9M14.5 10h3.5M14.5 13.5h2.5"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h1M9 12h11"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="7" cy="12" r="2"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2.2"/><path d="M5.5 15H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h8.5A1.5 1.5 0 0 1 15 5v.5"/>',
    check: '<path d="M4.5 12.5l5 5 10-10.5"/>',
    heart: '<path d="M12 20s-7.5-4.4-7.5-9.8A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20z"/>',
    sparkle: '<path d="M12 3l1.9 5.4L19 10.5l-5.1 2.1L12 18l-1.9-5.4L5 10.5l5.1-2.1z"/><path d="M18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5V3.8A1.3 1.3 0 0 1 10.3 2.5h3.4A1.3 1.3 0 0 1 15 3.8v.7M9 4.5h6M8.5 10h7M8.5 13.5h4.5"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="9.5" r="1.6"/><path d="M4 16.5l4.5-4 3.5 3 3-2.5 5 4"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevron: '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 11v6M14 11v6"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>',
    send: '<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18M10.5 6.1A9.6 9.6 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.1 3.9M6.2 7.6A16.6 16.6 0 0 0 2.5 12S6 18 12 18c1.2 0 2.3-.2 3.3-.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    edit: '<path d="M4 20h4l10.5-10.5a2 2 0 0 0 0-2.8l-1.2-1.2a2 2 0 0 0-2.8 0L4 16z"/><path d="M13 6.5l4.5 4.5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3 8-7.5 9.5-4.5-1.5-7.5-4.9-7.5-9.5V6z"/><path d="M8.8 12l2.3 2.3 4.2-4.4"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
    upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14"/>',
    backspace: '<path d="M9 5.5h10.5A1.5 1.5 0 0 1 21 7v10a1.5 1.5 0 0 1-1.5 1.5H9L3.5 12z"/><path d="M11.5 9.5l5 5M16.5 9.5l-5 5"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.5 3.6-5.5 7-5.5s6.2 2 7 5.5"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.2"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none"/>',
    heartFill: '<path d="M12 20s-7.5-4.4-7.5-9.8A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20z" fill="currentColor" stroke="none"/>',
    download2: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  };
  JU.ic = (name, size) => {
    const s = size ? ` style="width:${size}px;height:${size}px"` : '';
    return `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"${s}>${PATHS[name] || ''}</svg>`;
  };

  /* ---------------- 轻提示 ---------------- */
  JU.toast = (msg, ms) => {
    const root = JU.$('#toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 240);
    }, ms || 2100);
  };

  /* ---------------- 确认对话框 ---------------- */
  JU.dialog = ({ title, text, okText, cancelText, danger }) =>
    new Promise((resolve) => {
      const root = JU.$('#dialogRoot');
      root.innerHTML = `<div class="dialog-mask" data-dlg="cancel"></div>
        <div class="dialog" role="alertdialog" aria-modal="true">
          <h4>${JU.esc(title || '')}</h4>
          ${text ? `<p>${JU.esc(text)}</p>` : ''}
          <div class="dialog-btns">
            <button type="button" data-dlg="cancel">${JU.esc(cancelText || '取消')}</button>
            <button type="button" class="${danger ? 'danger' : 'primary'}" data-dlg="ok">${JU.esc(okText || '确定')}</button>
          </div>
        </div>`;
      root.classList.add('open');
      const done = (v) => {
        root.classList.remove('open');
        root.innerHTML = '';
        root.removeEventListener('click', handler);
        resolve(v);
      };
      const handler = (e) => {
        const b = e.target.closest('[data-dlg]');
        if (!b) return;
        done(b.dataset.dlg === 'ok');
      };
      root.addEventListener('click', handler);
    });

  /* ---------------- 复制 ---------------- */
  JU.copy = async (text) => {
    text = String(text == null ? '' : text);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        JU.haptic(10);
        return true;
      }
    } catch (e) { /* fallthrough */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) JU.haptic(10);
      return ok;
    } catch (e) {
      return false;
    }
  };

  /* ---------------- SHA-256（应用锁） ---------------- */
  JU.sha256 = async (text) => {
    if (window.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // 非安全上下文的降级哈希（仅用于本机应用锁）
    let h1 = 0x811c9dc5, h2 = 0x1000193;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h1 = (h1 ^ c) >>> 0; h1 = Math.imul(h1, 16777619) >>> 0;
      h2 = (h2 + c + (h2 << 6) + (h2 >> 2)) >>> 0;
    }
    return 'f' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0') + text.length.toString(16);
  };

  /* ---------------- Markdown 渲染（先转义，安全） ---------------- */
  function inlineMd(s) {
    return s
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  }

  const RE = {
    fence: /^\s*```/,
    heading: /^(#{1,6})\s+(.*)$/,
    hr: /^\s*([-*_])\s*(?:\1\s*){2,}$/,
    quote: /^\s*>\s?/,
    ul: /^(\s*)([-*+•])\s+(.*)$/,
    ol: /^(\s*)(\d{1,2})[.)]\s+(.*)$/,
    tableSep: /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/,
  };

  function splitRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map((c) => c.trim());
  }

  function md(src) {
    const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    let out = '';
    let i = 0;
    const isBlockStart = (l, idx) =>
      RE.fence.test(l) || RE.heading.test(l) || RE.hr.test(l) || RE.quote.test(l) || RE.ul.test(l) || RE.ol.test(l) ||
      (l.includes('|') && idx + 1 < lines.length && RE.tableSep.test(lines[idx + 1]));

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      // 代码块（mindmap / text 围栏里是 Markdown 提纲，直接按 Markdown 渲染）
      if (RE.fence.test(line)) {
        const buf = [];
        const lang = (line.match(/^\s*```\s*([\w-]*)/) || [])[1] || '';
        i++;
        while (i < lines.length && !RE.fence.test(lines[i])) { buf.push(lines[i]); i++; }
        i++; // 跳过结束围栏
        if (/^(mindmap|text|markdown|md)$/i.test(lang)) {
          out += '<div class="md-embed">' + md(buf.join('\n')) + '</div>';
        } else {
          out += '<pre><code>' + JU.esc(buf.join('\n')) + '</code></pre>';
        }
        continue;
      }
      // 标题
      let m = line.match(RE.heading);
      if (m) {
        const lv = Math.min(m[1].length, 4);
        out += `<h${lv}>${inlineMd(JU.esc(m[2].trim()))}</h${lv}>`;
        i++;
        continue;
      }
      // 分隔线
      if (RE.hr.test(line)) { out += '<hr>'; i++; continue; }
      // 表格
      if (line.includes('|') && i + 1 < lines.length && RE.tableSep.test(lines[i + 1])) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(splitRow(lines[i])); i++; }
        out += '<table><thead><tr>' + head.map((c) => `<th>${inlineMd(JU.esc(c))}</th>`).join('') + '</tr></thead><tbody>' +
          rows.map((r) => '<tr>' + head.map((_, k) => `<td>${inlineMd(JU.esc(r[k] || ''))}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
        continue;
      }
      // 引用
      if (RE.quote.test(line)) {
        const buf = [];
        while (i < lines.length && RE.quote.test(lines[i])) { buf.push(lines[i].replace(RE.quote, '')); i++; }
        out += '<blockquote>' + md(buf.join('\n')) + '</blockquote>';
        continue;
      }
      // 列表（支持缩进嵌套）
      if (RE.ul.test(line) || RE.ol.test(line)) {
        const stack = [];
        let html = '';
        const openTag = (e) => `<${e.tag}${e.tag === 'ol' && e.start > 1 ? ` start="${e.start}"` : ''}>`;
        while (i < lines.length) {
          const l = lines[i];
          if (!l.trim()) {
            if (i + 1 < lines.length && (RE.ul.test(lines[i + 1]) || RE.ol.test(lines[i + 1]))) { i++; continue; }
            break;
          }
          const mu = l.match(RE.ul);
          const mo = mu ? null : l.match(RE.ol);
          if (!mu && !mo) break;
          const indent = (mu ? mu[1] : mo[1]).replace(/\t/g, '  ').length;
          const tag = mu ? 'ul' : 'ol';
          const num = mo ? parseInt(mo[2], 10) || 1 : 1;
          const text = mu ? mu[3] : mo[3];
          if (!stack.length) {
            stack.push({ indent, tag, start: num });
            html += openTag(stack[0]);
          } else {
            const top = stack[stack.length - 1];
            if (indent > top.indent + 1) {
              stack.push({ indent, tag, start: num });
              html += openTag(stack[stack.length - 1]);
            } else {
              while (stack.length > 1 && indent < stack[stack.length - 1].indent) {
                html += `</li></${stack.pop().tag}>`;
              }
              const cur = stack[stack.length - 1];
              if (cur.tag !== tag && indent <= cur.indent + 1) {
                html += `</li></${stack.pop().tag}>`;
                stack.push({ indent, tag, start: num });
                html += openTag(stack[stack.length - 1]);
              } else {
                html += '</li>';
              }
            }
          }
          html += `<li>${inlineMd(JU.esc(text.trim()))}`;
          i++;
        }
        while (stack.length) html += `</li></${stack.pop().tag}>`;
        out += html;
        continue;
      }
      // 段落
      const buf = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i], i)) { buf.push(lines[i].trim()); i++; }
      if (buf.length) out += '<p>' + inlineMd(JU.esc(buf.join('\n'))).replace(/\n/g, '<br>') + '</p>';
      else i++;
    }
    return out;
  }

  JU.md = md;
  JU.inlineMd = (text) => inlineMd(JU.esc(text));

  /* ---------------- 稳定的文本清理 ---------------- */
  JU.cleanReply = (s) =>
    String(s || '')
      .replace(/\*\*|__|`/g, '')
      .replace(/^>\s?/gm, '')
      .replace(/^#+\s*/gm, '')
      .trim();
})();
