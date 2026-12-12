import assert from 'node:assert/strict';
import { test } from 'node:test';

class MockWebSocket {
  static OPEN = 1;
  static CLOSED = 3;
}

globalThis.WebSocket = MockWebSocket;
const { PartyRoom } = await import('../server/cloudflare-worker.js');

class Socket {
  readyState = MockWebSocket.OPEN;
  tags = [];
  attachment = {};
  messages = [];
  closed = false;

  serializeAttachment(attachment) { this.attachment = structuredClone(attachment); }
  deserializeAttachment() { return structuredClone(this.attachment); }
  send(message) { this.messages.push(JSON.parse(message)); }
  close() { this.closed = true; this.readyState = MockWebSocket.CLOSED; }
}

class State {
  sockets = [];
  storageValues = new Map();
  storage = {
    get: async key => this.storageValues.get(key),
    put: async (key, value) => this.storageValues.set(key, value),
    delete: async key => this.storageValues.delete(key)
  };
  acceptWebSocket(socket, tags) { socket.tags = tags; this.sockets.push(socket); }
  getWebSockets(tag) { return this.sockets.filter(socket => !tag || socket.tags.includes(tag)); }
}

test('Cloudflare Durable Object routes a four-player room with safe reconnect slots', async () => {
  const state = new State();
  const room = new PartyRoom(state);
  const host = new Socket();
  host.serializeAttachment({ role: 'host', count: 0, windowStart: Date.now() });
  host.tags = ['host'];
  state.sockets.push(host);

  await room.webSocketMessage(host, JSON.stringify({ type: 'create', roomId: 'neon-salvage-ABCD2345' }));
  assert.equal(host.messages.at(-1).type, 'created');

  const guests = [];
  for (const expectedSlot of [2, 1, 3]) {
    const guest = new Socket();
    guest.serializeAttachment({ role: 'guest', count: 0, windowStart: Date.now() });
    guest.tags = ['pending-guest'];
    state.sockets.push(guest);
    await room.webSocketMessage(guest, JSON.stringify({ type: 'join', roomId: 'neon-salvage-ABCD2345' }));
    assert.equal(guest.messages.at(-1).playerSlot, expectedSlot, JSON.stringify(guest.messages));
    assert.equal(host.messages.at(-1).playerSlot, expectedSlot, JSON.stringify(host.messages));
    guests.push(guest);
  }

  guests[1].serializeAttachment({ ...guests[1].deserializeAttachment(), count: 0, windowStart: Date.now() });
  await room.webSocketMessage(guests[1], JSON.stringify({ type: 'data', data: { type: 'input' } }));
  assert.equal(host.messages.at(-1).data.type, 'input');
  assert.equal(host.messages.at(-1).playerSlot, 1);

  await room.webSocketMessage(guests[0], 'null');
  assert.equal(guests[0].messages.at(-1).error, 'invalid-message');

  guests[1].serializeAttachment({ ...guests[1].deserializeAttachment(), playerSlot: 1 });
  room.removeGuest(guests[1], guests[1].deserializeAttachment());
  const replacement = new Socket();
  replacement.serializeAttachment({ role: 'guest', count: 0, windowStart: Date.now() });
  replacement.tags = ['pending-guest'];
  state.sockets.push(replacement);
  await room.webSocketMessage(replacement, JSON.stringify({ type: 'join', roomId: 'neon-salvage-ABCD2345' }));
  assert.equal(replacement.messages.at(-1).playerSlot, 1);
});
