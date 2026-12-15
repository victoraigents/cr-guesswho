import { html } from './js/dom.js';
import { homeView, waitingView } from './js/lobby.js';
import { boardView } from './js/board.js';

const socket = window.io();
const root = document.getElementById('app');
const params = new URLSearchParams(location.search);

const state = {
  name: localStorage.getItem('cs:name') || '',
  boardSize: Number(localStorage.getItem('cs:size')) || 24,
  inviteCode: (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4),
  room: null,
  error: '',
  busy: false,
  toast: '',
};

function inviteLink(code) {
  return `${location.origin}/?room=${code}`;
}

function render() {
  let view;
  if (!state.room) view = homeView(state);
  else if (state.room.status === 'waiting') view = waitingView({ room: state.room, canShare: !!navigator.share });
  else view = boardView(state.room);
  root.innerHTML = String(html`${view}<div class="toast ${state.toast ? 'show' : ''}" role="status">${state.toast}</div>`);
}

let toastTimer;
function toast(message) {
  state.toast = message;
  render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = ''; render(); }, 2200);
}

function readName() {
  const input = document.getElementById('name');
  state.name = (input?.value || '').trim();
  localStorage.setItem('cs:name', state.name);
  if (!state.name) {
    state.error = 'Please enter a nickname first.';
    render();
    document.getElementById('name')?.focus();
    return false;
  }
  return true;
}

function request(event, payload) {
  state.busy = true;
  state.error = '';
  render();
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload, (err, res) => {
      state.busy = false;
      if (err) res = { ok: false, message: 'The server is not responding. Check your connection.' };
      if (!res.ok) state.error = res.message;
      render();
      resolve(res);
    });
  });
}

function setUrl(code) {
  const url = code ? `/?room=${code}` : '/';
  history.replaceState(null, '', url);
}

async function createRoom() {
  if (!readName()) return;
  const res = await request('room:create', { name: state.name, boardSize: state.boardSize });
  if (res.ok) setUrl(res.code);
}

async function joinRoom(code) {
  if (!readName()) return;
  const res = await request('room:join', { code, name: state.name });
  if (res.ok) {
    state.inviteCode = '';
    setUrl(res.code);
  }
}

async function leaveRoom() {
  await request('room:leave', {});
  state.room = null;
  setUrl('');
  render();
}

root.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const { action } = target.dataset;
  if (action === 'size') {
    state.name = document.getElementById('name')?.value ?? state.name;
    state.boardSize = Number(target.dataset.size);
    localStorage.setItem('cs:size', String(state.boardSize));
    render();
  } else if (action === 'create') {
    createRoom();
  } else if (action === 'leave') {
    leaveRoom();
  } else if (action === 'share') {
    try {
      await navigator.share({ title: 'Card Sleuth', text: `Join my Card Sleuth room ${state.room.code}`, url: inviteLink(state.room.code) });
    } catch { /* cancelled */ }
  } else if (action === 'copy') {
    try {
      await navigator.clipboard.writeText(inviteLink(state.room.code));
      toast('Link copied');
    } catch {
      toast(`Code: ${state.room.code}`);
    }
  }
});

root.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.dataset.form === 'join') joinRoom(event.target.code.value);
});

root.addEventListener('input', (event) => {
  if (event.target.id === 'name') state.name = event.target.value;
  if (event.target.id === 'code') {
    event.target.value = event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  }
});

socket.on('room:state', (room) => {
  state.room = room;
  render();
});

socket.on('disconnect', () => {
  if (state.room) {
    state.room = null;
    state.error = 'Connection lost. The room was closed.';
    setUrl('');
    render();
  }
});

render();
