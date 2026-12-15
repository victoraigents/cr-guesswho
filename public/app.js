import { homeView, waitingView } from './js/lobby.js';
import { createGameScreen } from './js/game.js';

const socket = window.io();
const root = document.getElementById('app');
const toastEl = document.getElementById('toast');
const params = new URLSearchParams(location.search);

const state = {
  name: localStorage.getItem('cs:name') || '',
  boardSize: Number(localStorage.getItem('cs:size')) || 24,
  inviteCode: (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4),
  room: null,
  error: '',
  busy: false,
};

// The game screen updates itself in place; the lobby screens are re-rendered.
let gameScreen = null;
let gameRoomCode = null;

function inviteLink(code) {
  return `${location.origin}/?room=${code}`;
}

function render() {
  const inGame = state.room?.status === 'playing';
  document.body.classList.toggle('in-game', inGame);
  if (inGame) {
    if (!gameScreen || gameRoomCode !== state.room.code) {
      closeGame();
      const container = document.createElement('div');
      container.className = 'game-root';
      root.replaceChildren(container);
      gameScreen = createGameScreen(container, { send, leave: leaveRoom, toast });
      gameRoomCode = state.room.code;
      keepAwake();
    }
    gameScreen.update(state.room);
    return;
  }
  closeGame();
  const view = state.room
    ? waitingView({ room: state.room, canShare: !!navigator.share })
    : homeView(state);
  root.innerHTML = String(view);
}

function closeGame() {
  if (!gameScreen) return;
  gameScreen.destroy();
  gameScreen = null;
  gameRoomCode = null;
  releaseWakeLock();
}

let toastTimer;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

// Keep the phone screen on during a game, where supported.
let wakeLock = null;
async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not allowed: ignore */ }
}
function releaseWakeLock() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && gameScreen) keepAwake();
});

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

/** Emits an event and resolves with the server's { ok, ... } reply. */
function send(event, payload = {}) {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload, (err, res) => {
      resolve(err ? { ok: false, message: 'The server is not responding. Check your connection.' } : res);
    });
  });
}

/** Like send, for lobby screens: shows a busy state and the error message. */
async function request(event, payload) {
  state.busy = true;
  state.error = '';
  render();
  const res = await send(event, payload);
  state.busy = false;
  if (!res.ok) state.error = res.message;
  render();
  return res;
}

function setUrl(code) {
  history.replaceState(null, '', code ? `/?room=${code}` : '/');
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
  await send('room:leave');
  state.room = null;
  state.error = '';
  setUrl('');
  render();
}

root.addEventListener('click', async (event) => {
  const target = event.target.closest('[data-action]');
  if (!target || target.closest('.game-root')) return;
  const { action } = target.dataset;
  if (action === 'size') {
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
      toast(`Room code: ${state.room.code}`);
    }
  }
});

root.addEventListener('submit', (event) => {
  if (event.target.dataset.form !== 'join') return;
  event.preventDefault();
  joinRoom(event.target.code.value);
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
