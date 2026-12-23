# IMANTAS Prayer

Private prayer journal deployed at https://prayer.imantas.de. This is a separate app,
using the central IMANTAS account service, shared UI packages and its own D1 database.
The product documents originally proposed a Bible submodule; the separate app is
the current product decision.

## Current functionality

Create and edit requests, record prayer and dated notes, change status, search, manage
private contexts/groups/labels, export JSON, and permanently delete individual requests.
Daily Focus is stored per browser-local calendar date; reshuffling and selection changes
do not record prayer. Prayer sessions record only explicitly marked requests.
Scripture links contain references only, not prayer content. The Bible reader and Prayer
can exchange a book and chapter; Bible links require the Bible app to be deployed.

Requests and their histories are scoped to the signed-in user on the Worker. Private
responses use `no-store`; no prayer content is sent to analytics or AI, put in URLs,
or intentionally logged. Groups are organizational only and do not provide sharing.
Cloudflare provides encryption at rest and HTTPS in transit.

The local source supports multiple passages per request and persistent session results;
these changes require migrations 0004 and 0005 and a Worker deployment. The live initial
release supports one passage and does not persist sessions. Weekly rhythm, reminders
and offline sync are not implemented. Collections are associated with requests by name.
No GitHub repository has been published.

## Development

Node.js 22.13+ and pnpm are required. The tests use Node's `node:sqlite` module.
Set `NODE_AUTH_TOKEN` to a GitHub token with `read:packages`, then:

```sh
pnpm install --frozen-lockfile
pnpm exec wrangler d1 migrations apply imantas-prayer --local
pnpm test
pnpm build
pnpm dev
```

Run the central auth service on `localhost:8788` with its local database and secrets.
For local development its `AUTH_ALLOWED_ORIGINS` must include `http://localhost:8796`,
and `BETTER_AUTH_URL` must be `http://localhost:8788`. Open `http://localhost:8796`.
Do not use production user data in the local database.

## Deployment and platform integration

The `imantas-prayer` D1 database and Worker are provisioned in Cloudflare; migrations
must be applied before future deployments:

```sh
pnpm exec wrangler d1 migrations apply imantas-prayer --remote
pnpm run deploy
```

The shared catalogue has a local Prayer entry. The platform packages have prepared
versions `@desrius/app-config@0.1.3`, `@desrius/platform-client@0.1.3`, and
`@desrius/app-shell@0.1.4`; they must be published before consumers are updated and
redeployed. The pending catalogue also contains Bible, so ensure Bible is reachable
before publishing that catalogue. The Bible app must be deployed for Scripture links
to work. Publish this app's GitHub repository later.
