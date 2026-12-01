## User Input

> Implement the user's approved, bounded customer-only modernization in workspace `C:\Users\tiwar\Downloads\THE-MARKETS-FIXED-MASTER\THE-MARKETS`: preserve the existing HTML/CSS/vanilla JS UI; replace browser localStorage password/session/order logic with secure Node.js/Express + PostgreSQL server-side registration/login/logout, customer authentication/authorization, dashboard, cart, COD checkout, and order history/details; add schema/migrations, safe environment configuration, local setup docs, and focused tests. Do not expand to employee/admin/delivery, React, cloud deployment, or real payment gateway. Inspect the existing work/current files, execute edits and tests, remove demo plaintext password login if it cannot be preserved safely, and document PostgreSQL/runtime/environment prerequisites and any blockers. No assessment or planning phase; do not ask the user for confirmation. Stop after implementing and validating only this customer scope. Workspace is non-git, so do not assume git operations.

**Project started**: 2026-11-22T16:23:49Z

## Tasks

### Phase: Architecture & Environment
- ⏳ t1 [architect] Analyze current customer architecture and migration constraints
- ⏳ t2 [devops] Prepare Node.js and PostgreSQL local runtime prerequisites

### Phase: Data Design
- ⏳ t3 [dba] Model customer auth, cart, and order schema with migration strategy [deps: t1]

### Phase: Implementation
- ⏳ t4 [backend] Implement customer Express API and PostgreSQL-backed auth, cart, checkout, and order flows [deps: t2, t3]

### Phase: UI Integration & Dependency Security
- ⏳ t5 [frontend] Connect existing customer HTML/JavaScript pages to server APIs and remove browser password/session/order persistence [deps: t2, t4]
- ⏳ t6 [backend] Scan and remediate dependency vulnerabilities via skill(cve-remediation) [deps: t4]

### Phase: Smoke & Security Review
- ⏳ t7 [architect] Smoke-test application build and startup [deps: t5, t6]
- ⏳ t8 [security] Audit customer authentication, authorization, secrets, and data handling [deps: t5, t6]

### Phase: Runtime Validation
- ⏳ t9 [tester] Validate focused customer registration, login/logout, cart, COD checkout, and order history flows [deps: t7, t8]
