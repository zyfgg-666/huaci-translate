// ========== 设置面板 ==========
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

// ========== 标签切换 ==========
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('panel-' + tab.dataset.tab).classList.add('active');
    if (tab.dataset.tab === 'notes') renderNotesPanel();
  });
});

// ========== 每日一词 ==========
(async function initDailyWord() {
  const today = new Date().toISOString().split('T')[0];
  const wordEl = document.getElementById('daily-word');
  const transEl = document.getElementById('daily-translation');
  const examEl = document.getElementById('daily-example');

  // 尝试从缓存读取今日单词（有完整翻译才用缓存）
  const { dailyWord } = await chrome.storage.local.get({ dailyWord: null });
  if (dailyWord && dailyWord.date === today && dailyWord.t && dailyWord.t !== '(翻译获取中)') {
    renderDailyWord(dailyWord);
    return;
  }

  // 显示加载状态
  wordEl.textContent = '...';
  transEl.textContent = '正在获取今日单词';
  examEl.textContent = '';

  // 优先从 API 获取随机单词
  let wordData = null;
  try {
    wordData = await fetchDailyWordFromAPI();
  } catch (_) { /* fallback to local */ }

  // 获取中文翻译（先用 Google API 直连）
  if (wordData && !wordData.t) {
    try {
      wordData.t = await translateDailyWord(wordData.w);
    } catch (_) {}
  }

  // 如果 API 获取失败或没有例句，回退到内置词库
  if (!wordData || !wordData.t || wordData.e === 'An interesting English word.') {
    const idx = (new Date().getFullYear() * 365 + new Date().getMonth() * 31 + new Date().getDate()) % WORD_BANK.length;
    wordData = WORD_BANK[idx];
  }

  // 缓存并渲染
  wordData.date = today;
  await chrome.storage.local.set({ dailyWord: wordData });
  renderDailyWord(wordData);
})();

async function fetchDailyWordFromAPI() {
  // 获取随机词
  const randRes = await fetch('https://random-word-api.herokuapp.com/word?number=1');
  const words = await randRes.json();
  const word = words[0];
  if (!word) throw new Error('No word');

  // 获取定义和例句
  let example = '';
  try {
    const defRes = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${word}`);
    if (defRes.ok) {
      const data = await defRes.json();
      for (const entry of data) {
        for (const meaning of entry.meanings || []) {
          for (const def of meaning.definitions || []) {
            if (def.example) { example = def.example; break; }
          }
          if (example) break;
        }
        if (example) break;
      }
    }
  } catch (_) {}

  return { w: word, t: '', e: example || 'An interesting English word.' };
}

async function translateDailyWord(text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('translate failed');
  const data = await res.json();
  return data[0].filter(p => p && p[0]).map(p => p[0]).join('');
}

function renderDailyWord(wd) {
  document.getElementById('daily-word').textContent = wd.w;
  document.getElementById('daily-translation').textContent = wd.t || '(翻译获取中)';
  document.getElementById('daily-example').textContent = '"' + wd.e + '"';
}

document.getElementById('daily-speak-btn').addEventListener('click', () => {
  const word = document.getElementById('daily-word').textContent;
  if (!word || word === '...') return;
  const u = new SpeechSynthesisUtterance(word);
  u.lang = 'en-US';
  u.rate = 0.8;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
});

// ========== 笔记面板元素 ==========
const notebookSelect = document.getElementById('notebook-select');
const nbNewBtn = document.getElementById('nb-new-btn');
const nbRenameBtn = document.getElementById('nb-rename-btn');
const nbDelBtn = document.getElementById('nb-del-btn');
const noteSearch = document.getElementById('note-search');
const noteList = document.getElementById('note-list');
const exportAnkiBtn = document.getElementById('export-anki-btn');
const exportTxtBtn = document.getElementById('export-txt-btn');
const exportJsonBtn = document.getElementById('export-json-btn');

// ========== 加载设置 ==========
chrome.storage.sync.get({ targetLang: 'zh-CN', baiduAppId: '', baiduKey: '' }, data => {
  langSelect.value = data.targetLang;
  appIdInput.value = data.baiduAppId;
  keyInput.value = data.baiduKey;
});

// 主题色和深色模式
const themeColorInput = document.getElementById('theme-color');
const darkModeSelect = document.getElementById('dark-mode');
const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyThemeUI(color) {
  document.documentElement.style.setProperty('--fanyi-theme', color);
  document.querySelector('.header h1').style.color = color;
}
function applyDarkUI(mode) {
  const isDark = mode === 'dark' || (mode === 'auto' && darkModeQuery.matches);
  document.documentElement.classList.toggle('dark', isDark);
}

chrome.storage.sync.get({ themeColor: '#1a73e8', darkMode: 'auto' }, data => {
  themeColorInput.value = data.themeColor;
  darkModeSelect.value = data.darkMode;
  applyThemeUI(data.themeColor);
  applyDarkUI(data.darkMode);
});
themeColorInput.addEventListener('change', () => {
  chrome.storage.sync.set({ themeColor: themeColorInput.value });
  applyThemeUI(themeColorInput.value);
});
darkModeSelect.addEventListener('change', () => {
  const v = darkModeSelect.value;
  chrome.storage.sync.set({ darkMode: v });
  applyDarkUI(v);
  // 自动模式时监听系统主题切换
  if (v === 'auto') {
    darkModeQuery.addEventListener('change', () => applyDarkUI('auto'));
  }
});

// 生词高亮开关
const highlightToggle = document.getElementById('highlight-toggle');
chrome.storage.sync.get({ highlightEnabled: false }, data => {
  highlightToggle.checked = data.highlightEnabled;
});
highlightToggle.addEventListener('change', () => {
  chrome.storage.sync.set({ highlightEnabled: highlightToggle.checked });
  // 通知所有标签页刷新高亮
  chrome.tabs.query({}, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_HIGHLIGHT', enabled: highlightToggle.checked }).catch(() => {});
    });
  });
});

chrome.storage.local.get({ bgImage: '' }, data => {
  if (data.bgImage) bgUrlInput.value = data.bgImage.startsWith('data:') ? '(本地图片已设置)' : data.bgImage;
});

langSelect.addEventListener('change', () => chrome.storage.sync.set({ targetLang: langSelect.value }));
saveBtn.addEventListener('click', () => {
  chrome.storage.sync.set({ baiduAppId: appIdInput.value.trim(), baiduKey: keyInput.value.trim() }, () => {
    statusMsg.textContent = '已保存';
    setTimeout(() => { statusMsg.textContent = ''; }, 2000);
  });
});

// 背景图片
bgFileBtn.addEventListener('click', () => bgFileInput.click());
bgFileInput.addEventListener('change', () => {
  const file = bgFileInput.files[0];
  if (!file) return;
  bgStatus.textContent = '正在读取...';
  const reader = new FileReader();
  reader.onload = () => { bgUrlInput.dataset.bgData = reader.result; bgUrlInput.value = '(本地图片 - 已选择)'; bgStatus.textContent = '已加载，点击保存'; };
  reader.onerror = () => { bgStatus.textContent = '读取失败'; };
  reader.readAsDataURL(file);
});
bgSaveBtn.addEventListener('click', () => {
  const url = bgUrlInput.dataset.bgData || bgUrlInput.value.trim();
  if (!url || url === '(本地图片已设置)' || url === '(本地图片 - 已选择)') { bgStatus.textContent = '请先输入图片URL或选择文件'; return; }
  chrome.storage.local.set({ bgImage: url }, () => { bgStatus.textContent = '已保存'; setTimeout(() => { bgStatus.textContent = ''; }, 2500); });
});
bgClearBtn.addEventListener('click', () => {
  chrome.storage.local.remove('bgImage', () => { bgUrlInput.value = ''; delete bgUrlInput.dataset.bgData; bgStatus.textContent = '已清除'; setTimeout(() => { bgStatus.textContent = ''; }, 2000); });
});

// ========== 笔记功能 ==========
function genId() { return Date.now().toString(36) + Math.random().toString(36).substring(2, 8); }

async function getNotebooks() {
  const data = await chrome.storage.local.get({ notebooks: [], activeNotebookId: '' });
  return { notebooks: data.notebooks || [], activeId: data.activeNotebookId };
}

async function saveNotebooks(notebooks, activeId) {
  await chrome.storage.local.set({ notebooks, activeNotebookId: activeId || '' });
}

// 渲染整个笔记面板
async function renderNotesPanel() {
  const { notebooks, activeId } = await getNotebooks();

  // 渲染笔记本下拉
  notebookSelect.innerHTML = '';
  notebooks.forEach(nb => {
    const opt = document.createElement('option');
    opt.value = nb.id;
    opt.textContent = nb.name + ' (' + (nb.notes || []).length + ')';
    if (nb.id === activeId) opt.selected = true;
    notebookSelect.appendChild(opt);
  });
  if (notebooks.length === 0) {
    const opt = document.createElement('option');
    opt.value = ''; opt.textContent = '无笔记本'; opt.disabled = true;
    notebookSelect.appendChild(opt);
  }

  renderNoteList(notebooks, activeId);
}

function renderNoteList(notebooks, activeId) {
  const search = (noteSearch.value || '').toLowerCase();
  const nb = notebooks.find(n => n.id === activeId);
  const notes = nb ? (nb.notes || []) : [];

  const filtered = search ? notes.filter(n => n.source.toLowerCase().includes(search) || n.translation.toLowerCase().includes(search)) : notes;

  noteList.innerHTML = '';
  if (filtered.length === 0) {
    noteList.innerHTML = '<p class="note-empty">' + (search ? '没有匹配的笔记' : '暂无笔记，划词翻译后点击「📝 加入笔记」即可保存') + '</p>';
    return;
  }

  filtered.forEach(note => {
    const div = document.createElement('div');
    div.className = 'note-item';
    div.innerHTML = `
      <div class="note-source">${escHtml(note.source)}</div>
      <div class="note-translation">→ ${escHtml(note.translation)}</div>
      <div class="note-meta">
        <span>${formatDate(note.createdAt)}</span>
        <button class="note-del-btn" data-id="${note.id}">删除</button>
      </div>
    `;
    div.querySelector('.note-del-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      await deleteNote(note.id);
    });
    div.addEventListener('click', () => {
      // 点击笔记可复制原文+翻译
      navigator.clipboard.writeText(note.source + '\n' + note.translation).then(() => {
        div.style.background = '#e8f5e9';
        setTimeout(() => { div.style.background = ''; }, 600);
      }).catch(() => {});
    });
    noteList.appendChild(div);
  });
}

async function deleteNote(noteId) {
  const { notebooks, activeId } = await getNotebooks();
  const nb = notebooks.find(n => n.id === activeId);
  if (!nb) return;
  nb.notes = nb.notes.filter(n => n.id !== noteId);
  await saveNotebooks(notebooks, activeId);
  renderNotesPanel();
}

// 新建笔记本
nbNewBtn.addEventListener('click', async () => {
  const name = prompt('输入笔记本名称：');
  if (!name || !name.trim()) return;
  const { notebooks, activeId } = await getNotebooks();
  const id = genId();
  notebooks.push({ id, name: name.trim(), createdAt: Date.now(), notes: [] });
  await saveNotebooks(notebooks, id);
  await renderNotesPanel();
});

// 重命名笔记本
nbRenameBtn.addEventListener('click', async () => {
  const { notebooks, activeId } = await getNotebooks();
  if (!activeId) return;
  const nb = notebooks.find(n => n.id === activeId);
  if (!nb) return;
  const name = prompt('重命名笔记本：', nb.name);
  if (!name || !name.trim()) return;
  nb.name = name.trim();
  await saveNotebooks(notebooks, activeId);
  await renderNotesPanel();
});

// 删除笔记本
nbDelBtn.addEventListener('click', async () => {
  const { notebooks, activeId } = await getNotebooks();
  if (!activeId || notebooks.length <= 1) { alert('至少保留一个笔记本'); return; }
  const nb = notebooks.find(n => n.id === activeId);
  if (!confirm('确定删除笔记本「' + nb.name + '」及其所有笔记？')) return;
  const newList = notebooks.filter(n => n.id !== activeId);
  await saveNotebooks(newList, newList[0]?.id || '');
  await renderNotesPanel();
});

// 切换笔记本
notebookSelect.addEventListener('change', async () => {
  const { notebooks } = await getNotebooks();
  await saveNotebooks(notebooks, notebookSelect.value);
  renderNoteList(notebooks, notebookSelect.value);
});

// 搜索
noteSearch.addEventListener('input', async () => {
  const { notebooks, activeId } = await getNotebooks();
  renderNoteList(notebooks, activeId);
});

// 导出 Anki（制表符分隔，可直接导入 Anki）
exportAnkiBtn.addEventListener('click', async () => {
  const { notebooks } = await getNotebooks();
  // Anki 导入格式：Front<TAB>Back<TAB>Tags
  let txt = '';
  txt += '#separator:tab\n';
  txt += '#html:false\n';
  txt += '#columns:正面\t背面\t标签\n';
  txt += '#deck:翻译笔记\n';
  txt += '#notetype:基础\n';
  txt += '\n';
  notebooks.forEach(nb => {
    (nb.notes || []).forEach(note => {
      txt += `${note.source}\t${note.translation}\tfanyi ${nb.name}\n`;
    });
  });
  download('anki_翻译卡片_' + formatDateStr() + '.txt', txt);
});

// 导出 TXT（纯文本，方便阅读）
exportTxtBtn.addEventListener('click', async () => {
  const { notebooks } = await getNotebooks();
  let txt = '';
  notebooks.forEach(nb => {
    txt += '══════ ' + nb.name + ' ══════\n\n';
    if ((nb.notes || []).length === 0) {
      txt += '  （空）\n\n';
    } else {
      (nb.notes || []).forEach((note, i) => {
        txt += (i + 1) + '. ' + note.source + '\n';
        txt += '   → ' + note.translation + '\n';
        txt += '   ' + formatDate(note.createdAt) + '\n\n';
      });
    }
  });
  download('翻译笔记_' + formatDateStr() + '.txt', txt);
});

// 导出 JSON（完整备份，可导入恢复）
exportJsonBtn.addEventListener('click', async () => {
  const { notebooks } = await getNotebooks();
  download('翻译笔记_' + formatDateStr() + '.json', JSON.stringify(notebooks, null, 2));
});

function download(filename, content) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
function formatDate(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function pad(n) { return n < 10 ? '0' + n : n; }
function formatDateStr() {
  const d = new Date();
  return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
}

// ========== 截图翻译 ==========
document.getElementById('screenshot-btn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.tabs.sendMessage(tab.id, { type: 'START_SCREENSHOT' });
  window.close();
});

// ========== 阅读模式 ==========
document.getElementById('reading-mode-btn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_READING_MODE' }, { frameId: 0 });
  window.close();
});

// ========== 复习模式 ==========
const reviewStartBtn = document.getElementById('review-start-btn');
const reviewPanel = document.getElementById('review-panel');
const reviewPrompt = document.getElementById('review-prompt');
const reviewQuestion = document.getElementById('review-question');
const reviewInput = document.getElementById('review-input');
const reviewFeedback = document.getElementById('review-feedback');
const reviewSubmitBtn = document.getElementById('review-submit-btn');
const reviewNextBtn = document.getElementById('review-next-btn');
const reviewEndBtn = document.getElementById('review-end-btn');
const reviewCorrectEl = document.getElementById('review-correct');
const reviewTotalEl = document.getElementById('review-total');
const noteSearchInput = document.getElementById('note-search');

let reviewNotes = [];
let reviewCurrent = null;
let reviewCorrect = 0;
let reviewTotal = 0;
let reviewAnswered = false;

reviewStartBtn.addEventListener('click', async () => {
  const { notebooks } = await getNotebooks();
  reviewNotes = [];
  notebooks.forEach(nb => {
    (nb.notes || []).forEach(note => {
      if (note.source && note.translation) reviewNotes.push(note);
    });
  });
  if (reviewNotes.length === 0) {
    alert('笔记里没有单词，请先保存一些笔记');
    return;
  }
  // 隐藏笔记列表和搜索，显示复习面板
  noteList.style.display = 'none';
  noteSearchInput.style.display = 'none';
  reviewStartBtn.style.display = 'none';
  reviewPanel.style.display = 'block';
  reviewCorrect = 0;
  reviewTotal = 0;
  reviewAnswered = false;
  reviewCorrectEl.textContent = '0';
  reviewTotalEl.textContent = '0';
  nextReviewQuestion();
});

function nextReviewQuestion() {
  const idx = Math.floor(Math.random() * reviewNotes.length);
  reviewCurrent = reviewNotes[idx];
  reviewAnswered = false;
  reviewInput.value = '';
  reviewInput.focus();
  reviewFeedback.textContent = '';
  reviewFeedback.className = 'review-feedback';
  reviewSubmitBtn.style.display = '';
  reviewNextBtn.style.display = 'none';

  // 随机决定出题方向：显示单词猜翻译，或显示翻译猜单词
  const showWord = Math.random() > 0.5;
  reviewCurrent._showWord = showWord;
  if (showWord) {
    reviewPrompt.textContent = '请输入中文翻译：';
    reviewQuestion.textContent = reviewCurrent.source;
  } else {
    reviewPrompt.textContent = '请拼写对应的英文单词：';
    reviewQuestion.textContent = reviewCurrent.translation;
  }
}

reviewSubmitBtn.addEventListener('click', () => {
  if (reviewAnswered || !reviewCurrent) return;
  reviewAnswered = true;
  reviewTotal++;
  reviewTotalEl.textContent = reviewTotal;

  const userAnswer = reviewInput.value.trim();
  const correct = reviewCurrent._showWord
    ? reviewCurrent.translation
    : reviewCurrent.source;
  const isCorrect = userAnswer.toLowerCase() === correct.toLowerCase();

  if (isCorrect) {
    reviewCorrect++;
    reviewCorrectEl.textContent = reviewCorrect;
    reviewFeedback.textContent = '✅ 正确！';
    reviewFeedback.className = 'review-feedback correct';
  } else {
    reviewFeedback.innerHTML = '❌ 错误！正确答案是：<br><b>' + correct + '</b>';
    reviewFeedback.className = 'review-feedback incorrect';
  }
  reviewSubmitBtn.style.display = 'none';
  reviewNextBtn.style.display = '';
});

reviewNextBtn.addEventListener('click', () => {
  nextReviewQuestion();
});

reviewInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    if (reviewAnswered) {
      nextReviewQuestion();
    } else {
      reviewSubmitBtn.click();
    }
  }
});

reviewEndBtn.addEventListener('click', () => {
  reviewPanel.style.display = 'none';
  noteList.style.display = '';
  noteSearchInput.style.display = '';
  reviewStartBtn.style.display = '';
});
