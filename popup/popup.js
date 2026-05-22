const langSelect = document.getElementById('target-lang');
const appIdInput = document.getElementById('baidu-appid');
const keyInput = document.getElementById('baidu-key');
const saveBtn = document.getElementById('save-btn');
const statusMsg = document.getElementById('status-msg');

const bgUrlInput = document.getElementById('bg-url');
const bgFileInput = document.getElementById('bg-file');
const bgFileBtn = document.getElementById('bg-file-btn');
const bgSaveBtn = document.getElementById('bg-save-btn');
const bgClearBtn = document.getElementById('bg-clear-btn');
const bgStatus = document.getElementById('bg-status-msg');

// 加载保存的设置
chrome.storage.sync.get({ targetLang: 'zh-CN', baiduAppId: '', baiduKey: '' }, data => {
  langSelect.value = data.targetLang;
  appIdInput.value = data.baiduAppId;
  keyInput.value = data.baiduKey;
});

chrome.storage.local.get({ bgImage: '' }, data => {
  if (data.bgImage) {
    bgUrlInput.value = data.bgImage.startsWith('data:') ? '(本地图片已设置)' : data.bgImage;
  }
});

// 保存目标语言（即时生效）
langSelect.addEventListener('change', () => {
  chrome.storage.sync.set({ targetLang: langSelect.value });
});

// 保存百度 API 密钥
saveBtn.addEventListener('click', () => {
  chrome.storage.sync.set({
    baiduAppId: appIdInput.value.trim(),
    baiduKey: keyInput.value.trim()
  }, () => {
    statusMsg.textContent = '已保存';
    setTimeout(() => { statusMsg.textContent = ''; }, 2000);
  });
});

// 选择本地文件 → 转 base64 填入输入框
bgFileBtn.addEventListener('click', () => {
  bgFileInput.click();
});

bgFileInput.addEventListener('change', () => {
  const file = bgFileInput.files[0];
  if (!file) return;
  bgStatus.textContent = '正在读取文件...';
  const reader = new FileReader();
  reader.onload = () => {
    bgUrlInput.value = '(本地图片 - 已选择)';
    bgUrlInput.dataset.bgData = reader.result;
    bgStatus.textContent = '文件已加载，点击"保存背景"';
  };
  reader.onerror = () => {
    bgStatus.textContent = '读取失败，请重试';
    bgStatus.style.color = '#e53935';
  };
  reader.readAsDataURL(file);
});

// 保存背景
bgSaveBtn.addEventListener('click', () => {
  const dataUrl = bgUrlInput.dataset.bgData || bgUrlInput.value.trim();
  if (!dataUrl || dataUrl === '(本地图片已设置)' || dataUrl === '(本地图片 - 已选择)') {
    bgStatus.textContent = '请先输入图片URL或选择本地文件';
    bgStatus.style.color = '#e53935';
    return;
  }
  chrome.storage.local.set({ bgImage: dataUrl }, () => {
    bgStatus.textContent = '背景已保存';
    bgStatus.style.color = '#34a853';
    setTimeout(() => { bgStatus.textContent = ''; }, 2500);
  });
});

// 清除背景
bgClearBtn.addEventListener('click', () => {
  chrome.storage.local.remove('bgImage', () => {
    bgUrlInput.value = '';
    delete bgUrlInput.dataset.bgData;
    bgStatus.textContent = '背景已清除';
    bgStatus.style.color = '#666';
    setTimeout(() => { bgStatus.textContent = ''; }, 2000);
  });
});
