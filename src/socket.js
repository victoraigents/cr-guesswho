import { RoomError } from './rooms.js';
import { GameError, ask, answer, choose, guess, flip, requestRematch } from './game.js';

/** Each socket may send RATE_BURST events at once, refilled at RATE_PER_SECOND. */
export const RATE_BURST = 30;
export const RATE_PER_SECOND = 8;

function errorPayload(err) {
  if (err instanceof RoomError || err instanceof GameError) return { ok: false, error: err.code, message: err.message };
  console.error(err);
  return { ok: false, error: 'server_error', message: 'Something went wrong.' };
}

function tokenBucket(now) {
  let tokens = RATE_BURST;
  let last = now();
  return () => {
    const t = now();
    tokens = Math.min(RATE_BURST, tokens + ((t - last) / 1000) * RATE_PER_SECOND);
    last = t;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

/** Sockets in this Socket.IO room get the public room list when it changes. */
export const LOBBY = 'lobby';

export function attachSocketHandlers(io, rooms, { now = Date.now } = {}) {
  let lastLobby = '[]';
  /** Sends the public room list to the home screens, if it changed. */
  function publishLobby() {
    const list = rooms.publicRooms();
    const sig = JSON.stringify(list);
    if (sig === lastLobby) return;
    lastLobby = sig;
    io.to(LOBBY).emit('lobby:rooms', list);
  }

  function broadcast(room) {
    for (const player of room.players) {
      if (player.socketId) io.to(player.socketId).emit('room:state', rooms.viewFor(room, player.id));
    }
    if (room.public) publishLobby();
  }

  function currentSeat(socket) {
    const room = socket.data.code && rooms.rooms.get(socket.data.code);
    const player = room?.players.find((p) => p.id === socket.data.playerId);
    if (!room || !player || player.socketId !== socket.id) return null;
    return { room, player };
  }

  function seat(socket, room, player) {
    // Another tab or an old connection holds this seat: it loses it.
    if (player.socketId && player.socketId !== socket.id) {
      const previous = io.sockets.sockets.get(player.socketId);
      if (previous) {
        previous.data.code = undefined;
        previous.data.playerId = undefined;
        previous.leave(room.code);
        previous.emit('room:replaced');
      }
    }
    rooms.connect(room, player, socket.id);
    socket.data.code = room.code;
    socket.data.playerId = player.id;
    socket.join(room.code);
  }

  /** Detaches the socket from its seat (disconnect) or gives the seat up (leave). */
  function unseat(socket, { leave }) {
    const current = currentSeat(socket);
    if (socket.data.code) socket.leave(socket.data.code);
    socket.data.code = undefined;
    socket.data.playerId = undefined;
    if (!current) return;
    const { room, player } = current;
    if (leave) {
      if (!rooms.leave(room, player)) broadcast(room);
      else if (room.public) publishLobby();
    } else {
      rooms.disconnect(room, player, socket.id);
      broadcast(room);
    }
  }

  function session(room, player) {
    return { code: room.code, playerId: player.id, token: player.token };
  }

  io.on('connection', (socket) => {
    const allow = tokenBucket(now);

    /** Wraps a handler: rate limit, payload check, and an { ok, ... } ack. */
    const handle = (fn) => async (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (!allow()) {
        reply({ ok: false, error: 'rate_limited', message: 'Slow down a little.' });
        return;
      }
      const data = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      try {
        reply({ ok: true, ...(await fn(data)) });
      } catch (err) {
        reply(errorPayload(err));
      }
    };

    const notSeated = () => {
      if (currentSeat(socket)) throw new RoomError('already_in_room', 'Leave your current room first.');
      unseat(socket, { leave: false });
    };

    socket.on('room:create', handle(({ name, boardSize, options }) => {
      notSeated();
      const { room, player } = rooms.create({ name, boardSize, options });
      seat(socket, room, player);
      broadcast(room);
      return session(room, player);
    }));

    socket.on('room:join', handle(({ code, name }) => {
      notSeated();
      const { room, player } = rooms.join({ code, name });
      seat(socket, room, player);
      broadcast(room);
      return session(room, player);
    }));

    // Reconnect to a seat after a reload, a network change or a locked phone.
    socket.on('room:rejoin', handle(({ code, playerId, token }) => {
      const { room, player } = rooms.authenticate({ code, playerId, token });
      const current = currentSeat(socket);
      if (current && current.player !== player) unseat(socket, { leave: false });
      seat(socket, room, player);
      broadcast(room);
      return { code: room.code };
    }));

    // Game actions: find the caller's seat, apply the rule, then sync both players.
    const gameAction = (fn) => handle((payload) => {
      const current = currentSeat(socket);
      if (!current) throw new RoomError('not_in_room', 'You are not in a room.');
      const { room, player } = current;
      if (!room.game) throw new RoomError('not_started', 'The game has not started yet.');
      fn(room, player.id, payload);
      rooms.touch(room);
      broadcast(room);
      return {};
    });

    socket.on('game:choose', gameAction((room, id, { key }) => choose(room.game, id, key)));
    socket.on('game:ask', gameAction((room, id, { text }) => ask(room.game, id, text)));
    socket.on('game:answer', gameAction((room, id, { yes }) => answer(room.game, id, yes)));
    socket.on('game:guess', gameAction((room, id, { key }) => guess(room.game, id, key)));
    socket.on('game:flip', gameAction((room, id, { key, down }) => flip(room.game, id, key, down === true)));
    socket.on('game:rematch', gameAction((room, id) => {
      if (room.players.some((p) => p.left)) throw new RoomError('opponent_left', 'Your opponent left the room.');
      if (requestRematch(room.game, id)) rooms.deal(room);
    }));

    // The home screen: the public rooms now, then every change.
    socket.on('lobby:watch', handle(() => {
      socket.join(LOBBY);
      return { rooms: rooms.publicRooms() };
    }));

    socket.on('lobby:unwatch', handle(() => {
      socket.leave(LOBBY);
      return {};
    }));

    socket.on('room:leave', handle(() => {
      unseat(socket, { leave: true });
      return {};
    }));

    socket.on('disconnect', () => unseat(socket, { leave: false }));
  });

  /** Removes expired rooms and tells anyone still connected. */
  return function sweep() {
    for (const code of rooms.sweep()) io.to(code).emit('room:closed');
    publishLobby();
  };
}
