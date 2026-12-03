// Secrets aren't in wrangler.jsonc, so `wrangler types` can't see them.
// Set in production with `npx wrangler secret put BETTER_AUTH_SECRET`.
interface Env {
  /** Signs session cookies. A long random string; never commit it. */
  BETTER_AUTH_SECRET: string;
  /** Claude, for reading scanned sheets. */
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  /** Admins, by the email they sign in with, separated by commas (`npx wrangler secret put ADMIN_EMAILS`). */
  ADMIN_EMAILS?: string;
  /** Notifications of new messages (src/push.ts): the VAPID private key, as a JWK. */
  VAPID_PRIVATE_JWK?: string;
  /** The Mac that sings songs' words (src/domain/singing.ts) signs its calls with this (`npx wrangler secret put SINGER_TOKEN`). */
  SINGER_TOKEN?: string;
}
// Scanning sheets: `npx wrangler secret put ANTHROPIC_API_KEY` (optional). Without it, scanning uses only SolfaScores' own
// reader and Cloudflare's (the AI binding, in wrangler.jsonc); Claude's routes say they aren't switched on.
// ANTHROPIC_BASE_URL (optional) sends the calls through Cloudflare AI Gateway instead of straight to Anthropic.
declare namespace Cloudflare {
  interface Env {
    BETTER_AUTH_SECRET: string;
    ANTHROPIC_API_KEY?: string;
    ANTHROPIC_BASE_URL?: string;
    ADMIN_EMAILS?: string;
    VAPID_PRIVATE_JWK?: string;
    SINGER_TOKEN?: string;
  }
}
