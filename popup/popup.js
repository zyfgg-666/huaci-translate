const langSelect = document.getElementById('target-lang');

// 加载保存的语言设置
chrome.storage.sync.get({ targetLang: 'zh-CN' }, data => {
  langSelect.value = data.targetLang;
});

// 保存语言设置
langSelect.addEventListener('change', () => {
  chrome.storage.sync.set({ targetLang: langSelect.value });
});
