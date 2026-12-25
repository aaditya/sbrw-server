/** A reason the server cannot start. Its message is one line that is safe to print. */
export class StartupError extends Error {
  override readonly name = 'StartupError';
}
