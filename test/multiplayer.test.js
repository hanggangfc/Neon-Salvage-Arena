import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import WebSocket from 'ws';

const serverFile = fileURLToPath(new URL('../server/multiplayer.js', import.meta.url));
let serverProcess;
let relayUrl;

class TestSocket {
  inbox = [];
  waiters = [];

  constructor(url) {
    this.socket = new WebSocket(url);
    this.socket.on('message', raw => {
      const message = JSON.parse(raw.toString());
      const waiterIndex = this.waiters.findIndex(waiter => waiter.matches(message));
      if (waiterIndex >= 0) {
        const [waiter] = this.waiters.splice(waiterIndex, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      } else {
        this.inbox.push(message);
      }
    });
  }

  async open() {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await Promise.race([
      once(this.socket, 'open'),
      once(this.socket, 'error').then(([error]) => Promise.reject(error))
    ]);
  }

  send(packet) {
    this.socket.send(JSON.stringify(packet));
  }

  waitFor(type, predicate = () => true) {
    const index = this.inbox.findIndex(message => message.type === type && predicate(message));
    if (index >= 0) return Promise.resolve(this.inbox.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = {
        matches: message => message.type === type && predicate(message),
        resolve,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter(active => active !== waiter);
          reject(new Error(`Timed out waiting for ${type}`));
        }, 3000)
      };
      this.waiters.push(waiter);
    });
  }

  close() {
    if (this.socket.readyState === WebSocket.CLOSED) return Promise.resolve();
    this.socket.close();
    return once(this.socket, 'close');
  }
}

before(async () => {
  const portServer = createServer();
  portServer.listen(0, '127.0.0.1');
  await once(portServer, 'listening');
  const { port } = portServer.address();
  await new Promise(resolve => portServer.close(resolve));
  relayUrl = `ws://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, [serverFile], {
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore'
  });
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${relayUrl.replace('ws:', 'http:')}/health`);
      if (response.ok) return;
    } catch { /* Wait for the process to bind. */ }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('Multiplayer relay did not start');
});

after(() => {
  serverProcess?.kill();
});

test('supports a four-player room, 2v2 slots, malformed input, and active-slot rejoin', async () => {
  const roomId = 'neon-salvage-ABCD2345';
  const host = new TestSocket(relayUrl);
  const guests = [];
  const overflow = new TestSocket(relayUrl);
  const malformed = new TestSocket(relayUrl);
  try {
    await Promise.all([host.open(), overflow.open(), malformed.open()]);
    host.send({ type: 'create', roomId });
    await host.waitFor('created');

    malformed.send(null);
    assert.equal((await malformed.waitFor('room-error')).error, 'invalid-message');
    assert.equal((await fetch(`${relayUrl.replace('ws:', 'http:')}/health`).then(response => response.json())).status, 'ok');

    const slots = [2, 1, 3];
    for (const playerSlot of slots) {
      const guest = new TestSocket(relayUrl);
      guests.push(guest);
      await guest.open();
      guest.send({ type: 'join', roomId });
      assert.equal((await guest.waitFor('joined')).playerSlot, playerSlot);
      assert.equal((await host.waitFor('incoming')).playerSlot, playerSlot);
    }

    for (const guest of guests) {
      guest.send({ type: 'data', data: { type: 'hello', name: `Player ${guest.socket.readyState}` } });
      const hostPacket = await host.waitFor('data');
      assert.equal(hostPacket.data.type, 'hello');
    }

    guests[0].send({ type: 'data', data: { type: 'input', input: { forward: 1 } } });
    const inputPacket = await host.waitFor('data', packet => packet.data.type === 'input');
    assert.equal(inputPacket.playerSlot, 2);

    overflow.send({ type: 'join', roomId });
    assert.equal((await overflow.waitFor('room-error')).error, 'room-full');

    host.send({ type: 'data', playerSlot: 2, data: { type: 'match-start', minutes: 2 } });
    assert.equal((await guests[0].waitFor('data')).data.type, 'match-start');
    await guests[1].close();
    assert.equal((await host.waitFor('left')).playerSlot, 1);

    const replacement = new TestSocket(relayUrl);
    guests.push(replacement);
    await replacement.open();
    replacement.send({ type: 'join', roomId });
    assert.equal((await replacement.waitFor('joined')).playerSlot, 1);
    assert.equal((await host.waitFor('incoming')).playerSlot, 1);

    host.send({ type: 'data', playerSlot: 1, data: { type: 'lobby-reset' } });
    assert.equal((await replacement.waitFor('data')).data.type, 'lobby-reset');
  } finally {
    await Promise.all([host, overflow, malformed, ...guests].map(client => client.close().catch(() => undefined)));
  }
});
