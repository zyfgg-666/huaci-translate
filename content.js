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
    if (/^[a-zA-Z\s\d.,!?;:'"()\-]+$/.test(text)) return 'en';
    return 'en';
  }

  // ----- 海外翻译 API（content script 直连） -----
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

  // ----- 百度翻译（通过 background service worker，走国内直连） -----
  async function translateBaidu(text, target) {
    const res = await chrome.runtime.sendMessage({ type: 'TRANSLATE', text, target });
    if (!res.success) throw new Error(res.error);
    return res.translation;
  }

  // ----- 浮动按钮 -----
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

  // ----- 翻译结果弹窗 -----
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

  // ----- 核心翻译逻辑：双通道并发，谁快用谁 -----
  async function doTranslate() {
    const text = getSelectionText();
    if (!text) return;

    const popupEl = createPopup();
    const body = popupEl.querySelector('.__fanyi_popup_body__');
    body.textContent = '翻译中...';
    popupEl.style.display = 'block';

    // 加载自定义背景图片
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

    const btnRect = btn.getBoundingClientRect();
    popupEl.style.left = Math.min(btnRect.left, window.innerWidth - 310) + 'px';
    popupEl.style.top = (btnRect.bottom + 6) + 'px';

    let targetLang = 'zh-CN';
    try {
      const data = await chrome.storage.sync.get({ targetLang: 'zh-CN' });
      targetLang = data.targetLang;
    } catch (_) {}

    // 双通道并发：谁先返回成功就用谁
    let shown = false;
    let errors = [];
    const headerSpan = popupEl.querySelector('.__fanyi_popup_header__ span');

    function showIfSuccess(result, src) {
      if (!shown && result) {
        shown = true;
        headerSpan.textContent = '翻译结果 · ' + src;
        body.textContent = result;
      }
    }

    // 国内通道：百度翻译（通过 service worker）
    translateBaidu(text, targetLang)
      .then(r => showIfSuccess(r, '百度'))
      .catch(e => { errors.push('百度: ' + e.message); });

    // 海外通道：Google / Bing / MyMemory 各自并发（显示具体来源）
    translateGoogle(text, targetLang)
      .then(r => showIfSuccess(r, 'Google'))
      .catch(e => { errors.push('Google: ' + e.message); });
    translateBing(text, targetLang)
      .then(r => showIfSuccess(r, 'Bing'))
      .catch(e => { errors.push('Bing: ' + e.message); });
    translateMyMemory(text, targetLang)
      .then(r => showIfSuccess(r, 'MyMemory'))
      .catch(e => { errors.push('MyMemory: ' + e.message); });

    // 超时保护（国内百度通常 <1s，海外 Google <2s，10s 足够）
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
        if (btn && !e.target.closest('#__fanyi_btn__')) hideBtn();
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
