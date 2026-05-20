// 划词翻译 - 后台服务
// 翻译请求已由 content script 直接发起，此处无需处理
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'TRANSLATE') {
    sendResponse({ success: false, error: '请升级扩展版本' });
    return true;
  }
});
