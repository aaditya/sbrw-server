import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap.js';
import { StartupError } from './common/startup-error.js';
import { loadConfig } from './config/config.js';

async function main(): Promise<void> {
  try {
    process.loadEnvFile();
  } catch (error) {
    // No .env file: the settings may be in the environment.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
  const config = loadConfig(process.env);
  const app = await createApp(config);
  app.enableShutdownHooks();
  // Nest would print a failed listen itself, beside our one line.
  app.useLogger(['log', 'warn', 'fatal']);
  try {
    await app.listen(config.port);
  } catch (error) {
    await app.close();
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new StartupError(`Port ${config.port} is already in use`);
    }
    throw error;
  }
  app.useLogger(['log', 'error', 'warn', 'debug', 'verbose', 'fatal']);
  const { port } = app.getHttpServer().address() as AddressInfo;
  new Logger('Server').log(`Listening on http://${config.publicHost}:${port}/Engine.svc`);
}

main().catch((error: unknown) => {
  console.error(error instanceof StartupError ? error.message : error);
  process.exit(1);
});
