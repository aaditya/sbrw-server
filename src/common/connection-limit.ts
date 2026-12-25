import type { Server } from 'node:net';

/** One host can use every address of its IPv6 /64, so that counts as one. Expects an address as Node writes it. */
export function limitKey(remoteAddress: string): string {
  const [ip = ''] = remoteAddress.split('%');
  if (!ip.includes(':')) {
    return ip;
  }
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
  if (mapped !== undefined) {
    return mapped;
  }
  const [head = '', tail] = ip.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(':') : [];
    groups.push(...Array<string>(8 - groups.length - rest.length).fill('0'), ...rest);
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/** Closes a connection of an address that has max open already, before anything of it is read. */
export function limitConnectionsPerAddress(server: Server, max: number): void {
  const open = new Map<string, number>();
  server.on('connection', (socket) => {
    // No address: the other end is gone already.
    const address = socket.remoteAddress === undefined ? undefined : limitKey(socket.remoteAddress);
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
