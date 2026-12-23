import "server-only";

// Read at call time, so a missing optional service disables one feature instead of the whole site.
export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}
export const optionalEnv = (name: string) => process.env[name] || undefined;

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
