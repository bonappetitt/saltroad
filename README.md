# Saltroad

A members' cookbook. Next.js on Vercel, Supabase for accounts and data, Gumroad for payments.

> The recipe text (`supabase/seed.sql` and `supabase/seed/recipes-*.txt`) is deliberately not in this repository, because anyone who can see the repository could read the paid recipes. Copy those files in from your own backup before running `supabase db push --include-seed`.

## Going live

1. **Supabase.** Create a project, then load the tables and recipes:
   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push --include-seed
   ```
   In Authentication > URL Configuration, set the Site URL to your domain and add `https://your-domain.com/**` to the redirect URLs.
   In Authentication > Emails, connect your own SMTP provider (Resend works). Supabase's built-in sender is for testing only, so real customers would not get their confirmation emails.
2. **Gumroad.** Create a *membership* product billed monthly and turn on **licence keys** for it. Create an application under Settings > Advanced and generate an access token.
3. **Vercel.** Import the repository and add every variable in `.env.example`. Deploy. `vercel.json` schedules the daily membership check.
4. **Connect Gumroad's notifications** (needs `GUMROAD_ACCESS_TOKEN` and `GUMROAD_WEBHOOK_KEY` in the env file):
   ```bash
   node --env-file=.env.local scripts/gumroad-setup.ts https://your-domain.com
   ```
5. **Make yourself an admin.** Sign up on the site, then in Supabase's SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
6. Buy your own membership once and activate it before announcing anything. Admin > Overview shows what Gumroad sent.

## How access works

- Recipe cards are public. Ingredients and steps are in `recipe_details`, which row-level security releases only for free recipes, active members and admins. The website has no other way to read them for a visitor.
- A webhook only says *which* sale or subscription to look up. `lib/membership.ts` asks Gumroad's API and stores the answer, so a forged webhook does nothing.
- Access is a date. A verified payment sets it to the end of the paid period plus three days for card retries. With no renewal it passes and access ends without a job having to run.
- Cancelling keeps access until the paid period ends. A refund or chargeback ends it at once.
- Codes have 100 random bits, are stored only as keyed hashes, and are redeemed in a single database statement. The licence key on a Gumroad receipt works as a code too. One purchase can be claimed by one account, whichever is used.
- Five wrong codes lock activation for that account for 15 minutes.

## Recipes

Add them in the admin dashboard, or edit `supabase/seed/*.txt` and run `npm run seed:build`. The build fails if a dietary label contradicts an ingredient. That check catches slips. It is not an allergy guarantee.

Nutrition is blank until someone enters figures with a source. The database rejects figures without one.

Photos are by Flickr photographers under CC BY 2.0, found through Google's Open Images. Credits appear on each recipe and on `/credits` and must stay there.

## Tests

With a local Supabase running (`npx supabase start`) and `.env.local` pointing to it, using the test values below:

```bash
npm test
```

Browser walkthrough, with `node tests/mock-gumroad.ts` and `npm run build && npm start` running (not at the same time as `npm test`, which uses the same port):

```bash
node --env-file=.env.local tests/e2e.ts
```

Test values: `GUMROAD_API_BASE=http://localhost:4010/v2`, `RESEND_API_BASE=http://localhost:4010/resend`, `GUMROAD_ACCESS_TOKEN=test-token`, `GUMROAD_PRODUCT_ID=prod_saltroad==`. Leave both `_BASE` variables unset in production. The other secrets can be any long value.
