# Phoenix backend

See the [project README](../README.md) for prerequisites, setup, tests, and deployment configuration.

- `mix setup` creates/migrates the development database.
- `mix phx.server` runs the API and WebSocket endpoint on port 4000.
- `mix precommit` compiles with warnings as errors, formats, and runs the server tests.

OpenPGP verification requires GnuPG on PATH. Test-only identities are in `test/fixtures`; never use these keys outside tests.
