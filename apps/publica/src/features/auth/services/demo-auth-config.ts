const listenerKey = Symbol.for("softtek.publica.demo-auth-loopback-listener");

export function isLocalDemoAuthProcess() {
  return (process as typeof process & { [listenerKey]?: boolean })[listenerKey] === true;
}

export function readDemoPasswordDigest(env: Record<string, string | undefined>, hasLocalListener: boolean) {
  const digest = env.PUBLICA_DEMO_AUTH_PASSWORD_SHA256;
  return env.NODE_ENV === "development" && hasLocalListener && env.PUBLICA_DEMO_AUTH === "1"
    && digest?.length === 64 && /^[a-f\d]{64}$/i.test(digest) ? digest : null;
}

export function isLoopbackAuthHost(host: string | null, forwardedHost: string | null) {
  const isLoopback = (value: string) => /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(value);
  return !!host && host.trim() === host && isLoopback(host)
    && (forwardedHost === null || (forwardedHost.trim() === forwardedHost && isLoopback(forwardedHost)));
}
