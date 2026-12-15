import { randomUUID } from 'node:crypto';
import { pickBoard, isValidBoardSize, DEFAULT_BOARD_SIZE } from './cards.js';
import { createGame, gameViewFor } from './game.js';

// No I or O, to avoid confusion with 1 and 0.
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;
export const MAX_PLAYERS = 2;
export const MAX_NAME_LENGTH = 20;

export class RoomError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function normalizeCode(code) {
  return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

export function isValidCode(code) {
  return new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`).test(code);
}

export function cleanName(name) {
  const cleaned = typeof name === 'string'
    ? name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH)
    : '';
  if (!cleaned) throw new RoomError('invalid_name', 'Please enter a nickname.');
  return cleaned;
}

export class RoomManager {
  constructor({ rng = Math.random, now = Date.now } = {}) {
    this.rng = rng;
    this.now = now;
    this.rooms = new Map();
  }

  newCode() {
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i += 1) {
        code += CODE_ALPHABET[Math.floor(this.rng() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new RoomError('server_busy', 'No room code available, try again later.');
  }

  create({ name, boardSize = DEFAULT_BOARD_SIZE }) {
    const playerName = cleanName(name);
    if (!isValidBoardSize(boardSize)) {
      throw new RoomError('invalid_board_size', 'Unsupported board size.');
    }
    const room = {
      code: this.newCode(),
      boardSize,
      players: [],
      board: null,
      game: null,
      createdAt: this.now(),
      lastActivity: this.now(),
    };
    this.rooms.set(room.code, room);
    const player = this.addPlayer(room, playerName);
    return { room, player };
  }

  get(code) {
    const room = this.rooms.get(normalizeCode(code));
    if (!room) throw new RoomError('room_not_found', 'This room does not exist or has expired.');
    return room;
  }

  join({ code, name }) {
    const playerName = cleanName(name);
    const normalized = normalizeCode(code);
    if (!isValidCode(normalized)) throw new RoomError('invalid_code', 'Room codes have 4 letters.');
    const room = this.get(normalized);
    if (room.players.length >= MAX_PLAYERS) throw new RoomError('room_full', 'This room already has 2 players.');
    const player = this.addPlayer(room, playerName);
    if (room.players.length === MAX_PLAYERS) this.deal(room);
    return { room, player };
  }

  addPlayer(room, name) {
    const player = { id: randomUUID(), name, socketId: null, connected: false };
    room.players.push(player);
    this.touch(room);
    return player;
  }

  /** Deals a new random board, the same for both players, and starts a game on it. */
  deal(room) {
    room.board = pickBoard(room.boardSize, this.rng);
    room.game = createGame({ board: room.board, playerIds: room.players.map((p) => p.id), rng: this.rng });
    this.touch(room);
  }

  touch(room) {
    room.lastActivity = this.now();
  }

  remove(code) {
    this.rooms.delete(code);
  }

  /** The room as one player sees it. */
  viewFor(room, playerId) {
    const you = room.players.find((p) => p.id === playerId);
    const opponent = room.players.find((p) => p.id !== playerId);
    return {
      code: room.code,
      boardSize: room.boardSize,
      status: room.board ? 'playing' : 'waiting',
      you: you && { id: you.id, name: you.name },
      opponent: opponent ? { name: opponent.name, connected: opponent.connected } : null,
      board: room.board,
      game: room.game && you ? gameViewFor(room.game, you.id) : null,
    };
  }
}
