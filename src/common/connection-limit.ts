import type { Server } from 'node:net';

/** Closes a connection of an address that has max open already, before anything of it is read. */
export function limitConnectionsPerAddress(server: Server, max: number): void {
  const open = new Map<string, number>();
  server.on('connection', (socket) => {
    const address = socket.remoteAddress;
    // No address: the other end is gone already.
    if (address === undefined || (open.get(address) ?? 0) >= max) {
      socket.destroy();
      return;
    }
    open.set(address, (open.get(address) ?? 0) + 1);
    // Emitted once for every socket, however it ends.
    socket.once('close', () => {
      const left = open.get(address)! - 1;
      if (left > 0) {
        open.set(address, left);
      } else {
        open.delete(address);
      }
    });
  });
}
