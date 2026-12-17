import { homeView, waitingView, restoringView, publicRoomsList } from './js/lobby.js';
import { createGameScreen } from './js/game.js';
import { createHype } from './js/hype.js';

const socket = window.io();
const root = document.getElementById('app');
const toastEl = document.getElementById('toast');
const bannerEl = document.getElementById('banner');
const params = new URLSearchParams(location.search);
const hype = createHype({ root });

function loadOptions() {
  try {
    const saved = JSON.parse(localStorage.getItem('cs:options'));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

// The seat in the current room ({ code, playerId, token }), kept across reloads.
const SESSION_KEY = 'cs:session';
function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY));
    return s && typeof s.code === 'string' && typeof s.playerId === 'string' && typeof s.token === 'string' ? s : null;
  } catch {
    return null;
  }
}
function saveSession({ code, playerId, token }) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ code, playerId, token }));
}
function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

const state = {
  name: localStorage.getItem('cs:name') || '',
  boardSize: Number(localStorage.getItem('cs:size')) || 24,
  options: loadOptions(),
  inviteCode: (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4),
  room: null,
  error: '',
  busy: false,
  restoring: false,
  publicRooms: [],
};

// An invite link to another room wins over an old session.
if (state.inviteCode && loadSession()?.code !== state.inviteCode) clearSession();
state.restoring = !!loadSession();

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
      gameScreen = createGameScreen(container, { send, leave: leaveRoom, toast, hype });
      gameRoomCode = state.room.code;
      keepAwake();
    }
    gameScreen.update(state.room);
    return;
  }
  closeGame();
  let view;
  if (state.room) view = waitingView({ room: state.room, canShare: !!navigator.share });
  else if (state.restoring) view = restoringView();
  else view = homeView({ ...state, hype: hype.enabled, sound: hype.soundEnabled });
  root.innerHTML = String(view);
  renderPublicRooms();
}

/** Updates only the public room list, so typing a nickname is not interrupted. */
function renderPublicRooms() {
  const el = root.querySelector('[data-ref="public-rooms"]');
  if (el) el.innerHTML = String(publicRoomsList(state.publicRooms, { busy: state.busy }));
}

function closeGame() {
  if (!gameScreen) return;
  gameScreen.destroy();
  hype.stop();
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
  const res = await request('room:create', { name: state.name, boardSize: state.boardSize, options: state.options });
  if (res.ok) {
    saveSession(res);
    setUrl(res.code);
  }
}

async function joinRoom(code) {
  if (!readName()) return;
  const res = await request('room:join', { code, name: state.name });
  if (res.ok) {
    saveSession(res);
    state.inviteCode = '';
    setUrl(res.code);
  }
}

async function leaveRoom() {
  clearSession();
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
  } else if (action === 'join-public') {
    joinRoom(target.dataset.code);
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

root.addEventListener('change', (event) => {
  // A display preference of this player, in the lobby or in a game.
  if (event.target.dataset?.pref === 'hype') {
    hype.setEnabled(event.target.checked);
    if (!gameScreen) render(); // show or hide the sound switch
    return;
  }
  if (event.target.dataset?.pref === 'hype-sound') {
    hype.setSoundEnabled(event.target.checked);
    return;
  }
  const key = event.target.dataset?.option;
  if (!key) return;
  state.options = { ...state.options, [key]: event.target.checked };
  localStorage.setItem('cs:options', JSON.stringify(state.options));
});

root.addEventListener('input', (event) => {
  if (event.target.id === 'name') state.name = event.target.value;
  if (event.target.id === 'code') {
    event.target.value = event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  }
});

socket.on('lobby:rooms', (rooms) => {
  state.publicRooms = Array.isArray(rooms) ? rooms : [];
  renderPublicRooms();
});

async function watchLobby() {
  const res = await send('lobby:watch');
  if (res.ok) {
    state.publicRooms = res.rooms;
    renderPublicRooms();
  }
}

socket.on('room:state', (room) => {
  state.room = room;
  render();
});

/** Back to the home screen, with a message. */
function dropRoom(message) {
  clearSession();
  state.room = null;
  state.restoring = false;
  state.error = message;
  setUrl('');
  render();
}

function showBanner(text) {
  bannerEl.textContent = text;
  bannerEl.hidden = !text;
}

async function rejoin() {
  const session = loadSession();
  if (!session) {
    if (state.restoring) { state.restoring = false; render(); }
    return;
  }
  const res = await send('room:rejoin', session);
  if (res.ok) {
    state.restoring = false;
    setUrl(session.code);
  } else if (res.error === 'invalid_session') {
    dropRoom(state.room ? 'This game has ended or expired.' : '');
  }
}

socket.on('connect', () => {
  showBanner('');
  rejoin();
  watchLobby();
});

socket.on('disconnect', () => {
  if (state.room) showBanner('Connection lost. Reconnecting…');
});

socket.on('connect_error', () => {
  if (state.room || state.restoring) showBanner('Cannot reach the server. Retrying…');
});

socket.on('room:closed', () => dropRoom('The room expired after a long pause.'));
socket.on('room:replaced', () => dropRoom('This game is now open in another tab or window.'));

// Phones pause background tabs: resync as soon as the page is visible again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!socket.connected) socket.connect();
  else if (state.room) rejoin();
});

render();
