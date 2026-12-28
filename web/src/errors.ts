/** An error whose message is written for the user. */
export class UserError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function messageOf(error: unknown): string {
  if (error instanceof UserError) return error.message;
  console.error(error);
  return "Could not reach the Stellar network. Check your connection and try again.";
}
