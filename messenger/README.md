# Messenger

A working end-to-end encrypted messenger with a TypeScript/React client, Elixir/Phoenix API and PostgreSQL message history. Keys, message plaintext, and signing passphrases stay on clients.

## Run locally

Requires Elixir 1.17+ / compatible Erlang, Node 22.12+ (or Node 24), PostgreSQL 17+, and GnuPG 2.4+ (`gpg` and `gpgconf` on PATH). Tested locally with Elixir 1.20.5 / OTP 29, Node, and PostgreSQL.

```sh
make setup
```

Database defaults are `localhost:5432`, your OS username, and no password. Override with exported `PGHOST`, `PGUSER`, and `PGPASSWORD` when needed. Databases are `messenger_dev` and `messenger_test`. The database user needs permission to create these databases. `.env` files are not loaded automatically.

An optional PostgreSQL container is provided if you don't already have a local server:

```sh
docker compose up -d postgres
export PGUSER=messenger PGPASSWORD=messenger_local_only
make setup
```

Run in two terminals:

```sh
make server  # http://127.0.0.1:4000
make client  # http://127.0.0.1:5173
```

Open **http://127.0.0.1:5173**. Click **Create account** to create an account in one click. No username, display name, or passphrase is required. A procedural avatar is derived from the public-key fingerprint. Open a separate browser profile or private window to create another identity, then share a contact link or QR code from **New conversation → Share my contact** to start messaging. Usernames, display names, status, and custom pictures can be set later in **Profile**. Search for contacts by username or display name, or open their shared contact link.

To add a device, choose **Import account**, select an armored private key (`.asc`) or Messenger backup (`.json`), and enter the file's passphrase if encrypted. The device downloads ciphertext history and verifies/decrypts it locally. Backups also preserve signed contact profiles and your contact records; raw private-key imports recover the identity and message history without those trust records. Choose **Export account** in the account menu. An export password is optional, with no length or complexity requirements; blank exports have no password. Export a fresh backup after changing your contact records. Creating or importing a different identity retains the previous keys under **Saved accounts** in the account chooser.

## Implemented

- Locally generated RSA-4096 OpenPGP identity and encryption subkey; crypto runs in a Web Worker.
- One-click account creation. Private keys in IndexedDB are encrypted with a random device secret stored in the same browser; this supports passphrase-free local reopening, not protection against browser storage access. Exported files can optionally be protected by a user-chosen password. Manual lock and 15-minute idle lock terminate the worker.
- Bare public-key identities with deterministic procedural avatars. Optional, signed profile fields: username, display name, status, and a custom PNG/JPEG/WebP image. Custom image bytes are covered by the profile signature.
- GnuPG verification in isolated, disposable public keyrings with command deadlines and output limits.
- Signed single-use login challenges; one-hour bearer sessions held in memory.
- Signed message context and content, encrypted to sender and recipient using OpenPGP's hybrid encryption.
- Full-fingerprint identity, first-use contact pinning, signed name search, profile rollback checks, and signed trust backups.
- PostgreSQL ciphertext history, offline delivery, paginated sync and new-device history recovery.
- Durable notification outbox, Phoenix WebSocket notifications, 15-second catch-up polling, and idempotent upload retries.
- Rejected-message quarantine; invalid inner signatures/context never enter the displayed history or plaintext cache. Only ciphertext is persisted locally.
- Dark chat interface, signed avatar updates, optional profile editing, contact links, scannable QR codes, and desktop/mobile profile menus.

## Grid Link (hybrid post-quantum key exchange)

Conversations can be upgraded to **Grid Link** sessions for control-center ↔ substation links.
Each session key combines **ML-KEM-768**, a **pre-shared AES-256 key** and a **simulated BB84 QKD**
key, so the link stays secure while any one of them holds. When one fails, the link keeps
running on the others. Details, the security argument and the demo steps are in
[docs/gridlink.md](docs/gridlink.md).

```sh
cd client && npm run qkd-sim     # simulated ETSI GS QKD 014 key manager on :4100
cd client && npm run evaluate    # benchmarks and failure evaluation -> docs/eval/results.json
```

## Checks

```sh
make check
cd client && npx playwright install chromium
cd .. && make test-e2e
```

The browser test starts local development servers if needed. It exercises real RSA keys and the actual database, one-click registration without profile fields, username/display-name search, QR decoding and clipboard links, link-based contact confirmation, short/password-free exports, offline/live delivery, optional signed profiles, profile rollback rejection, backup and raw-key import into clean browsers, encrypted local history, unsigned-message quarantine, and mobile controls. It creates randomly named test identities in the **development** database; run it against a disposable database/server when that matters. Server unit/integration tests use the separate test database and roll back changes.

`server/test/fixtures` contains **publicly known test-only private keys** encrypted with the public passphrase `test-only-passphrase`. These are intentionally committed for interoperability tests. Never use them as real identities. Regenerate them with `cd client && node scripts/generate-fixtures.mjs`.

## Serving the built client

```sh
make build-client
make server
```

Phoenix serves the build at `/`, with the API and WebSockets on the same origin. With Phoenix running, `cd client && npm run test:built` checks the built client, CSP, worker, registration and login against port 4000. For a production release, build/copy the client **before** `MIX_ENV=prod mix release`; configure `DATABASE_URL`, `SECRET_KEY_BASE`, `PHX_HOST`, and `PHX_SERVER=true`. Run `MIX_ENV=prod mix ecto.migrate` with the same database configuration. Terminate TLS at a trusted reverse proxy and restrict direct access to the application port. GnuPG must also be installed on the runtime host. Verify database TLS settings for your deployment.

This is an initial implementation, not an audited production messenger. Read [the security model](docs/security.md) and [the protocol](docs/protocol.md) before extending or deploying it.
