import { getSupabaseConfig } from './supabase-client.ts';
import type { AuthSession } from './supabase-auth.ts';

export interface SupabaseRpcOptions {
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

/** Supabase PostgREST RPC çağrısı için merkezi kapı. */
export async function callSupabaseRpc(
  session: AuthSession | null | undefined,
  rpcName: string,
  args: Readonly<Record<string, unknown>> = {},
  options: SupabaseRpcOptions = {},
): Promise<Response | null> {
  const config = getSupabaseConfig();
  if (!config || !session?.accessToken) return null;
  const timeoutSignal = options.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined;
  const signal = options.signal && timeoutSignal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : (options.signal ?? timeoutSignal);
  return fetch(`${config.url}/rest/v1/rpc/${rpcName}`, {
    method: 'POST',
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
    signal,
  });
}
