/**
 * Log hygiene: a secret must never be written to a log, an error message or a response body. `needles` are the exact
 * strings (the JWT secret, the database password, a token, a password hash) that must not appear in `text`.
 */
export function assertNoSecrets(
  where: string,
  text: string,
  needles: Record<string, string>,
): void {
  const leaked = Object.entries(needles)
    .filter(([, value]) => value.length >= 8 && text.includes(value))
    .map(([name]) => name);
  if (leaked.length > 0) throw new Error(`${where} contains a secret: ${leaked.join(', ')}`);
}

/** The password inside a connection string, if there is one. */
export function passwordOf(connectionString: string): string {
  try {
    return decodeURIComponent(new URL(connectionString).password);
  } catch {
    return '';
  }
}
