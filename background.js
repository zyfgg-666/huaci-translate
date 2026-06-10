// 划词翻译 - 后台服务
// 负责百度翻译（MD5签名+M国内直连）+ 备用通道

// ----- MD5 实现 -----
function md5(string) {
  function rotateLeft(v, n) { return (v << n) | (v >>> (32 - n)); }
  function addUnsigned(lX, lY) {
    var lX8 = (lX & 0x80000000), lY8 = (lY & 0x80000000);
    var lX4 = (lX & 0x40000000), lY4 = (lY & 0x40000000);
    var r = (lX & 0x3FFFFFFF) + (lY & 0x3FFFFFFF);
    if (lX4 & lY4) return r ^ 0x80000000 ^ lX8 ^ lY8;
    if (lX4 | lY4) return (r & 0x40000000) ? r ^ 0xC0000000 ^ lX8 ^ lY8 : r ^ 0x40000000 ^ lX8 ^ lY8;
    return r ^ lX8 ^ lY8;
  }
  function F(x, y, z) { return (x & y) | ((~x) & z); }
  function G(x, y, z) { return (x & z) | (y & (~z)); }
  function H(x, y, z) { return (x ^ y ^ z); }
  function I(x, y, z) { return (y ^ (x | (~z))); }
  function FF(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(F(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
  function GG(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(G(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
  function HH(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(H(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
  function II(a, b, c, d, x, s, ac) { a = addUnsigned(a, addUnsigned(addUnsigned(I(b, c, d), x), ac)); return addUnsigned(rotateLeft(a, s), b); }
  function wordArray(s) {
    var len = s.length, n = (len + 8 - ((len + 8) % 64)) / 64, words = Array((n + 1) * 16 - 1), i = 0, j = 0;
    while (i < len) { var idx = (i - (i % 4)) / 4, pos = (i % 4) * 8; words[idx] |= s.charCodeAt(i) << pos; i++; }
    var idx = (i - (i % 4)) / 4; words[idx] |= 0x80 << ((i % 4) * 8);
    words[words.length - 2] = len << 3; words[words.length - 1] = len >>> 29;
    return words;
  }
  function hex(v) { var h = ''; for (var i = 0; i < 4; i++) { var b = (v >>> (i * 8)) & 255; h += ('0' + b.toString(16)).slice(-2); } return h; }

  var x, k, a, b, c, d, AA, BB, CC, DD;
  string = unescape(encodeURIComponent(string));
  x = wordArray(string);
  a = 0x67452301; b = 0xEFCDAB89; c = 0x98BADCFE; d = 0x10325476;
  var S = [[7,12,17,22],[5,9,14,20],[4,11,16,23],[6,10,15,21]];
  for (k = 0; k < x.length; k += 16) {
    AA = a; BB = b; CC = c; DD = d;
    a = FF(a,b,c,d,x[k+0],S[0][0],0xD76AA478); d = FF(d,a,b,c,x[k+1],S[0][1],0xE8C7B756); c = FF(c,d,a,b,x[k+2],S[0][2],0x242070DB); b = FF(b,c,d,a,x[k+3],S[0][3],0xC1BDCEEE);
    a = FF(a,b,c,d,x[k+4],S[0][0],0xF57C0FAF); d = FF(d,a,b,c,x[k+5],S[0][1],0x4787C62A); c = FF(c,d,a,b,x[k+6],S[0][2],0xA8304613); b = FF(b,c,d,a,x[k+7],S[0][3],0xFD469501);
    a = FF(a,b,c,d,x[k+8],S[0][0],0x698098D8); d = FF(d,a,b,c,x[k+9],S[0][1],0x8B44F7AF); c = FF(c,d,a,b,x[k+10],S[0][2],0xFFFF5BB1); b = FF(b,c,d,a,x[k+11],S[0][3],0x895CD7BE);
    a = FF(a,b,c,d,x[k+12],S[0][0],0x6B901122); d = FF(d,a,b,c,x[k+13],S[0][1],0xFD987193); c = FF(c,d,a,b,x[k+14],S[0][2],0xA679438E); b = FF(b,c,d,a,x[k+15],S[0][3],0x49B40821);
    a = GG(a,b,c,d,x[k+1],S[1][0],0xF61E2562); d = GG(d,a,b,c,x[k+6],S[1][1],0xC040B340); c = GG(c,d,a,b,x[k+11],S[1][2],0x265E5A51); b = GG(b,c,d,a,x[k+0],S[1][3],0xE9B6C7AA);
    a = GG(a,b,c,d,x[k+5],S[1][0],0xD62F105D); d = GG(d,a,b,c,x[k+10],S[1][1],0x2441453); c = GG(c,d,a,b,x[k+15],S[1][2],0xD8A1E681); b = GG(b,c,d,a,x[k+4],S[1][3],0xE7D3FBC8);
    a = GG(a,b,c,d,x[k+9],S[1][0],0x21E1CDE6); d = GG(d,a,b,c,x[k+14],S[1][1],0xC33707D6); c = GG(c,d,a,b,x[k+3],S[1][2],0xF4D50D87); b = GG(b,c,d,a,x[k+8],S[1][3],0x455A14ED);
    a = GG(a,b,c,d,x[k+13],S[1][0],0xA9E3E905); d = GG(d,a,b,c,x[k+2],S[1][1],0xFCEFA3F8); c = GG(c,d,a,b,x[k+7],S[1][2],0x676F02D9); b = GG(b,c,d,a,x[k+12],S[1][3],0x8D2A4C8A);
    a = HH(a,b,c,d,x[k+5],S[2][0],0xFFFA3942); d = HH(d,a,b,c,x[k+8],S[2][1],0x8771F681); c = HH(c,d,a,b,x[k+11],S[2][2],0x6D9D6122); b = HH(b,c,d,a,x[k+14],S[2][3],0xFDE5380C);
    a = HH(a,b,c,d,x[k+1],S[2][0],0xA4BEEA44); d = HH(d,a,b,c,x[k+4],S[2][1],0x4BDECFA9); c = HH(c,d,a,b,x[k+7],S[2][2],0xF6BB4B60); b = HH(b,c,d,a,x[k+10],S[2][3],0xBEBFBC70);
    a = HH(a,b,c,d,x[k+13],S[2][0],0x289B7EC6); d = HH(d,a,b,c,x[k+0],S[2][1],0xEAA127FA); c = HH(c,d,a,b,x[k+3],S[2][2],0xD4EF3085); b = HH(b,c,d,a,x[k+6],S[2][3],0x4881D05);
    a = HH(a,b,c,d,x[k+9],S[2][0],0xD9D4D039); d = HH(d,a,b,c,x[k+12],S[2][1],0xE6DB99E5); c = HH(c,d,a,b,x[k+15],S[2][2],0x1FA27CF8); b = HH(b,c,d,a,x[k+2],S[2][3],0xC4AC5665);
    a = II(a,b,c,d,x[k+0],S[3][0],0xF4292244); d = II(d,a,b,c,x[k+7],S[3][1],0x432AFF97); c = II(c,d,a,b,x[k+14],S[3][2],0xAB9423A7); b = II(b,c,d,a,x[k+5],S[3][3],0xFC93A039);
    a = II(a,b,c,d,x[k+12],S[3][0],0x655B59C3); d = II(d,a,b,c,x[k+3],S[3][1],0x8F0CCC92); c = II(c,d,a,b,x[k+10],S[3][2],0xFFEFF47D); b = II(b,c,d,a,x[k+1],S[3][3],0x85845DD1);
    a = II(a,b,c,d,x[k+8],S[3][0],0x6FA87E4F); d = II(d,a,b,c,x[k+15],S[3][1],0xFE2CE6E0); c = II(c,d,a,b,x[k+6],S[3][2],0xA3014314); b = II(b,c,d,a,x[k+13],S[3][3],0x4E0811A1);
    a = II(a,b,c,d,x[k+4],S[3][0],0xF7537E82); d = II(d,a,b,c,x[k+11],S[3][1],0xBD3AF235); c = II(c,d,a,b,x[k+2],S[3][2],0x2AD7D2BB); b = II(b,c,d,a,x[k+9],S[3][3],0xEB86D391);
    a = addUnsigned(a, AA); b = addUnsigned(b, BB); c = addUnsigned(c, CC); d = addUnsigned(d, DD);
  }
  return (hex(a) + hex(b) + hex(c) + hex(d)).toLowerCase();
}

// ----- 百度翻译 API -----
async function translateWithBaidu(text, target) {
  const { baiduAppId, baiduKey } = await chrome.storage.sync.get({ baiduAppId: '', baiduKey: '' });
  if (!baiduAppId || !baiduKey) throw new Error('未配置百度翻译密钥');

  const langMap = { 'zh-CN': 'zh', 'zh-TW': 'cht', 'en': 'en', 'ja': 'jp', 'ko': 'kor', 'fr': 'fra', 'de': 'de', 'es': 'spa' };
  const to = langMap[target] || 'zh';
  const salt = Date.now().toString();
  const sign = md5(baiduAppId + text + salt + baiduKey);

  const body = new URLSearchParams();
  body.append('q', text);
  body.append('from', 'auto');
  body.append('to', to);
  body.append('appid', baiduAppId);
  body.append('salt', salt);
  body.append('sign', sign);

  const res = await fetch('https://fanyi-api.baidu.com/api/trans/vip/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.error_code) {
    const errMap = { '54001': '签名错误', '54003': '访问频率受限', '54004': '账户余额不足', '54005': '长query请求频繁', '52001': '请求超时', '52002': '系统错误', '52003': '未注册用户' };
    throw new Error(errMap[data.error_code] || data.error_msg || `错误码 ${data.error_code}`);
  }
  return data.trans_result.map(t => t.dst).join('');
}

// 监听翻译 + 截图 + OCR 请求
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'TRANSLATE') {
    (async () => {
      const { targetLang } = await chrome.storage.sync.get({ targetLang: 'zh-CN' });
      return translateWithBaidu(request.text, request.target || targetLang);
    })()
      .then(r => sendResponse({ success: true, translation: r }))
      .catch(e => sendResponse({ success: false, error: e.message }));
    return true;
  }

  if (request.type === 'CAPTURE_TAB') {
    chrome.tabs.captureVisibleTab(null, { format: 'png' }, dataUrl => {
      if (chrome.runtime.lastError) {
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
      } else {
        sendResponse({ success: true, dataUrl });
      }
    });
    return true;
  }
});

// ========== 右键菜单 ==========
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'screenshot-translate',
    title: '📷 截图翻译',
    contexts: ['page']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'screenshot-translate') {
    chrome.tabs.sendMessage(tab.id, { type: 'START_SCREENSHOT' }).catch(() => {});
  }
});

// ========== 快捷键 ==========
chrome.commands.onCommand.addListener(cmd => {
  if (cmd === 'screenshot-translate') {
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
      if (tabs[0]) chrome.tabs.sendMessage(tabs[0].id, { type: 'START_SCREENSHOT' }).catch(() => {});
    });
  }
});
