import { Logger } from '@nestjs/common';
import { createSocket } from 'node:dgram';
import type { Socket } from 'node:dgram';

export interface UdpAddress {
  readonly address: string;
  readonly port: number;
}

export type SendDatagram = (data: Buffer, to: UdpAddress) => void;

export const MAX_DATAGRAM_BYTES = 1024;

export function addressKey(a: UdpAddress): string {
  return `${a.address}:${a.port}`;
}

// Error texts of dgram name the peer, and addresses are never logged, so only the code is.
function errorCode(error: unknown): string {
  return (error as NodeJS.ErrnoException).code ?? 'unknown';
}

export class UdpEndpoint {
  private readonly logger: Logger;
  private socket: Socket | null = null;

  constructor(
    private readonly name: string,
    private readonly onMessage: (data: Buffer, from: UdpAddress) => void,
  ) {
    this.logger = new Logger(`udp ${name}`);
  }

  listen(port: number): Promise<number> {
    const socket = createSocket('udp4');
    return new Promise((resolve, reject) => {
      const refused = (error: Error): void => {
        socket.close();
        reject(new Error(`${this.name}: cannot listen on UDP port ${port} (${errorCode(error)})`));
      };
      socket.once('error', refused);
      socket.bind(port, () => {
        socket.off('error', refused);
        // Windows reports a closed peer as a socket error; the server must go on.
        socket.on('error', (error) => this.logger.warn(`socket error ${errorCode(error)}`));
        socket.on('message', (data, from) => this.receive(data, from));
        this.socket = socket;
        resolve(socket.address().port);
      });
    });
  }

  readonly send: SendDatagram = (data, to) => {
    const failed = (error: unknown): void => this.logger.warn(`send failed ${errorCode(error)}`);
    try {
      this.socket?.send(data, to.port, to.address, (error) => {
        if (error) {
          failed(error);
        }
      });
    } catch (error) {
      // Port 0, which a forged sender can have, is refused synchronously.
      failed(error);
    }
  };

  close(): Promise<void> {
    const socket = this.socket;
    if (!socket) {
      return Promise.resolve();
    }
    this.socket = null;
    return new Promise((resolve) => socket.close(() => resolve()));
  }

  private receive(data: Buffer, from: UdpAddress): void {
    if (data.length > MAX_DATAGRAM_BYTES) {
      return;
    }
    try {
      this.onMessage(data, from);
    } catch (error) {
      this.logger.error('packet handling failed', (error as Error).stack);
    }
  }
}
