/** Where to go after login. Only paths on this site, never another host. */
export function safePath(value: unknown, fallback = "/account"): string {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value) || /[\\\u0000-\u001f]/.test(value)) return fallback;
  return value;
}
