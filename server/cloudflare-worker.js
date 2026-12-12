const ROOM_ID_PATTERN = /^neon-salvage-[A-HJ-NP-Z2-9]{8}$/;
const MAX_MESSAGES_PER_SECOND = 600;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health' && request.method === 'GET') {
      return Response.json({ status: 'ok', provider: 'cloudflare-durable-objects' }, {
        headers: { 'cache-control': 'no-store' }
      });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('WebSocket upgrade required', { status: 426 });
    }

    const roomId = url.searchParams.get('roomId') || '';
    const role = url.searchParams.get('role') || '';
    if (!ROOM_ID_PATTERN.test(roomId) || !['host', 'guest'].includes(role)) {
      return new Response('Invalid room or player role', { status: 400 });
    }

    const id = env.ROOMS.idFromName(roomId);
    return env.ROOMS.get(id).fetch(request);
  }
};

export class PartyRoom {
  constructor(state) {
    this.state = state;
    this.slots = [2, 1, 3];
  }

  async fetch(request) {
    const url = new URL(request.url);
    const role = url.searchParams.get('role');
    if (!['host', 'guest'].includes(role)) return new Response('Invalid player role', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const tag = role === 'host' ? 'host' : 'pending-guest';
    this.state.acceptWebSocket(server, [tag]);
    server.serializeAttachment({ role, playerSlot: undefined, count: 0, windowStart: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket, raw) {
    const attachment = socket.deserializeAttachment() || {};
    const now = Date.now();
    if (now - attachment.windowStart >= 1000) {
      attachment.windowStart = now;
      attachment.count = 0;
    }
    attachment.count = (attachment.count || 0) + 1;
    socket.serializeAttachment(attachment);
    if (attachment.count > MAX_MESSAGES_PER_SECOND) {
      socket.close(1008, 'message rate exceeded');
      return;
    }

    let packet;
    try {
      packet = JSON.parse(typeof raw === 'string' ? raw : await new Response(raw).text());
    } catch {
      this.send(socket, { type: 'room-error', error: 'invalid-message' });
      return;
    }
    if (!packet || typeof packet !== 'object' || Array.isArray(packet)) {
      this.send(socket, { type: 'room-error', error: 'invalid-message' });
      return;
    }

    if (packet.type === 'create' && attachment.role === 'host') {
      if (this.state.getWebSockets('host').some(host => host !== socket)) {
        this.send(socket, { type: 'room-error', error: 'room-code-conflict' });
        socket.close(1008, 'room already exists');
        return;
      }
      socket.serializeAttachment({ ...attachment, role: 'host' });
      await this.state.storage.put('created', true);
      this.send(socket, { type: 'created' });
      return;
    }

    if (packet.type === 'join' && attachment.role === 'guest') {
      const created = await this.state.storage.get('created');
      const host = this.state.getWebSockets('host')[0];
      if (!created || !host || host.readyState !== WebSocket.OPEN) {
        this.send(socket, { type: 'room-error', error: 'room-not-found' });
        return;
      }
      const guests = this.state.getWebSockets().filter(candidate => {
        const candidateAttachment = candidate.deserializeAttachment() || {};
        return candidateAttachment.role === 'guest' && Number.isInteger(candidateAttachment.playerSlot) && candidate.readyState === WebSocket.OPEN;
      });
      if (guests.length >= 3) {
        this.send(socket, { type: 'room-error', error: 'room-full' });
        return;
      }
      const occupied = new Set(guests.map(candidate => candidate.deserializeAttachment()?.playerSlot));
      const playerSlot = this.slots.find(slot => !occupied.has(slot));
      if (playerSlot === undefined) {
        this.send(socket, { type: 'room-error', error: 'room-full' });
        return;
      }
      socket.serializeAttachment({ ...attachment, role: 'guest', playerSlot });
      this.send(host, { type: 'incoming', playerSlot });
      this.send(socket, { type: 'joined', playerSlot });
      return;
    }

    if (packet.type === 'leave') {
      if (attachment.role === 'guest') {
        this.removeGuest(socket, attachment);
      } else if (attachment.role === 'host' && Number.isInteger(packet.playerSlot)) {
        const guest = this.findGuestBySlot(packet.playerSlot);
        if (guest) {
          this.removeGuest(guest, guest.deserializeAttachment() || {});
          guest.close(1000, 'removed by host');
        }
      }
      return;
    }

    if (packet.type === 'data' && attachment.role === 'guest' && Number.isInteger(attachment.playerSlot)) {
      const host = this.state.getWebSockets('host')[0];
      if (host?.readyState === WebSocket.OPEN) {
        this.send(host, { type: 'data', playerSlot: attachment.playerSlot, data: packet.data });
      }
      return;
    }

    if (packet.type === 'data' && attachment.role === 'host' && Number.isInteger(packet.playerSlot)) {
      const guest = this.findGuestBySlot(packet.playerSlot);
      if (guest?.readyState === WebSocket.OPEN) {
        this.send(guest, { type: 'data', playerSlot: packet.playerSlot, data: packet.data });
      }
      return;
    }

    this.send(socket, { type: 'room-error', error: 'unexpected-message' });
  }

  async webSocketClose(socket, code, reason) {
    const attachment = socket.deserializeAttachment() || {};
    if (attachment.role === 'host') {
      await this.state.storage.delete('created');
      for (const guest of this.state.getWebSockets()) {
        if (guest !== socket) {
          this.send(guest, { type: 'left' });
          guest.close(1000, 'host left');
        }
      }
      return;
    }
    if (attachment.role === 'guest') this.removeGuest(socket, attachment);
  }

  async webSocketError(socket) {
    const attachment = socket.deserializeAttachment() || {};
    if (attachment.role === 'host') {
      await this.state.storage.delete('created');
      for (const guest of this.state.getWebSockets()) {
        if (guest !== socket) guest.close(1011, 'host connection failed');
      }
    } else if (attachment.role === 'guest') {
      this.removeGuest(socket, attachment);
    }
  }

  removeGuest(socket, attachment) {
    if (Number.isInteger(attachment.playerSlot)) {
      const host = this.state.getWebSockets('host')[0];
      if (host?.readyState === WebSocket.OPEN) {
        this.send(host, { type: 'left', playerSlot: attachment.playerSlot });
      }
    }
    socket.serializeAttachment({ role: 'guest', playerSlot: undefined, count: 0, windowStart: Date.now() });
  }

  findGuestBySlot(slot) {
    return this.state.getWebSockets().find(candidate => {
      const attachment = candidate.deserializeAttachment() || {};
      return attachment.role === 'guest' && attachment.playerSlot === slot;
    });
  }

  send(socket, packet) {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(packet));
  }
}
