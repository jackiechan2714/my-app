# Crumple 3D: accounts, What's New and update emails

The app is already connected to your Supabase project (`APP_VERSION`, `SUPABASE_URL` and `SUPABASE_ANON_KEY` are at the top of the script in `index.html`). Do not put the service role key or the Resend key in `index.html`.

## Release a new version
1. In `index.html` change `APP_VERSION` (for example `1.2.0`). In `sw.js` change `CACHE` (for example `crumple-v3`).
2. Upload the changed files to your host.
3. In the Supabase SQL editor add the release (see the bottom of `setup.sql`). Players on an older version see an "Update now" banner. Players on the new version see the What's New pop-up once.

## Optional: email everyone about each release
1. **Resend:** create a free account at resend.com. Add your domain and add the DNS records it shows. Create an API key with "Sending access". (Until your domain is verified you can only email yourself, using `onboarding@resend.dev`.)
2. **Supabase CLI:** install it, then run `supabase login` and `supabase link --project-ref ongcgixhxaubmbslbiee`.
3. **Put the two function folders** (`supabase/functions/notify-update` and `supabase/functions/unsubscribe`) in your project folder.
4. **Secrets** (pick your own long random values for the last two):
   `supabase secrets set RESEND_API_KEY=re_xxx FROM_EMAIL="Crumple <updates@yourdomain.com>" APP_URL=https://your-game-address HOOK_SECRET=long-random-1 UNSUB_SECRET=long-random-2`
5. **Deploy:**
   `supabase functions deploy notify-update`
   `supabase functions deploy unsubscribe --no-verify-jwt`
6. **Webhook:** Supabase dashboard, Database, Webhooks, Create. Table `app_updates`, event Insert, type "Supabase Edge Functions", function `notify-update`. Add the HTTP header `x-hook-secret` with the same value as HOOK_SECRET.
7. **Test:** add a release row (step above). Emails go to people who ticked the box on sign-up or subscribed in the Updates window, minus anyone who unsubscribed.
