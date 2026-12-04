# Definition of Done — RailExpress

A feature or milestone is **Done** only when every item below is satisfied:

1. **Specification Alignment:** Behavior matches `docs/product/REQUIREMENTS.md` and `docs/architecture/` contracts (no invented rules, all cutoffs/fares enforced server-side).
2. **Access Control & Validation:** Every new route enforces Zod validation, authentication/verification guards, role checks (`ADMIN`), and resource ownership checks where applicable.
3. **Concurrency & State Integrity:** Any seat-inventory or payment mutation is atomic/transactional and handles failure, timeout, and expiry cleanly.
4. **Automated Tests Passing:** Unit, integration, and (where relevant) concurrency tests added and passing via `pnpm test`.
5. **Quality Gates Green:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` all pass with zero errors in every modified package (`server/` and/or `client/`).
6. **Documentation Updated:** `docs/project/STATUS.md` reflects the new state, and `docs/architecture/` or `README.md` are updated if contracts, schemas, or env vars changed.
7. **Clean Git Commit:** Changes committed on `main` using a concise Conventional Commit message once verification passes.
