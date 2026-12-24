import { AuthenticationError, createAuthVerifier } from "@desrius/auth-server";
import { prayerApi } from "./prayer";

interface Env { ASSETS: Fetcher; DB: D1Database; AUTH_URL: string }
const verifiers = new Map<string, ReturnType<typeof createAuthVerifier>>();
const securityHeaders = {
  "Content-Security-Policy": "default-src 'self'; style-src 'self'; script-src 'self' 'sha256-F50i6sSzK7lKN+AuX8BF1utcJRTxORX8AounsVkSOqw='; img-src 'self' data:; connect-src 'self' https://auth.imantas.de http://localhost:8788; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY"
};
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    let response: Response;
    if (!url.pathname.startsWith("/api/")) response = await env.ASSETS.fetch(request);
    else {
      const issuer = env.AUTH_URL.replace(/\/+$/, "");
      const verifier = verifiers.get(issuer) ?? createAuthVerifier({ authUrl: issuer });
      verifiers.set(issuer, verifier);
      try {
        const user = await verifier.request(request);
        response = await prayerApi(request, env.DB, user.id);
      } catch (error) {
        if (!(error instanceof AuthenticationError)) console.error("Prayer authentication failed");
        response = Response.json({ error: "Authentication required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
      }
    }
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(securityHeaders)) headers.set(key, value);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
};
