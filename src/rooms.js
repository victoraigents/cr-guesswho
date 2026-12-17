import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { pickBoard, isValidBoardSize, DEFAULT_BOARD_SIZE } from './cards.js';
import { createGame, gameViewFor, cleanOptions } from './game.js';

// No I or O, to avoid confusion with 1 and 0.
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;
export const MAX_PLAYERS = 2;
export const MAX_NAME_LENGTH = 20;
/** Rooms with no activity for this long are removed. */
export const ROOM_TTL_MS = 30 * 60 * 1000;
/** Rooms where nobody has been connected for this long are removed sooner. */
export const EMPTY_ROOM_TTL_MS = 5 * 60 * 1000;
/** At most this many public rooms are listed on the home screen. */
export const MAX_PUBLIC_ROOMS = 20;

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

  create({ name, boardSize = DEFAULT_BOARD_SIZE, options }) {
    const playerName = cleanName(name);
    if (!isValidBoardSize(boardSize)) {
      throw new RoomError('invalid_board_size', 'Unsupported board size.');
    }
    const room = {
      code: this.newCode(),
      boardSize,
      options: cleanOptions(options),
      // Listed on the home screen while it waits for a second player.
      public: options?.public === true,
      players: [],
      board: null,
      game: null,
      createdAt: this.now(),
      lastActivity: this.now(),
      emptySince: this.now(),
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
    const player = {
      id: randomUUID(),
      // Private: proves the seat is yours when you reconnect.
      token: randomBytes(24).toString('base64url'),
      name,
      socketId: null,
      connected: false,
      left: false,
    };
    room.players.push(player);
    this.touch(room);
    return player;
  }

  /** Deals a new random board, the same for both players, and starts a game on it. */
  deal(room) {
    room.board = pickBoard(room.boardSize, this.rng, { troopsOnly: room.options.troopsOnly });
    room.game = createGame({
      board: room.board, playerIds: room.players.map((p) => p.id), rng: this.rng, options: room.options,
    });
    this.touch(room);
  }

  touch(room) {
    room.lastActivity = this.now();
  }

  remove(code) {
    this.rooms.delete(code);
  }

  /** Finds the seat for a reconnecting player, checking their private token. */
  authenticate({ code, playerId, token }) {
    const invalid = () => new RoomError('invalid_session', 'This game is no longer available.');
    const normalized = normalizeCode(code);
    if (!isValidCode(normalized) || typeof playerId !== 'string' || typeof token !== 'string') throw invalid();
    const room = this.rooms.get(normalized);
    const player = room?.players.find((p) => p.id === playerId);
    if (!player || !player.token) throw invalid();
    const expected = Buffer.from(player.token);
    const given = Buffer.from(token);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw invalid();
    return { room, player };
  }

  connect(room, player, socketId) {
    player.socketId = socketId;
    player.connected = true;
    room.emptySince = null;
    this.touch(room);
  }

  /** A socket went away. The seat is kept so the player can come back. */
  disconnect(room, player, socketId) {
    if (player.socketId !== socketId) return;
    player.socketId = null;
    player.connected = false;
    if (room.players.every((p) => !p.connected)) room.emptySince = this.now();
  }

  /** The player leaves for good. Returns true if the room was removed. */
  leave(room, player) {
    if (!room.board) {
      room.players = room.players.filter((p) => p !== player);
    } else {
      Object.assign(player, { left: true, token: null, socketId: null, connected: false });
    }
    if (room.players.every((p) => p.left)) {
      this.remove(room.code);
      return true;
    }
    if (room.players.every((p) => !p.connected)) room.emptySince = this.now();
    this.touch(room);
    return false;
  }

  /**
   * The public rooms anyone can join: waiting for a second player, with
   * their host connected. Newest first. Only what the list shows: no ids or
   * tokens.
   */
  publicRooms() {
    return [...this.rooms.values()]
      .filter((room) => room.public && !room.board && room.players.length === 1
        && room.players[0].connected && !room.players[0].left)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_PUBLIC_ROOMS)
      .map((room) => ({ code: room.code, host: room.players[0].name, boardSize: room.boardSize, options: { ...room.options } }));
  }

  /** Removes expired rooms and returns their codes. */
  sweep() {
    const now = this.now();
    const removed = [];
    for (const room of this.rooms.values()) {
      const idle = now - room.lastActivity > ROOM_TTL_MS;
      const empty = room.emptySince !== null && now - room.emptySince > EMPTY_ROOM_TTL_MS;
      if (idle || empty) {
        this.remove(room.code);
        removed.push(room.code);
      }
    }
    return removed;
  }

  /** The room as one player sees it. */
  viewFor(room, playerId) {
    const you = room.players.find((p) => p.id === playerId);
    const opponent = room.players.find((p) => p.id !== playerId);
    return {
      code: room.code,
      boardSize: room.boardSize,
      options: { ...room.options, public: room.public },
      status: room.board ? 'playing' : 'waiting',
      you: you && { id: you.id, name: you.name },
      opponent: opponent ? { name: opponent.name, connected: opponent.connected, left: opponent.left } : null,
      board: room.board,
      game: room.game && you ? gameViewFor(room.game, you.id) : null,
    };
  }
}
