import { createServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

const port = Number(process.env.PORT || 3001);
const rooms = new Map();
const clients = new Set();

const httpServer = createServer((request, response) => {
  if (request.url === '/health' || request.url === '/') {
    const body = JSON.stringify({ status: 'ok', rooms: rooms.size });
    response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(body);
    return;
  }
  response.writeHead(404);
  response.end('not found');
});

const wss = new WebSocketServer({ server: httpServer, maxPayload: 16 * 1024, perMessageDeflate: false });

function send(socket, packet) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(packet));
}

function removeGuest(room, socket, notifyHost = true) {
  const index = room.guests.findIndex(guest => guest.socket === socket);
  if (index === -1) return;
  const [guest] = room.guests.splice(index, 1);
  const client = [...clients].find(entry => entry.socket === socket);
  if (client) {
    client.room = undefined;
    client.role = undefined;
    client.playerSlot = undefined;
  }
  if (notifyHost) send(room.host, { type: 'left', playerSlot: guest.playerSlot });
}

function removeRoom(room) {
  rooms.delete(room.id);
  if (room.host.readyState === WebSocket.OPEN) send(room.host, { type: 'left' });
  for (const guest of room.guests) {
    if (guest.socket.readyState === WebSocket.OPEN) send(guest.socket, { type: 'left' });
    guest.socket.close(1000, 'room closed');
  }
}

wss.on('connection', socket => {
  socket.isAlive = true;
  socket.on('pong', () => { socket.isAlive = true; });
  const client = { socket, room: undefined, role: undefined, count: 0, windowStart: Date.now() };
  clients.add(client);

  socket.on('message', raw => {
    const now = Date.now();
    if (now - client.windowStart >= 1000) {
      client.windowStart = now;
      client.count = 0;
    }
    client.count++;
    if (client.count > 600) {
      socket.close(1008, 'message rate exceeded');
      return;
    }

    let packet;
    try {
      packet = JSON.parse(raw.toString());
    } catch {
      send(socket, { type: 'room-error', error: 'invalid-message' });
      return;
    }
    if (!packet || typeof packet !== 'object' || Array.isArray(packet)) {
      send(socket, { type: 'room-error', error: 'invalid-message' });
      return;
    }

    if (!client.role && packet.type === 'create') {
      if (typeof packet.roomId !== 'string' || !/^neon-salvage-[A-HJ-NP-Z2-9]{8}$/.test(packet.roomId)) {
        send(socket, { type: 'room-error', error: 'invalid-room-code' });
        socket.close(1008, 'invalid room code');
        return;
      }
      if (rooms.has(packet.roomId)) {
        send(socket, { type: 'room-error', error: 'room-code-conflict' });
        socket.close(1008, 'room already exists');
        return;
      }
      const room = { id: packet.roomId, host: socket, guests: [], started: false };
      rooms.set(room.id, room);
      client.room = room;
      client.role = 'host';
      send(socket, { type: 'created' });
      return;
    }

    if (!client.role && packet.type === 'join') {
      const room = typeof packet.roomId === 'string' ? rooms.get(packet.roomId) : undefined;
      if (!room || room.host.readyState !== WebSocket.OPEN) {
        send(socket, { type: 'room-error', error: 'room-not-found' });
        return;
      }
      if (room.guests.length >= 3) {
        send(socket, { type: 'room-error', error: 'room-full' });
        return;
      }
      const playerSlot = [2, 1, 3].find(slot => !room.guests.some(guest => guest.playerSlot === slot));
      if (playerSlot === undefined) {
        send(socket, { type: 'room-error', error: 'room-full' });
        return;
      }
      room.guests.push({ socket, playerSlot });
      client.room = room;
      client.role = 'guest';
      client.playerSlot = playerSlot;
      send(room.host, { type: 'incoming', playerSlot });
      send(socket, { type: 'joined', playerSlot });
      return;
    }

    if (packet.type === 'leave') {
      const room = client.room;
      if (room && client.role === 'guest') {
        removeGuest(room, socket);
      } else if (room && client.role === 'host') {
        const guest = room.guests.find(entry => entry.playerSlot === packet.playerSlot);
        if (guest) {
          removeGuest(room, guest.socket);
          guest.socket.close(1000, 'removed by host');
        }
      }
      return;
    }

    if (packet.type === 'data' && client.room) {
      if (client.role === 'host') {
        if (packet.data && typeof packet.data === 'object' && packet.data.type === 'match-start') client.room.started = true;
        if (packet.data && typeof packet.data === 'object' && packet.data.type === 'lobby-reset') client.room.started = false;
        const recipient = client.room.guests.find(guest => guest.playerSlot === packet.playerSlot)?.socket;
        if (recipient?.readyState === WebSocket.OPEN) send(recipient, { type: 'data', playerSlot: packet.playerSlot, data: packet.data });
      } else {
        send(client.room.host, { type: 'data', playerSlot: client.playerSlot, data: packet.data });
      }
      return;
    }

    send(socket, { type: 'room-error', error: 'unexpected-message' });
  });

  socket.on('close', () => {
    const room = client.room;
    if (!room) {
      clients.delete(client);
      return;
    }
    if (client.role === 'host') {
      clients.delete(client);
      removeRoom(room);
      return;
    }
    if (client.role === 'guest') removeGuest(room, socket);
    clients.delete(client);
  });
});

const heartbeat = setInterval(() => {
  for (const client of clients) {
    if (client.socket.readyState !== WebSocket.OPEN) continue;
    if (!client.socket.isAlive) {
      client.socket.terminate();
      continue;
    }
    client.socket.isAlive = false;
    client.socket.ping();
  }
}, 30_000);

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`Neon Salvage multiplayer relay listening on ${port}`);
});

function shutdown() {
  clearInterval(heartbeat);
  for (const room of rooms.values()) removeRoom(room);
  wss.close();
  httpServer.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
