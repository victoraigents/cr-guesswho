import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoomManager, MAX_PUBLIC_ROOMS } from '../src/rooms.js';
import { startServer, emit, next } from './helpers.js';
import { publicRoomsList, ROOM_OPTIONS } from '../public/js/lobby.js';

function clock(start = 1_000_000) {
  const c = { t: start, now: () => c.t };
  return c;
}

test('only public rooms waiting for a player, with their host connected, are listed, newest first', () => {
  const c = clock();
  const rooms = new RoomManager({ now: c.now });
  const seat = ({ room, player }) => { rooms.connect(room, player, `s-${room.code}`); return { room, player }; };
  const older = seat(rooms.create({ name: 'Ana', boardSize: 16, options: { public: true, troopsOnly: true } }));
  c.t += 1000;
  const newer = seat(rooms.create({ name: 'Bob', options: { public: true } }));
  seat(rooms.create({ name: 'Private', options: {} }));
  const offline = rooms.create({ name: 'Away', options: { public: true } }); // never connected
  const full = seat(rooms.create({ name: 'Full', options: { public: true } }));
  rooms.join({ code: full.room.code, name: 'Guest' });

  const list = rooms.publicRooms();
  assert.deepEqual(list.map((r) => r.host), ['Bob', 'Ana']);
  assert.deepEqual(list[1], {
    code: older.room.code, host: 'Ana', boardSize: 16,
    options: { chooseSecret: false, faceToFace: false, warnRuledOut: false, troopsOnly: true },
  });
  assert.ok(!list.some((r) => r.code === offline.room.code));

  // The host disconnects: the room leaves the list; it comes back when they reconnect.
  rooms.disconnect(newer.room, newer.player, `s-${newer.room.code}`);
  assert.deepEqual(rooms.publicRooms().map((r) => r.host), ['Ana']);
  rooms.connect(newer.room, newer.player, 'again');
  assert.equal(rooms.publicRooms().length, 2);
});

test('the list shares no ids or tokens, and is capped', () => {
  const rooms = new RoomManager();
  for (let i = 0; i < MAX_PUBLIC_ROOMS + 5; i += 1) {
    const { room, player } = rooms.create({ name: `P${i}`, options: { public: true } });
    rooms.connect(room, player, `s${i}`);
  }
  const list = rooms.publicRooms();
  assert.equal(list.length, MAX_PUBLIC_ROOMS);
  const text = JSON.stringify(list);
  for (const room of rooms.rooms.values()) {
    assert.ok(!text.includes(room.players[0].token));
    assert.ok(!text.includes(room.players[0].id));
  }
  assert.deepEqual(Object.keys(list[0]).sort(), ['boardSize', 'code', 'host', 'options']);
});

test('the room view says whether the room is public; the game rules ignore it', () => {
  const rooms = new RoomManager();
  const { room, player } = rooms.create({ name: 'Ana', options: { public: true } });
  assert.equal(rooms.viewFor(room, player.id).options.public, true);
  assert.equal('public' in room.options, false);
  const priv = rooms.create({ name: 'Bob' });
  assert.equal(rooms.viewFor(priv.room, priv.player.id).options.public, false);
});

test('home screens get the public room list live: created, then gone when it fills', async () => {
  const ctx = await startServer();
  try {
    const [watcher, host, guest, other] = [ctx.client(), ctx.client(), ctx.client(), ctx.client()];
    const first = await emit(watcher, 'lobby:watch');
    assert.deepEqual([first.ok, first.rooms], [true, []]);

    const listed = next(watcher, 'lobby:rooms', (list) => list.length === 1);
    const { code } = await emit(host, 'room:create', { name: 'Ana', boardSize: 12, options: { public: true } });
    assert.deepEqual((await listed).map((r) => [r.code, r.host, r.boardSize]), [[code, 'Ana', 12]]);

    // A private room is never sent.
    await emit(other, 'room:create', { name: 'Hidden' });
    assert.deepEqual((await emit(watcher, 'lobby:watch')).rooms.map((r) => r.host), ['Ana']);

    const emptied = next(watcher, 'lobby:rooms', (list) => list.length === 0);
    assert.equal((await emit(guest, 'room:join', { code, name: 'Bob' })).ok, true);
    assert.deepEqual(await emptied, []);
  } finally {
    await ctx.stop();
  }
});

test('a public room leaves the list when its host leaves, and unwatching stops the updates', async () => {
  const ctx = await startServer();
  try {
    const [watcher, host] = [ctx.client(), ctx.client()];
    await emit(watcher, 'lobby:watch');
    const listed = next(watcher, 'lobby:rooms', (list) => list.length === 1);
    await emit(host, 'room:create', { name: 'Ana', options: { public: true } });
    await listed;
    const gone = next(watcher, 'lobby:rooms', (list) => list.length === 0);
    await emit(host, 'room:leave');
    await gone;

    await emit(watcher, 'lobby:unwatch');
    let updates = 0;
    watcher.on('lobby:rooms', () => { updates += 1; });
    await emit(host, 'room:create', { name: 'Ana', options: { public: true } });
    await emit(host, 'room:leave');
    assert.equal(updates, 0);
  } finally {
    await ctx.stop();
  }
});

test('the home screen lists public rooms with a Join button, or says there are none', () => {
  assert.ok(ROOM_OPTIONS.some((o) => o.key === 'public'));
  const empty = String(publicRoomsList([]));
  assert.match(empty, /No public room right now/);
  const html = String(publicRoomsList([{ code: 'ABCD', host: '<Ana>', boardSize: 16, options: { troopsOnly: true } }]));
  assert.match(html, /data-action="join-public" data-code="ABCD"/);
  assert.match(html, /&lt;Ana&gt;/); // names are escaped
  assert.match(html, /16 cards/);
  assert.match(html, /Troops only/);
  assert.doesNotMatch(html, /Public room/);
});
