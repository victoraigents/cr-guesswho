import { html } from './dom.js';

export const BOARD_SIZES = [12, 16, 20, 24, 30];

export function homeView({ name, boardSize, inviteCode, error, busy }) {
  const createPanel = html`
    <section class="panel">
      <h2>New room</h2>
      <p class="hint">How many cards on the board?</p>
      <div class="segmented" role="radiogroup" aria-label="Number of cards">
        ${BOARD_SIZES.map((size) => html`
          <button type="button" role="radio" aria-checked="${size === boardSize}"
            class="${size === boardSize ? 'on' : ''}" data-action="size" data-size="${size}">${size}</button>`)}
      </div>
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
      <p class="error" role="alert">${error}</p>
      <details class="panel rules">
        <summary>How to play</summary>
        <ol>
          <li>Both players get the same random board, and the game gives each of you a secret card from it.</li>
          <li>On your turn, ask a yes/no question ("Is it a spell?", "4 elixir or more?").</li>
          <li>Tap cards to rule them out from the answers.</li>
          <li>Name your opponent's card to win. A wrong guess loses!</li>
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
