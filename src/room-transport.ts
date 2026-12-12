export interface RoomConnection {
  open: boolean;
  playerSlot?: number;
  on(event: 'open', listener: () => void): this;
  on(event: 'data', listener: (data: unknown) => void): this;
  on(event: 'close', listener: () => void): this;
  on(event: 'error', listener: (error: { type: string }) => void): this;
  send(data: unknown): void;
  close(): void;
}

type PeerEvents = {
  open: (id: string) => void;
  connection: (connection: RoomConnection) => void;
  disconnected: () => void;
  error: (error: { type: string }) => void;
};

type ConnectionEvents = {
  open: () => void;
  data: (data: unknown) => void;
  close: () => void;
  error: (error: { type: string }) => void;
};

type ServerPacket = {
  type: string;
  data?: unknown;
  error?: string;
  playerSlot?: number;
};

const relayUrl = import.meta.env.VITE_MULTIPLAYER_SERVER_URL || (import.meta.env.DEV ? 'ws://localhost:3001' : '');

function makeEventEmitter<Events extends Record<string, (...args: never[]) => void>>() {
  const listeners = new Map<keyof Events, Array<(...args: never[]) => void>>();
  return {
    on<K extends keyof Events>(event: K, listener: Events[K]) {
      const existing = listeners.get(event) || [];
      existing.push(listener as (...args: never[]) => void);
      listeners.set(event, existing);
      return this;
    },
    emit<K extends keyof Events>(event: K, ...args: Parameters<Events[K]>) {
      for (const listener of listeners.get(event) || []) listener(...args as never[]);
    }
  };
}

class RelayConnection implements RoomConnection {
  open = false;
  private readonly events = makeEventEmitter<ConnectionEvents>();
  playerSlot?: number;

  constructor(private readonly sendPacket: (packet: object) => void, private readonly closeSocket: () => void) {}

  on(event: 'open', listener: () => void): this;
  on(event: 'data', listener: (data: unknown) => void): this;
  on(event: 'close', listener: () => void): this;
  on(event: 'error', listener: (error: { type: string }) => void): this;
  on(event: keyof ConnectionEvents, listener: ConnectionEvents[keyof ConnectionEvents]): this {
    this.events.on(event, listener as never);
    return this;
  }

  send(data: unknown) {
    if (this.open) this.sendPacket({ type: 'data', data });
  }

  close() {
    if (!this.open) return;
    this.sendPacket({ type: 'leave' });
    this.setClosed();
    this.closeSocket();
  }

  setOpen() {
    if (this.open) return;
    this.open = true;
    this.events.emit('open');
  }

  setClosed() {
    if (!this.open) return;
    this.open = false;
    this.events.emit('close');
  }

  receive(data: unknown) {
    this.events.emit('data', data);
  }

  fail(type: string) {
    this.events.emit('error', { type });
  }

  setSlot(slot: number) {
    this.playerSlot = slot;
  }
}

/** WebSocket relay client: unlike peer-to-peer WebRTC, traffic always goes through the game server. */
export class RoomPeer {
  private readonly events = makeEventEmitter<PeerEvents>();
  private socket?: WebSocket;
  private guestConnection?: RelayConnection;
  private readonly hostConnections = new Map<number, RelayConnection>();
  private destroyed = false;
  private opened = false;
  private roleReady = false;
  private connectionAttempts = 0;
  private retryTimer?: number;
  private requestedRoomId?: string;
  private joinSent = false;

  constructor(private readonly roomPeerId?: string, private readonly guestRoomId?: string) {
    if (!relayUrl) {
      queueMicrotask(() => this.events.emit('error', { type: 'server-not-configured' }));
      return;
    }

    this.openSocket();
  }

  on(event: 'open', listener: PeerEvents['open']): this;
  on(event: 'connection', listener: PeerEvents['connection']): this;
  on(event: 'disconnected', listener: PeerEvents['disconnected']): this;
  on(event: 'error', listener: PeerEvents['error']): this;
  on(event: keyof PeerEvents, listener: PeerEvents[keyof PeerEvents]): this {
    this.events.on(event, listener as never);
    if (event === 'open' && this.opened) (listener as PeerEvents['open'])('');
    return this;
  }

  connect(roomPeerId: string, _options?: { reliable?: boolean }): RoomConnection {
    this.requestedRoomId = roomPeerId;
    this.guestConnection = new RelayConnection(packet => this.send(packet), () => this.socket?.close());
    if (!this.socket || this.socket.readyState === WebSocket.CLOSED) {
      queueMicrotask(() => this.guestConnection?.fail('relay-unreachable'));
    } else if (this.socket.readyState === WebSocket.OPEN && !this.joinSent) {
      this.send({ type: 'join', roomId: roomPeerId });
      this.joinSent = true;
    }
    return this.guestConnection;
  }

  destroy() {
    this.destroyed = true;
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
    this.socket?.close(1000, 'client closed');
  }

  private openSocket() {
    if (this.destroyed) return;
    try {
      const wsUrl = new URL(relayUrl);
      if (this.roomPeerId) {
        wsUrl.searchParams.set('roomId', this.roomPeerId);
        wsUrl.searchParams.set('role', 'host');
      } else if (this.guestRoomId) {
        wsUrl.searchParams.set('roomId', this.guestRoomId);
        wsUrl.searchParams.set('role', 'guest');
      }
      this.socket = new WebSocket(wsUrl.toString());
      this.socket.addEventListener('open', () => {
        if (this.roomPeerId) {
          this.send({ type: 'create', roomId: this.roomPeerId });
        } else if (this.guestRoomId) {
          this.send({ type: 'join', roomId: this.guestRoomId });
          this.requestedRoomId = this.guestRoomId;
          this.joinSent = true;
          this.openGuestPeer();
        } else if (this.requestedRoomId) {
          this.send({ type: 'join', roomId: this.requestedRoomId });
          this.joinSent = true;
          this.openGuestPeer();
        } else {
          this.openGuestPeer();
        }
      });
      this.socket.addEventListener('message', event => this.handleMessage(event.data));
      this.socket.addEventListener('close', () => this.handleSocketClose());
    } catch {
      this.retryConnection();
    }
  }

  private handleSocketClose() {
    if (this.destroyed) return;
    if (!this.roleReady && this.connectionAttempts < 8) {
      this.retryConnection();
      return;
    }
    for (const hostConnection of this.hostConnections.values()) hostConnection.setClosed();
    this.guestConnection?.setClosed();
    for (const hostConnection of this.hostConnections.values()) hostConnection.fail('relay-disconnected');
    this.guestConnection?.fail('relay-disconnected');
    this.events.emit('disconnected');
  }

  private retryConnection() {
    if (this.destroyed) return;
    if (this.connectionAttempts >= 8) {
      this.events.emit('error', { type: 'relay-unreachable' });
      this.events.emit('disconnected');
      return;
    }
    const delay = Math.min(1000 * 2 ** this.connectionAttempts, 8000);
    this.connectionAttempts++;
    this.retryTimer = window.setTimeout(() => this.openSocket(), delay);
  }

  private openGuestPeer() {
    this.opened = true;
    this.events.emit('open', crypto.randomUUID());
  }

  private send(packet: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(packet));
  }

  private handleMessage(raw: unknown) {
    let packet: ServerPacket;
    try {
      packet = JSON.parse(String(raw)) as ServerPacket;
    } catch {
      this.events.emit('error', { type: 'invalid-server-message' });
      return;
    }

    if (packet.type === 'created') {
      this.opened = true;
      this.roleReady = true;
      this.events.emit('open', this.roomPeerId || '');
    } else if (packet.type === 'incoming' && typeof packet.playerSlot === 'number') {
      const slot = packet.playerSlot;
      const hostConnection = new RelayConnection(
        message => this.send({ ...message, playerSlot: slot }),
        () => this.send({ type: 'leave', playerSlot: slot })
      );
      hostConnection.setSlot(slot);
      this.hostConnections.set(slot, hostConnection);
      this.events.emit('connection', hostConnection);
      hostConnection.setOpen();
    } else if (packet.type === 'joined') {
      this.roleReady = true;
      if (typeof packet.playerSlot === 'number') this.guestConnection?.setSlot(packet.playerSlot);
      this.guestConnection?.setOpen();
    } else if (packet.type === 'data') {
      const target = this.roomPeerId && typeof packet.playerSlot === 'number'
        ? this.hostConnections.get(packet.playerSlot)
        : this.guestConnection;
      if (target) target.receive(packet.data);
    } else if (packet.type === 'left') {
      if (this.roomPeerId && typeof packet.playerSlot === 'number') {
        const hostConnection = this.hostConnections.get(packet.playerSlot);
        hostConnection?.setClosed();
        this.hostConnections.delete(packet.playerSlot);
      } else {
        this.guestConnection?.setClosed();
      }
    } else if (packet.type === 'room-error') {
      const type = packet.error || 'room-error';
      if (this.guestConnection && !this.guestConnection.open) this.guestConnection.fail(type);
      else this.events.emit('error', { type });
    }
  }
}
