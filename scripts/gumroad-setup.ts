// Asks Gumroad to notify this site about membership changes. Safe to run again: existing hooks are kept.
// node --env-file=.env.production.local scripts/gumroad-setup.ts https://your-domain.com
const site = process.argv[2]?.replace(/\/$/, "");
const { GUMROAD_ACCESS_TOKEN: token, GUMROAD_WEBHOOK_KEY: key } = process.env;
if (!site?.startsWith("https://") || !token || !key) {
  console.error("Usage: node --env-file=<env file> scripts/gumroad-setup.ts https://your-domain.com\nNeeds GUMROAD_ACCESS_TOKEN and GUMROAD_WEBHOOK_KEY.");
  process.exit(1);
}
const post_url = `${site}/api/webhooks/gumroad?key=${encodeURIComponent(key)}`;
const api = "https://api.gumroad.com/v2/resource_subscriptions";
const headers = { Authorization: `Bearer ${token}` };

for (const resource_name of ["sale", "refund", "dispute", "dispute_won", "cancellation", "subscription_updated", "subscription_ended", "subscription_restarted"]) {
  const list = await (await fetch(`${api}?resource_name=${resource_name}`, { headers })).json();
  if (list.resource_subscriptions?.some((s: { post_url: string }) => s.post_url === post_url)) { console.log(`${resource_name}: already set up`); continue; }
  const made = await (await fetch(api, { method: "PUT", headers, body: new URLSearchParams({ resource_name, post_url }) })).json();
  if (!made.success) { console.error(`${resource_name}: ${made.message ?? "failed"}`); process.exitCode = 1; } else console.log(`${resource_name}: done`);
}
export {};
