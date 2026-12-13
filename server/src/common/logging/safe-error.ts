/**
 * Log-safe error summaries (review R-1). Error messages can carry runtime
 * values (credentials, query values, request data), so server logs record only
 * the error class, a short well-formed error code, and the code locations
 * (stack frames) — never the message text.
 */
const STACK_FRAME = /^\s+at /;
const SAFE_CODE = /^[A-Za-z0-9_.-]{1,40}$/;
const MONGO_CREDENTIALS = /(mongodb(?:\+srv)?:\/\/)[^@/\s]+@/gi;

export function safeErrorSummary(error: unknown, maxFrames = 8): string {
  if (!(error instanceof Error)) return `Non-Error value thrown (${typeof error})`;
  const name = /^[A-Za-z0-9_$]{1,60}$/.test(error.name) ? error.name : 'Error';
  const rawCode = (error as { code?: unknown }).code;
  const code =
    typeof rawCode === 'number' || (typeof rawCode === 'string' && SAFE_CODE.test(rawCode)) ? ` code=${String(rawCode)}` : '';
  const frames = (error.stack ?? '')
    .split('\n')
    .filter((line) => STACK_FRAME.test(line))
    .slice(0, maxFrames)
    .map((line) => line.trim());
  return [`${name}${code}`, ...frames].join('\n    ');
}

/** For operator-facing CLI output (seed): keeps the message but strips connection-string credentials. */
export function redactSecrets(text: string): string {
  return text.replace(MONGO_CREDENTIALS, '$1***@');
}
