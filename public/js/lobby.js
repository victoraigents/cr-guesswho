import { html } from './dom.js';

export const BOARD_SIZES = [12, 16, 20, 24, 30];

/** Room options, shown as switches when creating a room. */
export const ROOM_OPTIONS = [
  { key: 'chooseSecret', label: 'Choose your own card', hint: 'Each player picks their secret card instead of getting a random one.' },
  { key: 'warnRuledOut', label: 'Warn when your card is ruled out', hint: 'Get an alert if your opponent rules out your secret card, usually a sign of a wrong answer.' },
  { key: 'faceToFace', label: 'Face to face', hint: 'Sitting together? Ask questions out loud: no turns, just your board, your card and Guess.' },
  { key: 'troopsOnly', label: 'Troops only', hint: 'The board has troops only: no spells or buildings.' },
  { key: 'public', label: 'Public room', hint: 'List it on the home screen so anyone can join, no code needed.' },
];

function optionSwitches(options) {
  return html`
    <div class="options" role="group" aria-label="Room options">
      ${ROOM_OPTIONS.map((o) => html`
        <label class="switch">
          <input type="checkbox" data-option="${o.key}" ${options[o.key] ? 'checked' : ''}>
          <span class="track" aria-hidden="true"></span>
          <span class="text"><b>${o.label}</b><small>${o.hint}</small></span>
        </label>`)}
    </div>`;
}

/** The hype mode switch: a display preference of this player, not a room option. */
export function hypeSwitch(on) {
  return html`
    <label class="switch">
      <input type="checkbox" data-pref="hype" ${on ? 'checked' : ''}>
      <span class="track" aria-hidden="true"></span>
      <span class="text"><b>Hype animations</b><small>Explosions, emotes and arena callouts all game long, and huge animations when the end gets close. Just for you.</small></span>
    </label>`;
}

/** The hype sound switch, shown while hype mode is on. */
export function soundSwitch(on) {
  return html`
    <label class="switch">
      <input type="checkbox" data-pref="hype-sound" ${on ? 'checked' : ''}>
      <span class="track" aria-hidden="true"></span>
      <span class="text"><b>Hype sound</b><small>Explosions, airhorns and a battle beat that speeds up as the game gets close.</small></span>
    </label>`;
}

export function optionBadges(options = {}) {
  const on = ROOM_OPTIONS.filter((o) => options[o.key]);
  return on.length ? html`<div class="badges">${on.map((o) => html`<span class="badge">${o.label}</span>`)}</div>` : '';
}

export function homeView({ name, boardSize, options, inviteCode, error, busy, hype = false, sound = false }) {
  const createPanel = html`
    <section class="panel">
      <h2>New room</h2>
      <p class="hint">How many cards on the board?</p>
      <div class="segmented" role="radiogroup" aria-label="Number of cards">
        ${BOARD_SIZES.map((size) => html`
          <button type="button" role="radio" aria-checked="${size === boardSize}"
            class="${size === boardSize ? 'on' : ''}" data-action="size" data-size="${size}">${size}</button>`)}
      </div>
      ${optionSwitches(options)}
      <button type="button" class="btn primary block" data-action="create" ${busy ? 'disabled' : ''}>Create room</button>
    </section>`;
  const joinPanel = html`
    <form class="panel ${inviteCode ? 'invited' : ''}" data-form="join">
      <h2>${inviteCode ? 'You are invited!' : 'Join a room'}</h2>
      <div class="row">
        <input id="code" name="code" class="code-input" value="${inviteCode}" maxlength="4" placeholder="CODE"
          autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Room code" required>
        <button class="btn ${inviteCode ? 'primary' : ''}" ${busy ? 'disabled' : ''}>Join</button>
      </div>
    </form>`;

  return html`
    <section class="screen home">
      <header class="hero">
        <h1 class="logo">Card Sleuth</h1>
        <p class="tagline">Find your opponent's secret Clash Royale card before they find yours.</p>
      </header>
      <label class="panel field">
        <span>Your nickname</span>
        <input id="name" name="name" value="${name}" maxlength="20" autocomplete="nickname" placeholder="e.g. Hog Rider fan" required>
      </label>
      ${inviteCode ? [joinPanel, createPanel] : [createPanel, joinPanel]}
      <section class="panel public-rooms" aria-live="polite">
        <h2>Public rooms</h2>
        <div data-ref="public-rooms"></div>
      </section>
      <p class="error" role="alert">${error}</p>
      <section class="panel prefs">
        <h2>Display</h2>
        ${hypeSwitch(hype)}
        ${hype ? soundSwitch(sound) : ''}
      </section>
      <details class="panel rules">
        <summary>How to play</summary>
        <ol>
          <li>Both players get the same random board, and the game gives each of you a secret card from it.</li>
          <li>On your turn, ask a yes/no question ("Is it a spell?", "4 elixir or more?").</li>
          <li>Tap cards to rule them out from the answers.</li>
          <li>Name your opponent's card to win. A wrong guess crosses that card out (and uses your turn, unless you play face to face).</li>
        </ol>
      </details>
    </section>`;
}

export function waitingView({ room, canShare }) {
  return html`
    <section class="screen waiting">
      <p class="label">Room code</p>
      <div class="room-code" aria-label="Room code ${room.code.split('').join(' ')}">
        ${room.code.split('').map((ch) => html`<span>${ch}</span>`)}
      </div>
      <p class="hint">Send the link or the code to your opponent.</p>
      <div class="stack">
        ${canShare ? html`<button type="button" class="btn primary block" data-action="share">Share invite link</button>` : ''}
        <button type="button" class="btn block ${canShare ? '' : 'primary'}" data-action="copy">Copy invite link</button>
      </div>
      <div class="waiting-dots" aria-live="polite">Waiting for an opponent<span>.</span><span>.</span><span>.</span></div>
      <p class="hint">${room.boardSize} cards on the board</p>
      ${optionBadges(room.options)}
      <button type="button" class="btn ghost" data-action="leave">Leave room</button>
    </section>`;
}

export function restoringView() {
  return html`
    <section class="screen waiting">
      <h1 class="logo">Card Sleuth</h1>
      <div class="waiting-dots" aria-live="polite">Resuming your game<span>.</span><span>.</span><span>.</span></div>
    </section>`;
}

/** The public rooms waiting for a player, shown on the home screen. */
export function publicRoomsList(rooms = [], { busy = false } = {}) {
  if (!rooms.length) {
    return html`<p class="hint">No public room right now. Create one with <b>Public room</b> on, and it shows up here for everyone.</p>`;
  }
  return html`
    <ul class="public-list">
      ${rooms.map((room) => html`
        <li>
          <div class="who">
            <b>${room.host}</b>
            <small>${room.boardSize} cards</small>
            ${optionBadges({ ...room.options, public: false })}
          </div>
          <button type="button" class="btn primary" data-action="join-public" data-code="${room.code}" ${busy ? 'disabled' : ''}
            aria-label="Join ${room.host}'s room">Join</button>
        </li>`)}
    </ul>`;
}
