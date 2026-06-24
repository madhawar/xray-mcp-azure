import { XrayError } from '../xrayClient.js';

/** MCP tool result shape for a successful call returning JSON-ish data. */
export function ok(data: unknown) {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  return { content: [{ type: 'text' as const, text }] };
}

/** MCP tool result shape for a failed call. Surfaces Xray's status/body when present. */
export function fail(err: unknown) {
  let text: string;
  if (err instanceof XrayError) {
    text = `Xray error: ${err.message}`;
    if (err.status) text += ` (HTTP ${err.status})`;
    if (err.body) text += `\n${truncate(err.body)}`;
  } else {
    text = `Error: ${err instanceof Error ? err.message : String(err)}`;
  }
  return { content: [{ type: 'text' as const, text }], isError: true };
}

function truncate(s: string, max = 2000): string {
  return s.length > max ? `${s.slice(0, max)}… [truncated]` : s;
}
