# Docs

- `adr/`: decisions, numbered
- `spikes/`: finished investigations
- `waves/`: wave manifests, stop reports and retros

## Known gaps

Checked against the code on 2026-12-27.

- The backend tests bypass staff login. None of them exercises a token or the rate limit.
- Every backend test replaces both databases with mocks, so CI never runs a real query.
- The front-end tests (`npm test`) cover only the lists that show the first few items. The front end has no linter.
- Nothing measures whether the AI classifies comments correctly, in English or any other language.
- The rate limit is kept in memory, per server process.
