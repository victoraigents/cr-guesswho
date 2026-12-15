import { html } from './dom.js';

export function cardView(card) {
  return html`
    <figure class="card" data-key="${card.key}">
      <img src="${card.image}" alt="${card.name}" width="150" height="180" loading="lazy" decoding="async">
      <figcaption>${card.name}</figcaption>
    </figure>`;
}

export function boardView(room) {
  return html`
    <section class="screen game">
      <header class="topbar">
        <span class="room-tag">${room.code}</span>
        <span class="players">${room.you.name} <em>vs</em> ${room.opponent?.name ?? '…'}
          ${room.opponent && !room.opponent.connected ? html`<small class="offline">(offline)</small>` : ''}</span>
      </header>
      <div class="board" style="--count:${room.board.length}">
        ${room.board.map(cardView)}
      </div>
    </section>`;
}
