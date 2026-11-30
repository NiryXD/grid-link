# Messenger protocol v1

## Identity and profiles

Identity is the uppercase full 40-hex fingerprint of a version-4 RSA-4096 OpenPGP primary key. The client creates an encryption subkey along with the signing identity. Mutable names are application profile fields, rather than changing OpenPGP user IDs. OpenPGP.js generates and signs; GnuPG independently verifies server-facing signatures.

`POST /api/profiles` registers `{public_key, document, signature}`. `PUT /api/profile` updates the authenticated identity. The profile `document` is an exact UTF-8 JSON string:

```json
{
  "type": "messenger.profile",
  "version": 1,
  "identityFingerprint": "FULL_UPPERCASE_FINGERPRINT",
  "revision": 1,
  "previousProfileHash": null,
  "username": null,
  "displayName": null,
  "status": null,
  "avatar": null
}
```

The client serializes objects by recursively sorting keys in ascending order, retaining array order, and JSON-encoding primitive values. Protocol numeric fields are bounded integers. Signatures always cover the exact transmitted document bytes; the server never parses and reserializes a document for verification. Other implementations should sign canonical output but must verify the exact original bytes.

The signature is an ASCII-armored detached OpenPGP signature. `previousProfileHash` is the lowercase SHA-256 of the previous exact document bytes; updates increment revision by one. `avatar` is null or a signed embedded PNG/JPEG/WebP base64 data URL, limited to 350,000 bytes. The UI accepts image files up to 250 KB. Username, display name, status, and custom avatar may all be null. Non-null usernames are unique, lowercase `[a-z0-9_]{3,24}`; display names are up to 64 characters and statuses up to 160. Null avatars render as mirrored procedural identicons derived from the full authenticated key fingerprint; no image blob is needed for default identities. Registration requires only the public key and its signed bare profile, with no personal fields or server password.

`GET /api/profiles/:fingerprint` and `GET /api/profiles/by-username/:username` return `{fingerprint, public_key, document, signature}`. Clients verify key fingerprints, signatures, schemas and remembered revisions before accepting changes. The directory stores the current profile, not a complete revision log.

`GET /api/profiles/search?q=...` returns up to 20 signed profiles matching usernames or display names case-insensitively. A leading `@` limits matching to usernames. Display names are not unique; each result remains a separate cryptographic identity. The directory keeps a searchable display-name projection alongside each signed document, updating both in the same transaction. Clients verify each result's signature, saved revision checkpoints, and actual signed name match before displaying it. Raw identity fingerprints are not treated as search terms for direct identity lookup; shared contact links resolve identities internally.

## Sessions

1. `POST /api/auth/challenge` with `{fingerprint}` returns `{id, document}`. The document binds `type=messenger.auth`, `version=1`, fingerprint, nonce and a five-minute expiry.
2. The client validates the challenge context and signs its exact bytes.
3. `POST /api/auth/session` with `{id, signature}` consumes the challenge once and verifies against the registered key. It returns a one-hour Phoenix bearer token.
4. Private requests carry `Authorization: Bearer ...`. Socket connections pass the token in connection parameters. Only `mailbox:<own fingerprint>` can be joined. Channel token validity is checked before notifications and periodically while connected.

## Messages and sync

The client signs the following canonical JSON, then OpenPGP encrypts it to both sender and recipient encryption keys:

```json
{
  "type": "messenger.message",
  "version": 1,
  "messageId": "a-random-uuid",
  "conversationId": "SORTED_FINGERPRINT_1:SORTED_FINGERPRINT_2",
  "sender": "SENDER_FINGERPRINT",
  "recipient": "RECIPIENT_FINGERPRINT",
  "createdAt": "2026-11-23T12:00:00.000Z",
  "body": "Hello"
}
```

`POST /api/messages` accepts `{recipient, message_id, ciphertext}` with the sender determined from the session. The server accepts the write only after committing the message and an outbox record. `(sender, message_id)` is unique. Retrying the exact envelope returns the original cursor; reusing its ID with different ciphertext or recipient fails.

`GET /api/messages?after=0` returns up to 100 `{cursor, sender, recipient, message_id, ciphertext}` records plus `next_cursor` and `has_more`. Cursors are decimal strings to avoid JavaScript integer precision loss. Only messages where the authenticated identity is sender or recipient are returned. Per-participant transaction locks precede sequence allocation so an uncommitted write cannot later appear below a cursor already consumed by that mailbox.

An outbox worker uses PostgreSQL row locks, broadcasts a `sync` hint over each participant's Phoenix channel, and deletes outbox records in the transaction. Notification hints can repeat, and PubSub is not an acknowledged delivery mechanism. Persistent history, cursor sync on reconnect, and periodic polling repair missed hints. Delivery does not delete history.

Clients verify every record's inner signature and context. Valid records and the transport cursor are committed atomically to IndexedDB; rejected ciphertext is stored separately with its verification error. Plaintext is not persisted. Duplicate valid message IDs are deduplicated within the sender namespace. Signed timestamps are for display; storage cursor order determines the current display order. There are no read receipts or trusted server timestamps in the UI.

## Contact sharing

A contact link is the current server origin followed by `/?contact=FULL_UPPERCASE_FINGERPRINT`. The client generates a QR code with exactly the same URL and can copy the link to the clipboard. No private information is placed in the link.

Opening the link retains the target through account creation, import or unlock. The client fetches and verifies the target's signed profile, checks that its fingerprint matches the link, and asks the user to start the conversation before adding an unknown contact. Known contacts reopen their conversation. Links do not send messages or mark identities as verified automatically. Username/display-name search and pasted contact links verify signed profiles before adding contacts. The profile displays the first and last eight hexadecimal characters of the public-key fingerprint in lowercase and can copy the full armored public key. The same abbreviated fingerprint labels contacts without usernames. Links to another origin are rejected instead of forwarding credentials or fetching another server's API.

## Backup

Export is `{document, signature}`, where the signed canonical document contains `type=messenger.backup`, `version=1`, the `vault` optionally encrypted with a user-chosen export password, and signed contact profiles with local verification decisions. The browser device unlock secret is excluded. Raw armored private-key exports are also supported, optionally encrypted with a chosen export password. There are no password length or complexity rules; an empty password exports an unencrypted private key. Import verifies the backup signature, checks profile signatures, unlocks the private key if encrypted and compares fingerprints before replacing local storage. Armored private-key imports derive the public key, verify that it is an RSA-4096 key with signing/encryption capability, and restore an existing identity or register a new bare one. Imports are re-encrypted with a fresh browser device secret. History is fetched from the server after authentication.

## Grid Link

A message `body` beginning with `gridlink1:` carries a Grid Link handshake or sealed message. See [gridlink.md](gridlink.md). Clients without Grid Link display such bodies as text.

See [security.md](security.md) for freshness, first-contact, multi-device and key-lifecycle limits.
