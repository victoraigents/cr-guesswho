// Pure game rules. A game is a plain object changed by the functions below.
// The room layer owns players, sockets and boards; this module only knows ids.

export const MAX_QUESTION_LENGTH = 140;
export const MAX_LOG_ENTRIES = 300;

export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Room options that change the rules or the board. Anything not a boolean true is off. */
export function cleanOptions(options) {
  const o = options && typeof options === 'object' ? options : {};
  return {
    chooseSecret: o.chooseSecret === true,
    faceToFace: o.faceToFace === true,
    warnRuledOut: o.warnRuledOut === true,
    troopsOnly: o.troopsOnly === true,
  };
}

export function createGame({ board, playerIds, rng = Math.random, options = {} }) {
  const rules = cleanOptions(options);
  if (!Array.isArray(board) || board.length < 2) throw new GameError('invalid_board', 'Board too small.');
  if (!Array.isArray(playerIds) || playerIds.length !== 2 || playerIds[0] === playerIds[1]) {
    throw new GameError('invalid_players', 'A game needs two players.');
  }
  const keys = board.map((card) => card.key);
  // Two different secret cards, both from the shared board.
  const first = Math.floor(rng() * keys.length);
  let second = Math.floor(rng() * (keys.length - 1));
  if (second >= first) second += 1;
  const [a, b] = playerIds;
  return {
    keys,
    players: [a, b],
    options: rules,
    // With chooseSecret, each player picks their own card during the 'choose' phase.
    secrets: rules.chooseSecret ? { [a]: null, [b]: null } : { [a]: keys[first], [b]: keys[second] },
    turn: playerIds[Math.floor(rng() * 2)],
    // Normal:       ['choose' ->] 'ask' -> 'answer' -> 'ask' ... -> 'over'
    // Face to face: ['choose' ->] 'play' -> 'over' (questions are spoken, no turns)
    phase: rules.chooseSecret ? 'choose' : playPhase(rules),
    question: null,
    // Cards a player ruled out on their own board. Wrong guesses stay in it for good.
    flipped: { [a]: new Set(), [b]: new Set() },
    wrongGuesses: { [a]: new Set(), [b]: new Set() },
    log: [],
    winner: null,
    rematch: new Set(),
  };
}

export function opponentOf(game, playerId) {
  return game.players.find((id) => id !== playerId);
}

function assertPlayer(game, playerId) {
  if (!game.players.includes(playerId)) throw new GameError('not_a_player', 'You are not in this game.');
}

function assertKey(game, key) {
  if (typeof key !== 'string' || !game.keys.includes(key)) {
    throw new GameError('invalid_card', 'This card is not on the board.');
  }
}

function addLog(game, entry) {
  game.log.push(entry);
  if (game.log.length > MAX_LOG_ENTRIES) game.log.shift();
}

export function cleanQuestion(text) {
  const cleaned = typeof text === 'string'
    ? text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
    : '';
  if (!cleaned) throw new GameError('invalid_question', 'Type a question first.');
  if (cleaned.length > MAX_QUESTION_LENGTH) {
    throw new GameError('invalid_question', `Questions are limited to ${MAX_QUESTION_LENGTH} characters.`);
  }
  return cleaned;
}

function playPhase(rules) {
  return rules.faceToFace ? 'play' : 'ask';
}

function assertNotFaceToFace(game) {
  if (game.options.faceToFace) {
    throw new GameError('face_to_face', 'In face-to-face mode, ask your questions out loud.');
  }
}

function assertNotChoosing(game) {
  if (game.phase === 'choose') throw new GameError('choosing', 'Wait until both players have chosen their card.');
}

/** With the chooseSecret option: a player picks their secret card from the board. */
export function choose(game, playerId, key) {
  assertPlayer(game, playerId);
  if (game.phase !== 'choose') throw new GameError('not_choosing', 'Secret cards are already set.');
  if (game.secrets[playerId] !== null) throw new GameError('already_chosen', 'You already chose your card.');
  assertKey(game, key);
  game.secrets[playerId] = key;
  if (game.players.every((id) => game.secrets[id] !== null)) game.phase = playPhase(game.options);
}

/** The player whose turn it is asks a yes/no question. */
export function ask(game, playerId, text) {
  assertPlayer(game, playerId);
  assertNotChoosing(game);
  assertNotFaceToFace(game);
  if (game.phase === 'over') throw new GameError('game_over', 'The game is over.');
  if (game.turn !== playerId) throw new GameError('not_your_turn', 'Wait for your turn.');
  if (game.phase !== 'ask') throw new GameError('waiting_answer', 'Wait for the answer to your question.');
  const question = cleanQuestion(text);
  game.question = { by: playerId, text: question };
  game.phase = 'answer';
  addLog(game, { kind: 'question', by: playerId, text: question });
}

/** The other player answers the pending question; then it is their turn. */
export function answer(game, playerId, yes) {
  assertPlayer(game, playerId);
  assertNotChoosing(game);
  assertNotFaceToFace(game);
  if (game.phase !== 'answer') throw new GameError('no_question', 'There is no question to answer.');
  if (game.question.by === playerId) throw new GameError('not_your_turn', 'Your opponent must answer.');
  if (typeof yes !== 'boolean') throw new GameError('invalid_answer', 'Answer yes or no.');
  addLog(game, { kind: 'answer', by: playerId, yes });
  game.question = null;
  game.turn = playerId;
  game.phase = 'ask';
}

/**
 * The player names the opponent's card. Right wins. Wrong crosses the card out
 * on the guesser's board for good and, in turn mode, ends their turn.
 */
export function guess(game, playerId, key) {
  assertPlayer(game, playerId);
  assertNotChoosing(game);
  if (game.phase === 'over') throw new GameError('game_over', 'The game is over.');
  // Face to face there are no turns: either player may guess at any time.
  const canGuess = game.phase === 'play' || (game.phase === 'ask' && game.turn === playerId);
  if (!canGuess) throw new GameError('not_your_turn', 'You can only guess on your turn.');
  assertKey(game, key);
  if (game.wrongGuesses[playerId].has(key)) throw new GameError('already_guessed', 'You already guessed this card.');
  const opponent = opponentOf(game, playerId);
  const correct = game.secrets[opponent] === key;
  addLog(game, { kind: 'guess', by: playerId, key, correct });
  if (correct) {
    game.winner = playerId;
    game.phase = 'over';
    return;
  }
  game.wrongGuesses[playerId].add(key);
  game.flipped[playerId].add(key);
  if (game.phase === 'ask') game.turn = opponent;
}

/** Rules a card out (down = true) or back in on the player's own board. */
export function flip(game, playerId, key, down) {
  assertPlayer(game, playerId);
  assertKey(game, key);
  if (!down && game.wrongGuesses[playerId].has(key)) {
    throw new GameError('already_guessed', 'You guessed this card wrong: it stays ruled out.');
  }
  if (down) game.flipped[playerId].add(key);
  else game.flipped[playerId].delete(key);
}

/** Returns true once both players asked for a rematch. */
export function requestRematch(game, playerId) {
  assertPlayer(game, playerId);
  if (game.phase !== 'over') throw new GameError('game_not_over', 'Finish this game first.');
  game.rematch.add(playerId);
  return game.rematch.size === game.players.length;
}

/** What one player may see. The opponent's secret stays hidden until the end. */
export function gameViewFor(game, playerId) {
  const opponent = opponentOf(game, playerId);
  const who = (id) => (id === playerId ? 'you' : 'opponent');
  const mySecret = game.secrets[playerId];
  return {
    // With warnRuledOut: true when the opponent has flipped down your secret card.
    // Only the card's owner learns it; without the option it is always null.
    yourCardRuledOut: game.options.warnRuledOut && mySecret !== null
      ? game.flipped[opponent].has(mySecret)
      : null,
    phase: game.phase,
    turn: who(game.turn),
    question: game.question && { text: game.question.text, by: who(game.question.by) },
    secret: game.secrets[playerId],
    opponentReady: game.secrets[opponent] !== null,
    opponentSecret: game.phase === 'over' ? game.secrets[opponent] : null,
    flipped: [...game.flipped[playerId]],
    wrongGuesses: [...game.wrongGuesses[playerId]],
    opponentRemaining: game.keys.length - game.flipped[opponent].size,
    log: game.log.map((entry) => ({ ...entry, by: who(entry.by) })),
    winner: game.winner && who(game.winner),
    rematch: { you: game.rematch.has(playerId), opponent: game.rematch.has(opponent) },
  };
}
