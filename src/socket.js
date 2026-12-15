import { RoomError } from './rooms.js';

function errorPayload(err) {
  if (err instanceof RoomError) return { ok: false, error: err.code, message: err.message };
  console.error(err);
  return { ok: false, error: 'server_error', message: 'Something went wrong.' };
}

/** Wraps a handler so that it always answers its ack with { ok, ... }. */
function handle(fn) {
  return async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      reply({ ok: true, ...(await fn(payload ?? {})) });
    } catch (err) {
      reply(errorPayload(err));
    }
  };
}

export function attachSocketHandlers(io, rooms) {
  function broadcast(room) {
    for (const player of room.players) {
      if (player.socketId) io.to(player.socketId).emit('room:state', rooms.viewFor(room, player.id));
    }
  }

  function seat(socket, room, player) {
    player.socketId = socket.id;
    player.connected = true;
    socket.data.code = room.code;
    socket.data.playerId = player.id;
    socket.join(room.code);
  }

  io.on('connection', (socket) => {
    socket.on('room:create', handle(({ name, boardSize }) => {
      if (socket.data.code) throw new RoomError('already_in_room', 'Leave your current room first.');
      const { room, player } = rooms.create({ name, boardSize });
      seat(socket, room, player);
      broadcast(room);
      return { code: room.code, playerId: player.id };
    }));

    socket.on('room:join', handle(({ code, name }) => {
      if (socket.data.code) throw new RoomError('already_in_room', 'Leave your current room first.');
      const { room, player } = rooms.join({ code, name });
      seat(socket, room, player);
      broadcast(room);
      return { code: room.code, playerId: player.id };
    }));

    socket.on('room:leave', handle(() => {
      leave(socket);
      return {};
    }));

    socket.on('disconnect', () => leave(socket));
  });

  function leave(socket) {
    const { code, playerId } = socket.data;
    if (!code) return;
    socket.data.code = undefined;
    socket.data.playerId = undefined;
    socket.leave(code);
    const room = rooms.rooms.get(code);
    if (!room) return;
    const player = room.players.find((p) => p.id === playerId);
    if (player && player.socketId === socket.id) {
      player.socketId = null;
      player.connected = false;
    }
    if (room.players.every((p) => !p.connected)) {
      rooms.remove(code);
      return;
    }
    broadcast(room);
  }
}
