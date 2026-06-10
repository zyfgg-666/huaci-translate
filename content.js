(function () {
  'use strict';

  let btn = null;
  let currentPopup = null;  // 当前活跃弹窗
  let pinnedPopups = [];    // 置顶弹窗列表
  let currentSource = '';
  let currentResult = '';

  const LANG_MAP = { 'zh-CN': '中文', 'zh-TW': '繁体中文', 'en': 'English', 'ja': '日本語', 'ko': '한국어', 'fr': 'Français', 'de': 'Deutsch', 'es': 'Español' };

  // ----- 简单语言检测 -----
  function detectLang(text) {
    const hasCJK = /[一-鿿㐀-䶿]/.test(text);
    const hasJapanese = /[぀-ゟ゠-ヿ]/.test(text);
    const hasKorean = /[가-힯]/.test(text);
    if (hasCJK && !hasJapanese && !hasKorean) return 'zh';
    if (hasJapanese) return 'ja';
    if (hasKorean) return 'ko';
    if (/^[a-zA-Z\s\d.,!?;:'"()\-]+$/.test(text)) return 'en';
    return 'en';
  }

  // ----- 翻译 API -----
  async function translateGoogle(text, target) {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${target}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const result = data[0].filter(p => p && p[0]).map(p => p[0]).join('');
    if (!result) throw new Error('空翻译结果');
    return result;
  }

  async function translateBing(text, target) {
    const langMap = { 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant', 'en': 'en', 'ja': 'ja', 'ko': 'ko', 'fr': 'fr', 'de': 'de', 'es': 'es' };
    const to = langMap[target] || target;
    const url = `https://cn.bing.com/ttranslatev3?fromLang=auto-detect&to=${to}&text=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data?.statusCode !== 200) throw new Error('Bing 翻译失败');
    const result = data[0]?.translations?.[0]?.text;
    if (!result) throw new Error('空翻译结果');
    return result;
  }

  async function translateMyMemory(text, target) {
    const src = detectLang(text);
    const [dst] = target.split('-');
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${src}|${dst}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.responseStatus !== 200) throw new Error(data.responseDetails || '翻译失败');
    return data.responseData.translatedText;
  }

  async function translateBaidu(text, target) {
    const res = await chrome.runtime.sendMessage({ type: 'TRANSLATE', text, target });
    if (!res.success) throw new Error(res.error);
    return res.translation;
  }

  // ----- 浮动翻译按钮 -----
  function createBtn() {
    if (btn) return btn;
    btn = document.createElement('div');
    btn.id = '__fanyi_btn__';
    btn.textContent = '译';
    btn.title = '翻译成中文';
    btn.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
    btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); doTranslate(); });
    document.body.appendChild(btn);
    return btn;
  }

  // ----- 翻译结果弹窗（每次新建，支持多弹窗） -----
  function createPopup() {
    // 关闭上一个非置顶弹窗
    if (currentPopup && !currentPopup._isPinned()) {
      removePopup(currentPopup);
    }

    const popup = document.createElement('div');
    popup.className = '__fanyi_popup__';
    popup.innerHTML = `
      <div class="__fanyi_popup_header__">
        <span>翻译结果</span>
        <div class="__fanyi_header_actions__">
          <button class="__fanyi_pin_btn__" title="置顶弹窗">📌</button>
          <button class="__fanyi_popup_close__">&times;</button>
        </div>
      </div>
      <div class="__fanyi_popup_body__">
        <div class="__fanyi_source_row__">
          <span class="__fanyi_source_text__"></span>
          <button class="__fanyi_speak_btn__" title="朗读原文">🔊</button>
        </div>
        <div class="__fanyi_result_row__">
          <span class="__fanyi_result_text__"></span>
          <button class="__fanyi_speak_btn__" title="朗读译文">🔊</button>
        </div>
        <div class="__fanyi_examples__" style="display:none;">
          <div class="__fanyi_examples_title__">📖 例句</div>
          <div class="__fanyi_examples_list__"></div>
        </div>
      </div>
      <div class="__fanyi_popup_footer__">
        <button class="__fanyi_save_note_btn__">📝 加入笔记</button>
      </div>
      <div class="__fanyi_resize_handle__"></div>
    `;

    let pinned = false;
    const pinBtn = popup.querySelector('.__fanyi_pin_btn__');

    popup.querySelector('.__fanyi_popup_close__').addEventListener('click', () => {
      pinned = false;
      removePopup(popup);
    });
    popup.querySelector('.__fanyi_save_note_btn__').addEventListener('click', saveToNotes);

    pinBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      pinned = !pinned;
      pinBtn.textContent = pinned ? '📍' : '📌';
      pinBtn.style.background = pinned ? '#ffd54f' : '';
      pinBtn.title = pinned ? '取消置顶' : '置顶弹窗';
      popup.classList.toggle('__fanyi_pinned__', pinned);
      if (pinned) {
        pinnedPopups.push(popup);
      } else {
        pinnedPopups = pinnedPopups.filter(p => p !== popup);
      }
    });

    popup._isPinned = () => pinned;

    // 标题栏拖拽移动
    const hdr = popup.querySelector('.__fanyi_popup_header__');
    hdr.style.cursor = 'grab';
    let dragOn = false, dsX, dsY, psL, psT;
    hdr.addEventListener('mousedown', e => {
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault(); dragOn = true;
      dsX = e.clientX; dsY = e.clientY;
      const r = popup.getBoundingClientRect();
      psL = r.left; psT = r.top;
      popup.style.position = 'fixed';
      popup.style.transform = '';
      popup.style.left = psL + 'px';
      popup.style.top = psT + 'px';
      hdr.style.cursor = 'grabbing';
    });
    document.addEventListener('mousemove', e => {
      if (!dragOn) return;
      popup.style.left = (psL + e.clientX - dsX) + 'px';
      popup.style.top = (psT + e.clientY - dsY) + 'px';
    });
    document.addEventListener('mouseup', () => {
      if (dragOn) { dragOn = false; hdr.style.cursor = 'grab'; }
    });

    // 拖拽调整大小
    const handle = popup.querySelector('.__fanyi_resize_handle__');
    let resizing = false, startX, startY, startW, startH;

    handle.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
      resizing = true;
      startX = e.clientX;
      startY = e.clientY;
      startW = popup.offsetWidth;
      startH = popup.offsetHeight;
    });

    document.addEventListener('mousemove', e => {
      if (!resizing) return;
      const w = Math.max(280, Math.min(800, startW + e.clientX - startX));
      const h = Math.max(180, Math.min(800, startH + e.clientY - startY));
      popup.style.width = w + 'px';
      popup.style.height = h + 'px';
      popup.style.display = 'flex';
      popup.style.flexDirection = 'column';
      const body = popup.querySelector('.__fanyi_popup_body__');
      body.style.flex = '1';
      body.style.maxHeight = 'none';
    });

    document.addEventListener('mouseup', () => { resizing = false; });

    document.body.appendChild(popup);
    currentPopup = popup;
    return popup;
  }

  function removePopup(popup) {
    if (popup && popup.parentNode) popup.remove();
    pinnedPopups = pinnedPopups.filter(p => p !== popup);
    if (currentPopup === popup) currentPopup = null;
  }

  function hideCurrentPopup() {
    if (currentPopup && !currentPopup._isPinned()) {
      removePopup(currentPopup);
    }
  }

  // ----- 加入笔记 -----
  async function saveToNotes(e) {
    e.preventDefault();
    e.stopPropagation();

    // 找到点击按钮所在的弹窗
    const targetPopup = e.target.closest('.__fanyi_popup__');
    if (!targetPopup) return;
    const src = targetPopup._sourceText;
    const res = targetPopup._resultText;
    if (!src || !res) return;

    const btn = targetPopup.querySelector('.__fanyi_save_note_btn__');
    btn.textContent = '保存中...';
    btn.disabled = true;

    try {
      const { notebooks, activeNotebookId } = await chrome.storage.local.get({
        notebooks: [],
        activeNotebookId: ''
      });

      let nbs = notebooks || [];
      let activeId = activeNotebookId;

      // 没有笔记本则自动创建默认
      if (nbs.length === 0) {
        const nb = { id: genId(), name: '默认笔记本', createdAt: Date.now(), notes: [] };
        nbs.push(nb);
        activeId = nb.id;
      }

      // 确保 active notebook 存在
      let target = nbs.find(n => n.id === activeId);
      if (!target) target = nbs[0];
      activeId = target.id;

      // 添加笔记
      target.notes.unshift({
        id: genId(),
        source: src,
        translation: res,
        url: window.location.href,
        createdAt: Date.now()
      });

      await chrome.storage.local.set({ notebooks: nbs, activeNotebookId: activeId });

      btn.textContent = '已加入 ✓';
      setTimeout(() => { btn.textContent = '📝 加入笔记'; btn.disabled = false; }, 1800);
    } catch (e) {
      btn.textContent = '保存失败';
      btn.disabled = false;
      setTimeout(() => { btn.textContent = '📝 加入笔记'; }, 2000);
    }
  }

  function genId() {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
  }

  // ----- 核心翻译逻辑 -----
  async function doTranslate() {
    currentSource = getSelectionText();
    currentResult = '';
    if (!currentSource) return;

    const popupEl = createPopup();
    const body = popupEl.querySelector('.__fanyi_popup_body__');
    const footer = popupEl.querySelector('.__fanyi_popup_footer__');
    const saveBtn = popupEl.querySelector('.__fanyi_save_note_btn__');
    const sourceEl = popupEl.querySelector('.__fanyi_source_text__');
    const resultEl = popupEl.querySelector('.__fanyi_result_text__');
    sourceEl.textContent = '...';
    sourceEl.style.color = '#999';
    sourceEl.style.fontStyle = 'normal';
    resultEl.textContent = '翻译中...';
    footer.style.display = 'none';
    saveBtn.textContent = '📝 加入笔记';
    saveBtn.disabled = false;
    popupEl.style.display = 'flex';

    // 加载主题色和深色模式
    try {
      const { themeColor, darkMode } = await chrome.storage.sync.get({ themeColor: '#1a73e8', darkMode: 'auto' });
      const header = popupEl.querySelector('.__fanyi_popup_header__');
      if (header) header.style.background = themeColor;
      const isDark = darkMode === 'dark' || (darkMode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      popupEl.classList.toggle('__fanyi_dark__', isDark);
    } catch (_) {}

    // 加载自定义背景
    try {
      const { bgImage } = await chrome.storage.local.get({ bgImage: '' });
      if (bgImage) {
        body.style.backgroundColor = 'rgba(255,255,255,0.7)';
        body.style.backgroundImage = `url(${bgImage})`;
        body.style.backgroundSize = 'cover';
        body.style.backgroundPosition = 'center';
        body.style.backgroundRepeat = 'no-repeat';
        body.style.borderRadius = '0 0 8px 8px';
      } else {
        body.style.backgroundColor = '#fff';
        body.style.backgroundImage = '';
        body.style.backgroundSize = '';
        body.style.backgroundPosition = '';
        body.style.backgroundRepeat = '';
      }
    } catch (e) {
      console.error('[划词翻译] 加载背景失败:', e);
    }

    popupEl.style.position = 'absolute';
    popupEl.style.transform = '';
    const scrY = window.scrollY;
    const btnRect = btn.getBoundingClientRect();
    popupEl.style.left = Math.min(btnRect.left, window.innerWidth - 410) + 'px';
    popupEl.style.top = (btnRect.bottom + scrY + 6) + 'px';

    let targetLang = 'zh-CN';
    try {
      const data = await chrome.storage.sync.get({ targetLang: 'zh-CN' });
      targetLang = data.targetLang;
    } catch (_) {}

    let shown = false;
    let errors = [];
    const headerSpan = popupEl.querySelector('.__fanyi_popup_header__ span');

    function showIfSuccess(result, src) {
      if (!shown && result) {
        shown = true;
        currentResult = result;
        popupEl._sourceText = currentSource;
        popupEl._resultText = result;
        headerSpan.textContent = '翻译结果 · ' + src;
        const sourceEl = popupEl.querySelector('.__fanyi_source_text__');
        const resultEl = popupEl.querySelector('.__fanyi_result_text__');
        sourceEl.textContent = currentSource;
        sourceEl.style.color = '#555';
        sourceEl.style.fontStyle = 'italic';
        resultEl.textContent = result;
        const speakBtns = popupEl.querySelectorAll('.__fanyi_speak_btn__');
        speakBtns[0].onclick = () => speak(currentSource, detectLang(currentSource));
        speakBtns[1].onclick = () => speak(result, targetLang);
        footer.style.display = 'flex';

        // 单词模式 → 拉取例句
        if (isSingleWord(currentSource)) {
          fetchExamples(currentSource);
        }
      }
    }

    function isSingleWord(text) {
      return text && !/\s/.test(text) && text.length <= 50 && /^[a-zA-Z]+$/.test(text);
    }

    async function fetchExamples(word) {
      const examplesEl = currentPopup.querySelector('.__fanyi_examples__');
      const listEl = currentPopup.querySelector('.__fanyi_examples_list__');
      examplesEl.style.display = 'none';
      listEl.innerHTML = '';

      try {
        const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
        if (!res.ok) return;
        const data = await res.json();
        const examples = [];
        for (const entry of data) {
          for (const meaning of entry.meanings || []) {
            for (const def of meaning.definitions || []) {
              if (def.example) examples.push(def.example);
              if (examples.length >= 3) break;
            }
            if (examples.length >= 3) break;
          }
          if (examples.length >= 3) break;
        }
        if (examples.length > 0) {
          listEl.innerHTML = examples.map((e, i) => `<div class="__fanyi_example_item__">${i + 1}. ${escHtmlEx(e)}</div>`).join('');
          examplesEl.style.display = 'block';
        }
      } catch (_) { /* 字典不可达，静默忽略 */ }
    }

    function escHtmlEx(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

    function speak(text, lang) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const langMap = { 'zh': 'zh-CN', 'zh-CN': 'zh-CN', 'en': 'en-US', 'ja': 'ja-JP', 'ko': 'ko-KR', 'fr': 'fr-FR', 'de': 'de-DE', 'es': 'es-ES' };
      u.lang = langMap[lang] || langMap[lang.split('-')[0]] || 'en-US';
      u.rate = 0.9;
      window.speechSynthesis.speak(u);
    }

    translateBaidu(currentSource, targetLang)
      .then(r => showIfSuccess(r, '百度'))
      .catch(e => { errors.push('百度: ' + e.message); });
    translateGoogle(currentSource, targetLang)
      .then(r => showIfSuccess(r, 'Google'))
      .catch(e => { errors.push('Google: ' + e.message); });
    translateBing(currentSource, targetLang)
      .then(r => showIfSuccess(r, 'Bing'))
      .catch(e => { errors.push('Bing: ' + e.message); });
    translateMyMemory(currentSource, targetLang)
      .then(r => showIfSuccess(r, 'MyMemory'))
      .catch(e => { errors.push('MyMemory: ' + e.message); });

    setTimeout(() => {
      if (!shown) {
        body.textContent = '❌ 翻译失败\n\n' + errors.join('\n');
      }
    }, 10000);
  }

  function getSelectionText() {
    const sel = window.getSelection();
    return sel ? sel.toString().trim() : '';
  }

  // ----- 鼠标选择监听 -----
  document.addEventListener('mouseup', e => {
    setTimeout(() => {
      if (e.target.closest('#__fanyi_btn__') || e.target.closest('.__fanyi_popup__')) return;
      const text = getSelectionText();
      if (text.length > 0) {
        const b = createBtn();
        const sel = window.getSelection();
        if (!sel.rangeCount) return;
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        let left = rect.left + rect.width / 2 - 16;
        let top = rect.bottom + window.scrollY + 6;
        if (left < 4) left = 4;
        if (left > window.innerWidth - 36) left = window.innerWidth - 36;
        b.style.left = left + 'px';
        b.style.top = top + 'px';
        b.style.display = 'flex';
      } else {
        if (btn && !e.target.closest('#__fanyi_btn__')) hideBtn();
      }
    }, 10);
  });

  document.addEventListener('mousedown', e => {
    if (e.target.closest('#__fanyi_btn__') || e.target.closest('.__fanyi_popup__')) return;
    hideBtn();
    if (!currentPopup || !currentPopup._isPinned || !currentPopup._isPinned()) hideCurrentPopup();
  });

  function hideBtn() { if (btn) btn.style.display = 'none'; }

  // ========== 生词高亮 ==========
  let highlightEnabled = false;
  let highlightWordMap = {};
  let highlightObserver = null;

  // 存储监听：高亮开关变化时重新初始化
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.highlightEnabled) {
      highlightEnabled = changes.highlightEnabled.newValue;
      highlightEnabled ? startHighlighting() : removeAllHighlights();
    }
    if (area === 'local' && changes.notebooks) {
      if (highlightEnabled) startHighlighting();
    }
  });

  // 页面加载时检查并启动
  (async function initHighlight() {
    const { highlightEnabled: enabled } = await chrome.storage.sync.get({ highlightEnabled: false });
    highlightEnabled = enabled;
    if (highlightEnabled) startHighlighting();
  })();

  // 监听来自 popup 的开关消息
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'TOGGLE_HIGHLIGHT') {
      highlightEnabled = msg.enabled;
      highlightEnabled ? startHighlighting() : removeAllHighlights();
    }
    if (msg.type === 'TOGGLE_READING_MODE') {
      console.log('[划词翻译] 收到阅读模式消息, 当前URL:', window.location.href);
      toggleReadingMode();
    }
  });

  // ========== 双语阅读模式 ==========
  let readingMode = false;
  let readingTranslations = []; // 记录已插入的翻译元素，方便清除

  async function toggleReadingMode() {
    if (readingMode) {
      removeReadingTranslations();
      readingMode = false;
      return;
    }

    readingMode = true;
    removeReadingTranslations();

    // 收集需要翻译的段落
    const paragraphs = findTranslatableParagraphs();
    if (paragraphs.length === 0) {
      console.log('[划词翻译] 阅读模式: 0 个段落, URL:', window.location.href);
      const bar = createProgressBar();
      bar.textContent = '未找到可翻译的英文段落';
      bar.style.background = '#e53935';
      setTimeout(() => bar.remove(), 3000);
      readingMode = false;
      return;
    }

    // 显示进度条
    const progressBar = createProgressBar();
    let completed = 0;
    const total = paragraphs.length;

    // 获取目标语言
    let targetLang = 'zh-CN';
    try {
      const data = await chrome.storage.sync.get({ targetLang: 'zh-CN' });
      targetLang = data.targetLang;
    } catch (_) {}

    // 批量翻译（每次并行 4 段）
    const batchSize = 4;
    for (let i = 0; i < paragraphs.length; i += batchSize) {
      const batch = paragraphs.slice(i, i + batchSize);

      const results = await Promise.allSettled(
        batch.map(async (item) => {
          const text = item.el.textContent.trim();
          if (text.length < 20) return null;
          const maxLen = 2000;
          const toTranslate = text.length > maxLen ? text.substring(0, maxLen) : text;

          // 多 API 并发，谁快用谁
          try {
            const result = await Promise.any([
              translateBaidu(toTranslate, targetLang),
              translateGoogle(toTranslate, targetLang),
              translateBing(toTranslate, targetLang),
            ]);
            return result;
          } catch (_) {
            return null;
          }
        })
      );

      // 插入翻译结果
      results.forEach((r, idx) => {
        const paragraph = batch[idx];
        if (r.status === 'fulfilled' && r.value) {
          insertTranslation(paragraph.el, r.value);
        }
      });

      completed += batch.length;
      updateProgress(progressBar, completed, total);
    }

    // 完成后移除进度条
    setTimeout(() => progressBar.remove(), 1500);
  }

  function findTranslatableParagraphs() {
    const skipSelectors = [
      'nav', 'header', 'footer', 'aside', 'script', 'style', 'noscript',
      'code', 'pre', 'textarea', 'input', 'select', 'button',
      '#__fanyi_btn__', '.__fanyi_popup__', '#__fanyi_screenshot_overlay__',
      '.__fanyi_hl__', '.__fanyi_reading_tr__', '#__fanyi_reading_progress__',
    ];

    // 广泛扫描所有可能包含文本的块级元素
    const blockTags = ['p', 'div', 'li', 'td', 'section', 'article', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'dd', 'dt', 'figcaption', 'pre', 'summary', 'details'];
    const allEls = document.querySelectorAll(blockTags.join(','));

    const paragraphs = [];
    const seen = new Set();

    for (const el of allEls) {
      // 跳过在排除容器内
      if (skipSelectors.some(s => {
        try { return el.closest(s); } catch (_) { return false; }
      })) continue;

      // 跳过翻译插入元素
      if (el.classList.contains('__fanyi_reading_tr__')) continue;

      // 选择有直接文本内容的元素（不只是纯子元素）
      const directText = Array.from(el.childNodes)
        .filter(n => n.nodeType === 3)
        .map(n => n.textContent)
        .join('')
        .trim();

      const fullText = el.textContent.trim();

      // 用直接文本（优先）或全部文本
      const text = directText.length > 20 ? directText : fullText;
      if (text.length < 20 || text.length > 3000) continue;

      // 英文比例 > 10%
      const alphaCount = (text.match(/[a-zA-Z]/g) || []).length;
      if (alphaCount < 5 || alphaCount / text.length < 0.10) continue;

      // 去重：跳过嵌套在已选中父元素内的元素
      let isNested = false;
      for (const existing of paragraphs) {
        if (existing.el.contains(el)) { isNested = true; break; }
      }
      if (isNested) continue;

      paragraphs.push({ el });
    }

    console.log('[划词翻译] 阅读模式有效段落:', paragraphs.length);
    return paragraphs.slice(0, 30);
  }

  function insertTranslation(afterEl, translation) {
    const div = document.createElement('div');
    div.className = '__fanyi_reading_tr__';
    div.textContent = translation;
    div.title = '双语阅读翻译 · 点击隐藏';
    div.addEventListener('click', () => { div.style.display = 'none'; });
    afterEl.insertAdjacentElement('afterend', div);
    readingTranslations.push(div);
  }

  function removeReadingTranslations() {
    readingTranslations.forEach(el => el.remove());
    readingTranslations = [];
    readingMode = false;
  }

  function createProgressBar() {
    const bar = document.createElement('div');
    bar.id = '__fanyi_reading_progress__';
    bar.style.cssText = 'position:fixed;top:0;left:0;width:100%;z-index:2147483645;background:#7c4dff;color:#fff;text-align:center;padding:6px;font-size:13px;font-family:sans-serif;transition:opacity 0.5s;';
    bar.textContent = '📖 正在翻译... 0%';
    document.body.appendChild(bar);
    return bar;
  }

  function updateProgress(bar, completed, total) {
    const pct = Math.round((completed / total) * 100);
    bar.textContent = `📖 正在翻译... ${pct}% (${completed}/${total})`;
    if (pct >= 100) {
      bar.textContent = '翻译完成！点击翻译文字可隐藏';
      bar.style.opacity = '0.9';
    }
  }

  async function startHighlighting() {
    await loadWordMap();
    if (Object.keys(highlightWordMap).length === 0) return;
    scanAndHighlight(document.body);
    observeDOM();
  }

  async function loadWordMap() {
    const { notebooks } = await chrome.storage.local.get({ notebooks: [] });
    highlightWordMap = {};
    for (const nb of notebooks) {
      for (const note of (nb.notes || [])) {
        const word = note.source.trim();
        // 只高亮单词（不含空格，2-50字符）
        if (word && !/\s/.test(word) && word.length >= 2 && word.length <= 50) {
          const lower = word.toLowerCase();
          if (!highlightWordMap[lower] || note.translation.length < highlightWordMap[lower].length) {
            highlightWordMap[lower] = note.translation;
          }
        }
      }
    }
  }

  function scanAndHighlight(root) {
    const words = Object.keys(highlightWordMap);
    if (words.length === 0) return;

    // 按长度降序排列，优先匹配长词（避免 "car" 匹配 "carbon" 的子串）
    words.sort((a, b) => b.length - a.length);
    const escaped = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: node => {
        // 跳过插件自身、script、style
        if (node.parentElement.closest('#__fanyi_btn__, .__fanyi_popup__, #__fanyi_screenshot_overlay__, script, style, noscript, textarea, input, [contenteditable="true"]')) {
          return NodeFilter.FILTER_REJECT;
        }
        // 跳过已高亮的
        if (node.parentElement.classList.contains('__fanyi_hl__')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    const fragments = [];
    let node;
    while ((node = walker.nextNode())) {
      const text = node.textContent;
      regex.lastIndex = 0;
      let match, lastIndex = 0;
      const parts = [];

      while ((match = regex.exec(text)) !== null) {
        if (match.index > lastIndex) {
          parts.push(document.createTextNode(text.substring(lastIndex, match.index)));
        }
        const span = document.createElement('span');
        span.className = '__fanyi_hl__';
        span.textContent = match[0];
        span.title = highlightWordMap[match[0].toLowerCase()] || '';
        parts.push(span);
        lastIndex = regex.lastIndex;
      }

      if (parts.length > 0) {
        if (lastIndex < text.length) {
          parts.push(document.createTextNode(text.substring(lastIndex)));
        }
        const frag = document.createDocumentFragment();
        parts.forEach(p => frag.appendChild(p));
        fragments.push({ node, frag });
      }
    }

    // 批量替换
    fragments.forEach(({ node, frag }) => {
      node.parentNode.replaceChild(frag, node);
    });
  }

  function observeDOM() {
    removeObserver();
    highlightObserver = new MutationObserver(mutations => {
      let shouldScan = false;
      for (const m of mutations) {
        if (m.type === 'childList') {
          for (const added of m.addedNodes) {
            if (added.nodeType === 1 && !added.closest('#__fanyi_btn__, .__fanyi_popup__, #__fanyi_screenshot_overlay__')) {
              shouldScan = true;
              break;
            }
          }
        }
        if (shouldScan) break;
      }
      if (shouldScan) {
        clearTimeout(highlightObserver._timer);
        highlightObserver._timer = setTimeout(() => scanAndHighlight(document.body), 500);
      }
    });
    highlightObserver.observe(document.body, { childList: true, subtree: true });
  }

  function removeAllHighlights() {
    removeObserver();
    document.querySelectorAll('.__fanyi_hl__').forEach(el => {
      const parent = el.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(el.textContent), el);
        parent.normalize();
      }
    });
  }

  function removeObserver() {
    if (highlightObserver) {
      highlightObserver.disconnect();
      highlightObserver = null;
    }
  }

  // 滚动时仅隐藏按钮，弹窗保留
  window.addEventListener('scroll', () => {
    hideBtn();
  }, { passive: true });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      // 如果在截图模式，先退出截图
      const ov = document.getElementById('__fanyi_screenshot_overlay__');
      if (ov) { removeScreenshotOverlay(); return; }
      hideBtn();
      if (!currentPopup || !currentPopup._isPinned || !currentPopup._isPinned()) hideCurrentPopup();
    }
  });

  // ========== 截图翻译功能 ==========
  let screenshotMode = false;

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === 'START_SCREENSHOT') {
      if (!screenshotMode) startScreenshotMode();
    }
  });

  async function startScreenshotMode() {
    screenshotMode = true;
    hideBtn();
    hideCurrentPopup();

    // 请求截图
    const res = await chrome.runtime.sendMessage({ type: 'CAPTURE_TAB' });
    if (!res.success) { screenshotMode = false; return; }

    showScreenshotOverlay(res.dataUrl);
  }

  function showScreenshotOverlay(dataUrl) {
    // 移除旧的
    removeScreenshotOverlay();

    const ov = document.createElement('div');
    ov.id = '__fanyi_screenshot_overlay__';
    ov.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:2147483646;background:#000;cursor:crosshair;';

    // 截图图片
    const img = new Image();
    img.onload = () => {
      img.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;object-fit:contain;opacity:0.7;pointer-events:none;';
      ov.appendChild(img);

      const tip = document.createElement('div');
      tip.id = '__fanyi_screenshot_tip__';
      tip.textContent = '拖拽框选要翻译的文字区域 · ESC 取消';
      tip.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.75);color:#fff;padding:8px 20px;border-radius:20px;font-size:14px;z-index:2147483647;pointer-events:none;font-family:sans-serif;';
      ov.appendChild(tip);

      // 选择框
      const box = document.createElement('div');
      box.id = '__fanyi_screenshot_box__';
      box.style.cssText = 'position:fixed;border:2px dashed #fff;background:rgba(26,115,232,0.15);display:none;z-index:2147483647;pointer-events:none;';
      ov.appendChild(box);

      let startX, startY, selecting = false;

      ov.addEventListener('mousedown', e => {
        if (e.button !== 0) return;
        startX = e.clientX; startY = e.clientY;
        selecting = true;
        box.style.display = 'block';
        box.style.left = startX + 'px';
        box.style.top = startY + 'px';
        box.style.width = '0px';
        box.style.height = '0px';
        e.preventDefault();
      });

      window.addEventListener('mousemove', e => {
        if (!selecting) return;
        const x = Math.min(startX, e.clientX);
        const y = Math.min(startY, e.clientY);
        const w = Math.abs(e.clientX - startX);
        const h = Math.abs(e.clientY - startY);
        box.style.left = x + 'px';
        box.style.top = y + 'px';
        box.style.width = w + 'px';
        box.style.height = h + 'px';
      }, { passive: true });

      window.addEventListener('mouseup', async e => {
        if (!selecting) return;
        selecting = false;
        const w = Math.abs(e.clientX - startX);
        const h = Math.abs(e.clientY - startY);
        if (w < 15 || h < 15) { removeScreenshotOverlay(); screenshotMode = false; return; }

        // 裁剪选中区域
        const canvas = document.createElement('canvas');
        const scaleX = img.naturalWidth / window.innerWidth;
        const scaleY = img.naturalHeight / window.innerHeight;
        canvas.width = w * scaleX;
        canvas.height = h * scaleY;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img,
          Math.min(startX, e.clientX) * scaleX,
          Math.min(startY, e.clientY) * scaleY,
          w * scaleX, h * scaleY,
          0, 0, canvas.width, canvas.height
        );

        // 将 canvas 转为 Blob
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

        removeScreenshotOverlay();
        screenshotMode = false;

        // OCR + 翻译
        await doOCRAndTranslate(blob);
      }, { once: true });
    };
    img.src = dataUrl;
    document.documentElement.appendChild(ov);
  }

  function removeScreenshotOverlay() {
    const ov = document.getElementById('__fanyi_screenshot_overlay__');
    if (ov) ov.remove();
  }

  async function doOCRAndTranslate(imageBlob) {
    // OCR 识别
    let ocrText = '';
    let lastError = '';

    try {
      const formData = new FormData();
      formData.append('file', imageBlob, 'screenshot.png');
      formData.append('language', 'eng');
      formData.append('isOverlayRequired', 'false');
      formData.append('OCREngine', '2');

      const ocrRes = await fetch('https://api.ocr.space/parse/image', {
        method: 'POST',
        headers: { 'apikey': 'helloworld' },
        body: formData,
      });
      const rawText = await ocrRes.text();
      console.log('[划词翻译] OCR 响应:', rawText.substring(0, 500));
      let ocrData;
      try { ocrData = JSON.parse(rawText); } catch (_) { lastError = '非JSON响应'; }

      if (ocrData && ocrData.OCRExitCode === 1) {
        ocrText = ocrData.ParsedResults.map(r => r.ParsedText).join('\n').trim();
      } else if (ocrData && ocrData.IsErroredOnProcessing) {
        lastError = (ocrData.ErrorMessage || '处理错误');
      } else if (ocrData) {
        lastError = (ocrData.ErrorMessage || '识别失败，退出码: ' + ocrData.OCRExitCode);
      }
    } catch (e) {
      lastError = e.message;
      console.error('[划词翻译] OCR 网络错误:', e);
    }

    if (!ocrText) {
      alert('OCR 未识别到文字\n\n' + (lastError || '请尝试选择更清晰的文字区域'));
      return;
    }

    // 用现有翻译管道翻译
    currentSource = ocrText;
    currentResult = '';

    const popupEl = createPopup();
    const body = popupEl.querySelector('.__fanyi_popup_body__');
    const footer = popupEl.querySelector('.__fanyi_popup_footer__');
    const sourceEl = popupEl.querySelector('.__fanyi_source_text__');
    const resultEl = popupEl.querySelector('.__fanyi_result_text__');
    const headerSpan = popupEl.querySelector('.__fanyi_popup_header__ span');

    sourceEl.textContent = ocrText;
    sourceEl.style.color = '#555';
    sourceEl.style.fontStyle = 'italic';
    resultEl.textContent = '翻译中...';
    footer.style.display = 'none';
    popupEl.style.display = 'flex';
    popupEl.style.position = 'fixed';
    popupEl.style.left = '50%';
    popupEl.style.top = '50%';
    popupEl.style.transform = 'translate(-50%, -50%)';

    let targetLang = 'zh-CN';
    try {
      const data = await chrome.storage.sync.get({ targetLang: 'zh-CN' });
      targetLang = data.targetLang;
    } catch (_) {}

    let shown = false;
    const errors = [];
    const _this = this;

    function showResult(result, src) {
      if (!shown && result) {
        shown = true;
        currentResult = result;
        popupEl._sourceText = ocrText;
        popupEl._resultText = result;
        headerSpan.textContent = '截图翻译 · ' + src;
        resultEl.textContent = result;
        footer.style.display = 'flex';
      }
    }

    translateBaidu(ocrText, targetLang)
      .then(r => showResult(r, '百度'))
      .catch(e => { errors.push('百度: ' + e.message); });
    translateGoogle(ocrText, targetLang)
      .then(r => showResult(r, 'Google'))
      .catch(e => { errors.push('Google: ' + e.message); });
    translateBing(ocrText, targetLang)
      .then(r => showResult(r, 'Bing'))
      .catch(e => { errors.push('Bing: ' + e.message); });
    translateMyMemory(ocrText, targetLang)
      .then(r => showResult(r, 'MyMemory'))
      .catch(e => { errors.push('MyMemory: ' + e.message); });

    setTimeout(() => {
      if (!shown) {
        resultEl.textContent = '❌ 翻译失败\n\n' + errors.join('\n');
      }
    }, 10000);
  }
})();
