import { saved } from '../core/storage.js';
const $ = id => document.getElementById(id);
let boardEntries = Array.isArray(saved.get('board', [])) ? saved.get('board', []) : [];
const BOARD_URL = '';   // point this at a server endpoint to share the board between players; it stays local otherwise

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mergeBoards(...lists) {
  return lists.flat().filter(e => e && typeof e.wave === 'number')
    .sort((a, b) => b.wave - a.wave || (b.score ?? 0) - (a.score ?? 0)).slice(0, 10);
}

function boardRows(n, fresh) {
  if (!boardEntries.length) return '<div class="boardRow"><span class="dim">no runs yet</span></div>';
  return boardEntries.slice(0, n).map((e, i) =>
    `<div class="boardRow${e === fresh ? ' me' : ''}"><span>${i + 1}. ${escapeHtml(e.name)}</span><b>${e.wave}</b></div>`).join('');
}

function renderBoard(fresh = null) {
  $('board').innerHTML = '<div class="boardTitle">TOP RUNS · WAVE</div>' + boardRows(5, fresh);
  $('boardOver').innerHTML = '<div class="boardTitle">TOP RUNS · WAVE</div>' + boardRows(10, fresh);
}

function recordRun(wave, score) {
  const entry = { name: saved.get('name', 'PLAYER'), wave, score, t: Date.now() };
  boardEntries = mergeBoards(boardEntries, [entry]);
  saved.set('board', boardEntries);
  renderBoard(entry);
  if (BOARD_URL) fetch(BOARD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) }).catch(() => {});
}

function syncBoard() {
  if (!BOARD_URL) return;
  fetch(BOARD_URL).then(r => r.json()).then(remote => {
    if (!Array.isArray(remote)) return;
    boardEntries = mergeBoards(boardEntries, remote);
    saved.set('board', boardEntries);
    renderBoard();
  }).catch(() => {});
}

export { recordRun, renderBoard, syncBoard };
