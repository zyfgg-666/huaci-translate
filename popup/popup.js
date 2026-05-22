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

// ========== 笔记面板元素 ==========
const notebookSelect = document.getElementById('notebook-select');
const nbNewBtn = document.getElementById('nb-new-btn');
const nbRenameBtn = document.getElementById('nb-rename-btn');
const nbDelBtn = document.getElementById('nb-del-btn');
const noteSearch = document.getElementById('note-search');
const noteList = document.getElementById('note-list');
const exportJsonBtn = document.getElementById('export-json-btn');
const exportCsvBtn = document.getElementById('export-csv-btn');

// ========== 加载设置 ==========
chrome.storage.sync.get({ targetLang: 'zh-CN', baiduAppId: '', baiduKey: '' }, data => {
  langSelect.value = data.targetLang;
  appIdInput.value = data.baiduAppId;
  keyInput.value = data.baiduKey;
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

// 导出 JSON
exportJsonBtn.addEventListener('click', async () => {
  const { notebooks } = await getNotebooks();
  download('翻译笔记_' + formatDateStr() + '.json', JSON.stringify(notebooks, null, 2));
});

// 导出 CSV
exportCsvBtn.addEventListener('click', async () => {
  const { notebooks } = await getNotebooks();
  let csv = '﻿单词,翻译,笔记本,时间\n';
  notebooks.forEach(nb => {
    (nb.notes || []).forEach(note => {
      csv += `${csvCell(note.source)},${csvCell(note.translation)},${csvCell(nb.name)},${csvCell(formatDate(note.createdAt))}\n`;
    });
  });
  download('翻译笔记_' + formatDateStr() + '.csv', csv);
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

function csvCell(v) { return '"' + (v || '').replace(/"/g, '""') + '"'; }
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
