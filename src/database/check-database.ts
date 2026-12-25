import mongoose from 'mongoose';
import { StartupError } from '../common/startup-error.js';

/** One try with a short limit, so that a wrong MONGO_URI is one line and not a stack of retries. */
export async function checkDatabase(mongoUri: string): Promise<void> {
  try {
    const connection = await mongoose
      .createConnection(mongoUri, { serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000 })
      .asPromise();
    try {
      await connection.db!.admin().ping();
    } finally {
      await connection.close();
    }
  } catch {
    // The driver's message can quote the URI, password included.
    throw new StartupError('Cannot reach the database: check MONGO_URI and that MongoDB is running');
  }
}
