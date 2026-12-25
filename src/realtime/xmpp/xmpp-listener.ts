import { once } from 'node:events';
import { createServer } from 'node:net';
import type { AddressInfo, Server, Socket } from 'node:net';
import { Logger } from '@nestjs/common';
import { XmppClientConnection } from './client-connection.js';
import type { ConnectionOptions } from './client-connection.js';

export const MAX_CONNECTIONS = 4_000;
export const MAX_WAITING_PER_ADDRESS = 20;
const SHUTDOWN_GRACE_MS = 2_000;

export class XmppListener {
  private readonly logger = new Logger('Xmpp');
  private readonly connections = new Map<XmppClientConnection, { socket: Socket; address: string }>();
  private readonly server: Server;

  constructor(private readonly options: ConnectionOptions & { maxConnections?: number }) {
    this.server = createServer((socket) => this.accept(socket));
  }

  async listen(port: number): Promise<number> {
    this.server.listen(port);
    await once(this.server, 'listening');
    this.server.on('error', (error) => this.logger.error(error.message));
    return (this.server.address() as AddressInfo).port;
  }

  sweep(): void {
    for (const connection of this.connections.keys()) {
      connection.sweep();
    }
  }

  async close(): Promise<void> {
    if (!this.server.listening) {
      return;
    }
    const closed = new Promise<void>((resolve) => this.server.close(() => resolve()));
    for (const connection of this.connections.keys()) {
      connection.close('system-shutdown');
    }
    // A client that does not hang up must not hold up the shutdown.
    const force = setTimeout(() => {
      for (const connection of this.connections.keys()) {
        connection.destroy();
      }
    }, SHUTDOWN_GRACE_MS);
    await closed;
    clearTimeout(force);
  }

  private accept(socket: Socket): void {
    const address = socket.remoteAddress ?? '';
    const waiting = [...this.connections].filter(
      ([connection, peer]) => peer.address === address && !connection.authenticated,
    );
    const full = this.connections.size >= (this.options.maxConnections ?? MAX_CONNECTIONS);
    // Logged-in players do not count: behind Docker or a proxy everybody has the same address.
    if (full || waiting.length >= MAX_WAITING_PER_ADDRESS) {
      socket.destroy();
      return;
    }
    const connection = new XmppClientConnection(socket, this.options);
    this.connections.set(connection, { socket, address });
    socket.on('close', () => this.connections.delete(connection));
  }
}
