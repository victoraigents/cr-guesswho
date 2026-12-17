import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager, isValidCode, cleanName } from '../src/rooms.js';
import { seededRng } from './helpers.js';

test('room codes are 4 letters without I or O, and unique', () => {
  const rooms = new RoomManager({ rng: seededRng(7) });
  const codes = new Set();
  for (let i = 0; i < 500; i += 1) {
    const { room } = rooms.create({ name: 'Ana' });
    assert.ok(isValidCode(room.code), room.code);
    assert.doesNotMatch(room.code, /[IO]/);
    codes.add(room.code);
  }
  assert.equal(codes.size, 500);
});

test('the board is dealt when the second player joins', () => {
  const rooms = new RoomManager({ rng: seededRng(1) });
  const { room, player: host } = rooms.create({ name: 'Ana', boardSize: 16 });
  assert.equal(room.board, null);
  assert.equal(rooms.viewFor(room, host.id).status, 'waiting');
  const { player: guest } = rooms.join({ code: room.code.toLowerCase(), name: 'Bob' });
  assert.equal(room.board.length, 16);
  const a = rooms.viewFor(room, host.id);
  const b = rooms.viewFor(room, guest.id);
  assert.equal(a.status, 'playing');
  assert.deepEqual(a.board, b.board);
  assert.equal(a.opponent.name, 'Bob');
  assert.equal(b.opponent.name, 'Ana');
});

test('two rooms get different boards', () => {
  const rooms = new RoomManager();
  const board = () => {
    const { room } = rooms.create({ name: 'A' });
    rooms.join({ code: room.code, name: 'B' });
    return room.board.map((c) => c.key).join();
  };
  assert.notEqual(board(), board());
});

test('join errors: bad code, unknown room, full room', () => {
  const rooms = new RoomManager();
  assert.throws(() => rooms.join({ code: 'AB', name: 'X' }), { code: 'invalid_code' });
  assert.throws(() => rooms.join({ code: 'ZZZZ', name: 'X' }), { code: 'room_not_found' });
  const { room } = rooms.create({ name: 'A' });
  rooms.join({ code: room.code, name: 'B' });
  assert.throws(() => rooms.join({ code: room.code, name: 'C' }), { code: 'room_full' });
});

test('names are cleaned and required; board size is checked', () => {
  assert.equal(cleanName('  Ana \n  B  '), 'Ana B');
  assert.equal(cleanName('x'.repeat(50)).length, 20);
  assert.throws(() => cleanName('   '), { code: 'invalid_name' });
  assert.throws(() => cleanName(42), { code: 'invalid_name' });
  const rooms = new RoomManager();
  assert.throws(() => rooms.create({ name: 'A', boardSize: 99 }), { code: 'invalid_board_size' });
});

test('a troops-only room deals troops only, on the first deal and every rematch', () => {
  const rooms = new RoomManager({ rng: seededRng(3) });
  const { room } = rooms.create({ name: 'Ana', boardSize: 30, options: { troopsOnly: true } });
  rooms.join({ code: room.code, name: 'Bob' });
  const onlyTroops = () => room.board.every((card) => card.type === 'Troop');
  assert.ok(onlyTroops());
  for (let i = 0; i < 5; i += 1) {
    rooms.deal(room);
    assert.ok(onlyTroops());
  }
  assert.equal(rooms.viewFor(room, room.players[0].id).options.troopsOnly, true);
});

test('troopsOnly is off unless it is a real true', () => {
  const rooms = new RoomManager({ rng: seededRng(4) });
  for (const value of [undefined, 'yes', 1, 'true']) {
    const { room } = rooms.create({ name: 'Ana', options: { troopsOnly: value } });
    assert.equal(room.options.troopsOnly, false);
  }
});
