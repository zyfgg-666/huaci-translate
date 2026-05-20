(function () {
  'use strict';

  let btn = null;
  let popup = null;

  // ----- 简单语言检测 -----
  function detectLang(text) {
    const hasCJK = /[一-鿿㐀-䶿]/.test(text);
    const hasJapanese = /[぀-ゟ゠-ヿ]/.test(text);
    const hasKorean = /[가-힯]/.test(text);
    if (hasCJK && !hasJapanese && !hasKorean) return 'zh';
    if (hasJapanese) return 'ja';
    if (hasKorean) return 'ko';
    // 检查是否以拉丁字母为主
    if (/^[a-zA-Z\s\d.,!?;:'"()\-]+$/.test(text)) return 'en';
    return 'en'; // 默认英文
  }

  // ----- 翻译 API 列表 -----
  async function translateWithGoogle(text, target) {
    const endpoints = [
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${target}&dt=t&q=${encodeURIComponent(text)}`,
      `https://translate.google.cn/translate_a/single?client=gtx&sl=auto&tl=${target}&dt=t&q=${encodeURIComponent(text)}`,
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const data = await res.json();
        const result = data[0].filter(p => p && p[0]).map(p => p[0]).join('');
        if (result) return result;
      } catch (_) { /* 下一个 */ }
    }
    throw new Error('所有 Google 端点不可达');
  }

  async function translateWithBing(text, target) {
    const langMap = { 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant', 'en': 'en', 'ja': 'ja', 'ko': 'ko', 'fr': 'fr', 'de': 'de', 'es': 'es' };
    const to = langMap[target] || target;
    const endpoints = [
      `https://cn.bing.com/ttranslatev3?fromLang=auto-detect&to=${to}&text=${encodeURIComponent(text)}`,
      `https://www.bing.com/ttranslatev3?fromLang=auto-detect&to=${to}&text=${encodeURIComponent(text)}`,
    ];
    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (data?.statusCode !== 200) continue;
        const result = data[0]?.translations?.[0]?.text;
        if (result) return result;
      } catch (_) { /* 下一个 */ }
    }
    throw new Error('所有 Bing 端点不可达');
  }

  async function translateWithMyMemory(text, target) {
    const src = detectLang(text);
    const [dst] = target.split('-');
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${src}|${dst}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.responseStatus !== 200) throw new Error(data.responseDetails || '翻译失败');
    return data.responseData.translatedText;
  }

  // ----- 页面上下文注入（穿透代理/VPN限制） -----
  function translateViaPageContext(text, target) {
    return new Promise((resolve, reject) => {
      const eventId = '__fanyi_result_' + Date.now();
      const timeout = setTimeout(() => {
        reject(new Error('页面请求超时'));
        cleanup();
      }, 15000);

      function cleanup() {
        clearTimeout(timeout);
        document.removeEventListener(eventId, handler);
        if (script.parentNode) script.parentNode.removeChild(script);
      }

      function handler(e) {
        cleanup();
        if (e.detail.error) reject(new Error(e.detail.error));
        else resolve(e.detail.translation);
      }

      document.addEventListener(eventId, handler, { once: true });

      const script = document.createElement('script');
      script.textContent = `
        (function(){
          var text = ${JSON.stringify(text)};
          var target = ${JSON.stringify(target)};
          var urls = [
            'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' + target + '&dt=t&q=' + encodeURIComponent(text),
            'https://translate.google.cn/translate_a/single?client=gtx&sl=auto&tl=' + target + '&dt=t&q=' + encodeURIComponent(text),
            'https://cn.bing.com/ttranslatev3?fromLang=auto-detect&to=zh-Hans&text=' + encodeURIComponent(text),
            'https://www.bing.com/ttranslatev3?fromLang=auto-detect&to=zh-Hans&text=' + encodeURIComponent(text),
            'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=en|zh',
          ];
          var done = false;
          function tryNext(i) {
            if (i >= urls.length || done) return;
            fetch(urls[i]).then(function(r){
              if (!r.ok) throw new Error('HTTP ' + r.status);
              return r.json();
            }).then(function(data){
              if (done) return;
              done = true;
              var result = '';
              if (Array.isArray(data) && data[0] && Array.isArray(data[0])) {
                result = data[0].filter(function(p){return p&&p[0];}).map(function(p){return p[0];}).join('');
              } else if (data[0] && data[0].translations) {
                result = data[0].translations[0].text;
              } else if (data.responseData) {
                result = data.responseData.translatedText;
              }
              if (result) {
                document.dispatchEvent(new CustomEvent('${eventId}', { detail: { translation: result } }));
              } else {
                tryNext(i + 1);
              }
            }).catch(function(){
              tryNext(i + 1);
            });
          }
          tryNext(0);
        })();
      `;
      document.documentElement.appendChild(script);
    });
  }

  const TRANSLATORS = [
    { name: 'Google', fn: translateWithGoogle },
    { name: 'Bing', fn: translateWithBing },
    { name: 'MyMemory', fn: translateWithMyMemory },
    { name: '页面直连', fn: translateViaPageContext },
  ];

  // ----- 创建浮动翻译按钮 -----
  function createBtn() {
    if (btn) return btn;
    btn = document.createElement('div');
    btn.id = '__fanyi_btn__';
    btn.textContent = '译';
    btn.title = '翻译成中文';
    btn.addEventListener('mousedown', e => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      doTranslate();
    });
    document.body.appendChild(btn);
    return btn;
  }

  // ----- 创建翻译结果弹窗 -----
  function createPopup() {
    if (popup) return popup;
    popup = document.createElement('div');
    popup.id = '__fanyi_popup__';
    popup.innerHTML = `
      <div class="__fanyi_popup_header__">
        <span>翻译结果</span>
        <button class="__fanyi_popup_close__">&times;</button>
      </div>
      <div class="__fanyi_popup_body__"></div>
    `;
    popup.querySelector('.__fanyi_popup_close__').addEventListener('click', hidePopup);
    document.body.appendChild(popup);
    return popup;
  }

  function hidePopup() {
    if (popup) popup.style.display = 'none';
  }

  // ----- 翻译逻辑 -----
  async function doTranslate() {
    const text = getSelectionText();
    if (!text) return;

    const popupEl = createPopup();
    const body = popupEl.querySelector('.__fanyi_popup_body__');
    body.textContent = '翻译中...';
    popupEl.style.display = 'block';

    const btnRect = btn.getBoundingClientRect();
    popupEl.style.left = Math.min(btnRect.left, window.innerWidth - 310) + 'px';
    popupEl.style.top = (btnRect.bottom + 6) + 'px';

    let targetLang = 'zh-CN';
    try {
      const data = await chrome.storage.sync.get({ targetLang: 'zh-CN' });
      targetLang = data.targetLang;
    } catch (_) {}

    const errors = [];
    for (const t of TRANSLATORS) {
      try {
        const result = await t.fn(text, targetLang);
        if (result) {
          body.textContent = result;
          return;
        }
      } catch (err) {
        errors.push(t.name + ': ' + err.message);
        console.warn('[划词翻译]', t.name, '失败:', err.message);
      }
    }
    body.textContent = '❌ 翻译失败\n\n' + errors.join('\n');
  }

  function getSelectionText() {
    const sel = window.getSelection();
    return sel ? sel.toString().trim() : '';
  }

  // ----- 监听鼠标选择 -----
  document.addEventListener('mouseup', e => {
    setTimeout(() => {
      if (e.target.closest('#__fanyi_btn__') || e.target.closest('#__fanyi_popup__')) return;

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
        if (btn && !e.target.closest('#__fanyi_btn__')) {
          hideBtn();
        }
      }
    }, 10);
  });

  document.addEventListener('mousedown', e => {
    if (e.target.closest('#__fanyi_btn__') || e.target.closest('#__fanyi_popup__')) return;
    hideBtn();
    hidePopup();
  });

  function hideBtn() {
    if (btn) btn.style.display = 'none';
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      hideBtn();
      hidePopup();
    }
  });
})();
