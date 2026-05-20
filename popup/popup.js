const langSelect = document.getElementById('target-lang');
const appIdInput = document.getElementById('baidu-appid');
const keyInput = document.getElementById('baidu-key');
const saveBtn = document.getElementById('save-btn');
const statusMsg = document.getElementById('status-msg');

// 加载保存的设置
chrome.storage.sync.get({ targetLang: 'zh-CN', baiduAppId: '', baiduKey: '' }, data => {
  langSelect.value = data.targetLang;
  appIdInput.value = data.baiduAppId;
  keyInput.value = data.baiduKey;
});

// 保存目标语言（即时生效）
langSelect.addEventListener('change', () => {
  chrome.storage.sync.set({ targetLang: langSelect.value });
});

// 保存百度 API 密钥
saveBtn.addEventListener('click', () => {
  const appId = appIdInput.value.trim();
  const key = keyInput.value.trim();
  chrome.storage.sync.set({ baiduAppId: appId, baiduKey: key }, () => {
    statusMsg.textContent = '已保存';
    setTimeout(() => { statusMsg.textContent = ''; }, 2000);
  });
});
