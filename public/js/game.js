import { html, vibrate } from './dom.js';
import { fitBoard, captionFont, GAP } from './fit.js';
import { newMilestones, reachMilestones, completedLines } from './hype.js';
import { effectsPicker, soundSwitch } from './lobby.js';

const LONG_PRESS_MS = 450;
const MOVE_TOLERANCE = 10;

export const QUESTION_CHIPS = [
  'Is it a Troop?',
  'Is it a Spell?',
  'Is it a Building?',
  'Does it cost 4 elixir or more?',
  'Does it cost 3 elixir or less?',
  'Is it Common?',
  'Is it Rare?',
  'Is it Epic?',
  'Is it Legendary?',
  'Is it a Champion?',
  'Can it fly?',
  'Does it attack from range?',
  'Does it have a weapon?',
  'Is it more than one unit?',
];

function cardMeta(card) {
  return `${card.elixir} elixir · ${card.type} · ${card.rarity}`;
}

/**
 * The in-game screen. It is created once per room and then updated in place,
 * so that typing a question, scrolling the board or reading the log is not
 * reset by every state update.
 */
export function createGameScreen(root, { send, leave, toast, hype }) {
  const ui = {
    guessMode: false,
    secretShown: false,
    sheet: null, // null | 'log' | { detail: key }
    resultDismissed: false,
    boardSig: '',
    panelSig: '',
    lastPrompt: '',
    warned: false,
    lastWrongGuess: '',
    milestones: newMilestones(),
    cols: 0, // columns of the current board layout, for line rays
  };
  const pendingFlips = new Map(); // key -> { down, count }
  let room = null;
  let cards = new Map();

  root.innerHTML = String(html`
    <section class="screen game">
      <header class="topbar">
        <span class="room-tag" data-ref="code"></span>
        <span class="turn-pill" data-ref="turn" aria-live="polite"></span>
        <span class="opp" data-ref="opp"></span>
        <button type="button" class="icon-btn sound-btn" data-action="sound" data-ref="sound" hidden></button>
        <button type="button" class="icon-btn" data-action="log" aria-label="Game log and menu">Log</button>
      </header>
      <div class="board-wrap" data-ref="wrap">
        <div class="board" data-ref="board"></div>
      </div>
      <div class="game-panel" data-ref="panel"></div>
      <div class="sheet-backdrop" data-ref="backdrop" data-action="close-sheet" hidden></div>
      <div class="sheet" data-ref="sheet" role="dialog" aria-modal="true" hidden></div>
    </section>`);
  const ref = (name) => root.querySelector(`[data-ref="${name}"]`);
  const els = {
    code: ref('code'), turn: ref('turn'), opp: ref('opp'), wrap: ref('wrap'), board: ref('board'),
    panel: ref('panel'), backdrop: ref('backdrop'), sheet: ref('sheet'), sound: ref('sound'),
  };

  // ---- Board layout ----
  function layout() {
    if (!room) return;
    const { width, height } = els.wrap.getBoundingClientRect();
    const fit = fitBoard(Math.floor(width), Math.floor(height), room.board.length);
    els.board.style.setProperty('--cols', fit.cols);
    ui.cols = fit.cols;
    els.board.style.setProperty('--card-w', `${fit.cardWidth}px`);
    els.board.style.setProperty('--caption', `${captionFont(fit.cardWidth)}px`);
    els.board.style.width = `${fit.cols * fit.cardWidth + (fit.cols - 1) * GAP}px`;
    els.wrap.classList.toggle('scroll', fit.scroll);
  }
  const resizeObserver = new ResizeObserver(layout);
  resizeObserver.observe(els.wrap);

  // ---- State helpers ----
  const game = () => room.game;
  const oppName = () => room.opponent?.name ?? 'Opponent';
  const isCrossed = (key) => game().wrongGuesses.includes(key);
  const isFlipped = (key) => {
    const pending = pendingFlips.get(key);
    if (pending) return pending.down;
    return game().flipped.includes(key);
  };
  function actionKind() {
    const g = game();
    if (g.phase === 'over') return 'over';
    if (room.opponent?.left) return 'opp-left';
    if (g.phase === 'choose') return g.secret ? 'wait-choice' : 'choose';
    if (g.phase === 'play') return ui.guessMode ? 'guess' : 'face';
    if (g.phase === 'answer') return g.question.by === 'you' ? 'waiting-answer' : 'must-answer';
    if (g.turn === 'you') return ui.guessMode ? 'guess' : 'ask';
    return 'opp-turn';
  }

  // ---- Rendering ----
  function renderBoard() {
    const sig = room.board.map((c) => c.key).join();
    if (sig !== ui.boardSig) {
      ui.boardSig = sig;
      els.board.innerHTML = String(html`${room.board.map((card) => html`
        <button type="button" class="card" data-key="${card.key}" aria-label="${card.name}">
          <img src="${card.image}" alt="" width="150" height="180" decoding="async" draggable="false">
          <span class="caption">${card.name}</span>
        </button>`)}`);
      layout();
    }
    for (const el of els.board.children) {
      const { key } = el.dataset;
      const down = isFlipped(key);
      const crossed = isCrossed(key);
      el.classList.toggle('down', down);
      el.classList.toggle('crossed', crossed);
      el.setAttribute('aria-pressed', String(down));
      el.setAttribute('aria-label', crossed ? `${cards.get(key).name} (wrong guess)` : cards.get(key).name);
    }
    els.board.classList.toggle('guessing', ui.guessMode);
    els.board.classList.toggle('choosing', actionKind() === 'choose');
  }

  function renderTopbar() {
    const g = game();
    els.code.textContent = room.code;
    let turnText;
    if (g.phase === 'over') turnText = g.winner === 'you' ? 'You won!' : 'You lost';
    else if (g.phase === 'play') turnText = 'Face to face';
    else if (g.phase === 'choose') turnText = g.secret ? `${oppName()} is choosing` : 'Pick your card';
    else if (g.phase === 'answer') turnText = g.question.by === 'you' ? `${oppName()} answers` : 'Answer!';
    else turnText = g.turn === 'you' ? 'Your turn' : `${oppName()}'s turn`;
    els.turn.textContent = turnText;
    const mine = (g.phase === 'ask' && g.turn === 'you') || (g.phase === 'answer' && g.question.by === 'opponent')
      || (g.phase === 'choose' && !g.secret);
    els.turn.classList.toggle('mine', mine && g.phase !== 'over');
    const presence = room.opponent?.left ? 'gone' : (room.opponent?.connected ? 'online' : 'offline');
    els.opp.innerHTML = String(html`
      <i class="dot ${presence === 'online' ? 'on' : 'off'}" title="${presence}"></i>
      <span class="opp-name">${oppName()}</span>${presence === 'online' ? '' : html`<small class="presence">(${presence})</small>`}
      <b>${g.opponentRemaining}</b><small> left</small>`);
    renderSoundButton();
  }

  /** The mute button, shown while hype mode is on. */
  function renderSoundButton() {
    els.sound.hidden = !hype.enabled;
    els.sound.textContent = hype.soundEnabled ? '🔊' : '🔇';
    els.sound.setAttribute('aria-label', hype.soundEnabled ? 'Mute hype sound' : 'Turn hype sound on');
  }
  const unsubscribe = hype.subscribe(() => {
    renderSoundButton();
    if (ui.sheet === 'log') renderSheet();
  });

  /** The latest answered question or wrong guess, whichever came last. */
  function lastEvent() {
    const log = game().log;
    for (let i = log.length - 1; i >= 0; i -= 1) {
      if (log[i].kind === 'guess' && !log[i].correct) {
        const name = cards.get(log[i].key)?.name ?? log[i].key;
        return log[i].by === 'you'
          ? html`<p class="last"><b class="no">Wrong</b> — it's not ${name}.</p>`
          : html`<p class="last">${oppName()} guessed ${name} — <b class="no">wrong!</b></p>`;
      }
      if (i > 0 && log[i].kind === 'answer' && log[i - 1].kind === 'question') {
        const who = log[i - 1].by === 'you' ? 'You' : oppName();
        return html`<p class="last"><span class="muted">${who} asked:</span> ${log[i - 1].text}
          <b class="${log[i].yes ? 'yes' : 'no'}">${log[i].yes ? 'YES' : 'NO'}</b></p>`;
      }
    }
    return '';
  }

  /** Alert shown to the owner of a secret card the opponent has ruled out. */
  function ruledOutWarning() {
    const g = game();
    if (!g.yourCardRuledOut || g.phase === 'over') return '';
    return html`<p class="warn-banner" role="alert"><b>⚠ ${oppName()} ruled out your card!</b> A question may have been misunderstood.</p>`;
  }

  function secretButton() {
    if (!game().secret) {
      return html`<div class="secret empty" aria-label="No secret card yet"><b>?</b><span>No card yet</span></div>`;
    }
    const card = cards.get(game().secret);
    return html`
      <button type="button" class="secret ${ui.secretShown ? 'shown' : ''} ${game().yourCardRuledOut && game().phase !== 'over' ? 'warned' : ''}" data-action="secret"
        aria-label="${ui.secretShown ? `Your card: ${card.name}. Tap to hide` : 'Show your secret card'}">
        <img src="${card.image}" alt="" width="150" height="180">
        <span>${ui.secretShown ? 'Your card' : 'Tap to see'}</span>
      </button>`;
  }

  function wrongGuessCost() {
    return game().phase === 'play' ? 'A wrong guess crosses it out.' : 'A wrong guess crosses it out and ends your turn.';
  }

  function actionArea(kind) {
    const g = game();
    switch (kind) {
      case 'ask':
        return html`
          <div class="chips" role="list" aria-label="Question ideas">
            ${QUESTION_CHIPS.map((q) => html`<button type="button" class="chip" role="listitem" data-action="chip" data-text="${q}">${q}</button>`)}
          </div>
          <form class="ask-row" data-form="ask">
            <input name="q" maxlength="140" placeholder="Ask a yes/no question…" autocomplete="off" enterkeyhint="send" aria-label="Your question">
            <button class="btn primary">Ask</button>
            <button type="button" class="btn guess-btn" data-action="guess-mode" aria-label="Guess ${oppName()}'s card">Guess</button>
          </form>`;
      case 'guess':
        return html`
          <p class="state"><b>Guess mode.</b> Tap the card you think ${oppName()} has. ${wrongGuessCost()}</p>
          <button type="button" class="btn block" data-action="cancel-guess">Cancel</button>`;
      case 'waiting-answer':
        return html`
          <p class="bubble mine">${g.question.text}</p>
          <p class="state waiting-dots">Waiting for ${oppName()}'s answer<span>.</span><span>.</span><span>.</span></p>`;
      case 'must-answer': {
        const card = cards.get(g.secret);
        return html`
          <p class="state"><b>${oppName()} asks:</b></p>
          <p class="bubble">${g.question.text}</p>
          <p class="hint-line">Your card: <b>${card.name}</b> · ${cardMeta(card)}</p>
          <div class="answer-row">
            <button type="button" class="btn ok" data-action="answer" data-yes="true">Yes</button>
            <button type="button" class="btn bad" data-action="answer" data-yes="false">No</button>
          </div>`;
      }
      case 'opp-turn':
        return html`<p class="state waiting-dots">${oppName()} is thinking<span>.</span><span>.</span><span>.</span></p>
          <p class="hint-line">Tip: tap cards to rule them out, long-press to see details.</p>`;
      case 'choose':
        return html`
          <p class="state"><b>Pick your secret card.</b> Tap a card on the board: ${oppName()} will try to find it.</p>
          ${g.opponentReady ? html`<p class="hint-line">${oppName()} has already chosen.</p>` : ''}`;
      case 'wait-choice':
        return html`
          <p class="state waiting-dots">Waiting for ${oppName()} to choose a card<span>.</span><span>.</span><span>.</span></p>
          <p class="hint-line">Tap your card on the left to check it. You can already rule cards out.</p>`;
      case 'face':
        return html`
          <p class="state"><b>Face to face.</b> Ask your questions out loud and rule cards out here. No turns: guess whenever you are sure.</p>
          <button type="button" class="btn block guess-btn" data-action="guess-mode">Guess ${oppName()}'s card</button>`;
      case 'opp-left':
        return html`
          <p class="state"><b>${oppName()} left the room.</b></p>
          <button type="button" class="btn primary block" data-action="leave">Back to the menu</button>`;
      case 'over':
        return html`
          <p class="state"><b>${g.winner === 'you' ? 'You won! 🎉' : 'You lost.'}</b></p>
          <button type="button" class="btn primary block" data-action="result">See result</button>`;
      default:
        return '';
    }
  }

  function renderPanel() {
    const kind = actionKind();
    const g = game();
    const sig = [kind, g.log.length, ui.secretShown, oppName(), g.secret, g.question?.text, g.opponentReady, g.yourCardRuledOut].join('|');
    if (sig === ui.panelSig) return;
    // Keep what the player is typing across re-renders.
    const input = els.panel.querySelector('input[name="q"]');
    const draft = input?.value ?? '';
    const focused = input && document.activeElement === input;
    ui.panelSig = sig;
    els.panel.innerHTML = String(html`
      <div class="panel-top">
        ${secretButton()}
        <div class="panel-main">
          ${ruledOutWarning()}
          ${lastEvent()}
          ${actionArea(kind)}
        </div>
      </div>`);
    const next = els.panel.querySelector('input[name="q"]');
    if (next && draft) next.value = draft;
    if (next && focused) next.focus();
  }

  function renderSheet() {
    const g = game();
    let content = null;
    if (g.phase === 'over' && !ui.resultDismissed) content = resultSheet();
    else if (ui.sheet?.detail) content = detailSheet(ui.sheet.detail);
    else if (ui.sheet === 'log') content = logSheet();
    els.sheet.hidden = !content;
    els.backdrop.hidden = !content;
    if (content) els.sheet.innerHTML = String(content);
    else els.sheet.replaceChildren();
  }

  function detailSheet(key) {
    const card = cards.get(key);
    const down = isFlipped(key);
    return html`
      <div class="detail">
        <img src="${card.image}" alt="${card.name}" width="150" height="180">
        <div>
          <h2>${card.name}</h2>
          <p class="meta"><span class="elixir">${card.elixir}</span> elixir</p>
          <p class="meta">${card.type} · ${card.rarity}</p>
        </div>
      </div>
      ${isCrossed(key) ? html`
        <p class="warn">You guessed <b>${card.name}</b>: it's not ${oppName()}'s card.</p>
        <div class="answer-row">
          <button type="button" class="btn primary" data-action="close-sheet">Close</button>
        </div>` : actionKind() === 'choose' ? html`
        <p class="hint-line">Make <b>${card.name}</b> your secret card? ${oppName()} will try to guess it.</p>
        <div class="answer-row">
          <button type="button" class="btn primary" data-action="choose-card" data-key="${key}">Choose it</button>
          <button type="button" class="btn" data-action="close-sheet">Cancel</button>
        </div>` : ui.guessMode ? html`
        <p class="warn">Is <b>${card.name}</b> ${oppName()}'s card? ${wrongGuessCost()}</p>
        <div class="answer-row">
          <button type="button" class="btn bad" data-action="confirm-guess" data-key="${key}">Guess it</button>
          <button type="button" class="btn" data-action="close-sheet">Cancel</button>
        </div>` : html`
        <div class="answer-row">
          <button type="button" class="btn" data-action="toggle" data-key="${key}">${down ? 'Bring it back' : 'Rule it out'}</button>
          <button type="button" class="btn primary" data-action="close-sheet">Close</button>
        </div>`}`;
  }

  function logEntry(entry) {
    const who = entry.by === 'you' ? 'You' : oppName();
    if (entry.kind === 'question') return html`<li class="q ${entry.by}"><b>${who}:</b> ${entry.text}</li>`;
    if (entry.kind === 'answer') return html`<li class="a ${entry.by}"><b>${who}:</b> <span class="${entry.yes ? 'yes' : 'no'}">${entry.yes ? 'Yes' : 'No'}</span></li>`;
    const card = cards.get(entry.key);
    return html`<li class="g ${entry.by}"><b>${who}</b> guessed <b>${card?.name ?? entry.key}</b> — ${entry.correct ? 'right!' : 'wrong!'}</li>`;
  }

  function logSheet() {
    const log = game().log;
    return html`
      <h2>Game log</h2>
      ${log.length ? html`<ol class="log">${log.map(logEntry)}</ol>` : html`<p class="hint">No questions yet.</p>`}
      <div class="prefs">${effectsPicker(hype.level)}${hype.enabled ? soundSwitch(hype.soundEnabled) : ''}</div>
      <div class="answer-row">
        <button type="button" class="btn ghost" data-action="leave">Leave room</button>
        <button type="button" class="btn primary" data-action="close-sheet">Close</button>
      </div>`;
  }

  function resultSheet() {
    const g = game();
    const mine = cards.get(g.secret);
    const theirs = cards.get(g.opponentSecret);
    const last = g.log.at(-1);
    const how = last?.by === 'you' ? `You found ${theirs.name}!` : `${oppName()} found your ${mine.name}.`;
    let rematch;
    if (room.opponent?.left) rematch = html`<p>${oppName()} left the room.</p>`;
    else if (g.rematch.you) rematch = html`<button type="button" class="btn primary block" disabled>Waiting for ${oppName()}…</button>`;
    else rematch = html`<button type="button" class="btn primary block" data-action="rematch">${g.rematch.opponent ? `${oppName()} wants a rematch! Play again` : 'Play again'}</button>`;
    return html`
      <div class="result ${g.winner === 'you' ? 'win' : 'lose'}">
        <h2>${g.winner === 'you' ? 'Victory!' : 'Defeat'}</h2>
        <p>${how}</p>
        <div class="reveal">
          <figure><img src="${mine.image}" alt="" width="150" height="180"><figcaption>Your card<br><b>${mine.name}</b></figcaption></figure>
          <figure><img src="${theirs.image}" alt="" width="150" height="180"><figcaption>${oppName()}'s card<br><b>${theirs.name}</b></figcaption></figure>
        </div>
        ${rematch}
        <div class="answer-row">
          <button type="button" class="btn" data-action="dismiss-result">See board</button>
          <button type="button" class="btn ghost" data-action="leave">Leave</button>
        </div>
      </div>`;
  }

  function notify(prevRoom) {
    const warned = game().yourCardRuledOut === true && game().phase !== 'over';
    if (warned && !ui.warned && prevRoom) {
      vibrate([60, 40, 60, 40, 60]);
      toast(`${oppName()} ruled out your card!`);
    }
    ui.warned = warned;
    // A player can't guess the same card twice, so who + card names one wrong guess.
    const last = game().log.at(-1);
    const wrongGuess = last?.kind === 'guess' && !last.correct ? `${last.by}:${last.key}` : '';
    if (wrongGuess && wrongGuess !== ui.lastWrongGuess && prevRoom) {
      const name = cards.get(last.key)?.name ?? last.key;
      if (last.by === 'you') toast(`Wrong — it's not ${name}`);
      else {
        vibrate([60, 40, 60]);
        toast(`${oppName()} guessed ${name} — wrong!`);
      }
      hype.play({ kind: 'wrong-guess', by: last.by, card: name }, oppName());
    }
    ui.lastWrongGuess = wrongGuess;
    notifyHype(prevRoom);
    if (prevRoom) reactHype(prevRoom);
    const prompt = (() => {
      const kind = actionKind();
      return ['ask', 'must-answer', 'guess', 'choose'].includes(kind) ? `${kind}:${game().log.length}` : '';
    })();
    if (prompt && prompt !== ui.lastPrompt && prevRoom) vibrate([25, 40, 25]);
    ui.lastPrompt = prompt;
    document.title = prompt ? '● Your move · Card Sleuth' : 'Card Sleuth';
  }

  /** Hype milestones and the end of the game. Each milestone counts once per game. */
  function notifyHype(prevRoom) {
    const g = game();
    if (g.phase === 'over') {
      if (prevRoom && prevRoom.game.phase !== 'over') hype.play({ kind: g.winner === 'you' ? 'win' : 'loss' }, oppName());
      return;
    }
    if (g.phase === 'choose') return;
    const { reached, events } = reachMilestones(ui.milestones, {
      opponentRemaining: g.opponentRemaining,
      ownRemaining: room.board.length - g.flipped.length,
    });
    ui.milestones = reached;
    // The first state after a (re)load only records what was already reached.
    if (prevRoom) events.forEach((event) => hype.play(event, oppName()));
  }

  /** Small hype reactions: the opponent ruling cards out, questions and answers, your turn. */
  function reactHype(prevRoom) {
    const g = game();
    const prev = prevRoom.game;
    if (prevRoom.board.map((c) => c.key).join() !== ui.boardSig) return; // a new game: nothing to compare
    const delta = g.opponentRemaining - prev.opponentRemaining;
    if (delta && g.phase !== 'over') hype.react('opp-flip', { el: els.opp, delta });
    for (const entry of g.log.slice(prev.log.length)) {
      if (entry.kind === 'question') hype.react(entry.by === 'you' ? 'asked' : 'question');
      if (entry.kind === 'answer') hype.react('answer', { yes: entry.yes });
    }
    const yourTurn = g.phase === 'ask' && g.turn === 'you';
    if (yourTurn && !(prev.phase === 'ask' && prev.turn === 'you')) setTimeout(() => hype.react('your-turn'), 700);
    if (prev.phase === 'choose' && !prev.secret && g.secret) {
      hype.react('chosen', { el: els.panel.querySelector('.secret') });
    }
  }

  function render() {
    renderTopbar();
    renderBoard();
    renderPanel();
    renderSheet();
  }

  // ---- Interaction ----
  function flip(key, down) {
    const entry = pendingFlips.get(key) ?? { down, count: 0 };
    entry.down = down;
    entry.count += 1;
    pendingFlips.set(key, entry);
    vibrate(8);
    render();
    hype.react('flip', { el: els.board.querySelector(`[data-key="${CSS.escape(key)}"]`), down });
    if (down) reactLines(key);
    send('game:flip', { key, down }).then(() => {
      const current = pendingFlips.get(key);
      if (current && (current.count -= 1) <= 0) pendingFlips.delete(key);
      render();
    });
  }

  /** A ray for each row or column of your board that this card completes. */
  function reactLines(key) {
    if (!hype.enabled || !ui.cols) return;
    const keys = room.board.map((c) => c.key);
    const index = keys.indexOf(key);
    const lines = completedLines(keys.length, ui.cols, index, (i) => isFlipped(keys[i]));
    lines.forEach((line, n) => {
      setTimeout(() => hype.react('line', { els: line.cards.map((i) => els.board.children[i]) }), n * 250);
    });
  }

  function openDetail(key) {
    ui.sheet = { detail: key };
    vibrate(15);
    renderSheet();
  }

  function onCardTap(key) {
    if (game().phase === 'over') return openDetail(key);
    if (actionKind() === 'choose') return openDetail(key);
    if (ui.guessMode || isCrossed(key)) return openDetail(key);
    return flip(key, !isFlipped(key));
  }

  // Tap flips; long-press opens the card details.
  let press = null;
  els.board.addEventListener('pointerdown', (event) => {
    const el = event.target.closest('.card');
    if (!el) return;
    press = {
      key: el.dataset.key, x: event.clientX, y: event.clientY, long: false,
      timer: setTimeout(() => { press.long = true; openDetail(press.key); }, LONG_PRESS_MS),
    };
  });
  const cancelPress = () => { if (press) clearTimeout(press.timer); };
  els.board.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE) {
      cancelPress();
      press = null;
    }
  });
  els.board.addEventListener('pointercancel', () => { cancelPress(); press = null; });
  els.board.addEventListener('contextmenu', (event) => event.preventDefault());
  els.board.addEventListener('click', (event) => {
    const el = event.target.closest('.card');
    cancelPress();
    const wasLong = press?.long;
    press = null;
    if (!el || wasLong) return;
    onCardTap(el.dataset.key);
  });

  async function act(event, payload) {
    const res = await send(event, payload);
    if (!res.ok) toast(res.message);
    return res;
  }

  root.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-action]');
    if (!target || !room) return;
    const { action } = target.dataset;
    switch (action) {
      case 'secret':
        ui.secretShown = !ui.secretShown;
        renderPanel();
        break;
      case 'chip': {
        const input = els.panel.querySelector('input[name="q"]');
        if (input) { input.value = target.dataset.text; input.focus({ preventScroll: true }); }
        break;
      }
      case 'guess-mode':
        ui.guessMode = true;
        render();
        hype.react('guess-mode');
        break;
      case 'cancel-guess':
        ui.guessMode = false;
        ui.sheet = null;
        render();
        break;
      case 'confirm-guess':
        ui.sheet = null;
        ui.guessMode = false;
        await act('game:guess', { key: target.dataset.key });
        render();
        break;
      case 'choose-card':
        ui.sheet = null;
        ui.secretShown = true;
        await act('game:choose', { key: target.dataset.key });
        render();
        break;
      case 'answer':
        target.disabled = true;
        vibrate(10);
        await act('game:answer', { yes: target.dataset.yes === 'true' });
        break;
      case 'toggle':
        flip(target.dataset.key, !isFlipped(target.dataset.key));
        ui.sheet = null;
        renderSheet();
        break;
      case 'log':
        ui.sheet = 'log';
        renderSheet();
        break;
      case 'close-sheet':
        if (game().phase === 'over' && !ui.resultDismissed) ui.resultDismissed = true;
        ui.sheet = null;
        renderSheet();
        break;
      case 'dismiss-result':
        ui.resultDismissed = true;
        renderSheet();
        break;
      case 'result':
        ui.resultDismissed = false;
        renderSheet();
        break;
      case 'rematch':
        target.disabled = true;
        await act('game:rematch');
        break;
      case 'sound':
        hype.setSoundEnabled(!hype.soundEnabled);
        break;
      case 'leave':
        leave();
        break;
      default:
        break;
    }
  });

  root.addEventListener('submit', async (event) => {
    if (event.target.dataset.form !== 'ask') return;
    event.preventDefault();
    const input = event.target.q;
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    const res = await act('game:ask', { text });
    if (res.ok) input.blur();
  });

  return {
    update(next) {
      const prev = room;
      room = next;
      cards = new Map(room.board.map((card) => [card.key, card]));
      if (room.board.map((c) => c.key).join() !== ui.boardSig) {
        // New game (first deal or rematch): reset local state.
        Object.assign(ui, {
          guessMode: false, secretShown: false, sheet: null, resultDismissed: false, panelSig: '', warned: false, lastWrongGuess: '',
          milestones: newMilestones(),
        });
        hype.stop();
        hype.startGame(() => room && {
          opponentRemaining: game().opponentRemaining,
          ownRemaining: room.board.length - game().flipped.length,
          boardSize: room.board.length,
          over: game().phase === 'over',
        });
        pendingFlips.clear();
      }
      const canGuess = game().phase === 'play' || (game().phase === 'ask' && game().turn === 'you');
      if (!canGuess) ui.guessMode = false;
      render();
      notify(prev);
    },
    destroy() {
      resizeObserver.disconnect();
      unsubscribe();
      hype.stop();
      document.title = 'Card Sleuth';
    },
  };
}
