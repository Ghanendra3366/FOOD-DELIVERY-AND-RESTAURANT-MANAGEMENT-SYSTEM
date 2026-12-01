# THE MARKETS — Customer Application QA Report

## Scope
Checks cover the production-style customer login, cart, checkout, and order history flow.

## Verified
- Run `npm test` for validation/configuration checks.
- Run `npm run test:integration` against a separate migrated PostgreSQL test database for registration, CSRF, cart, COD checkout, order ownership/history, and logout.
- Run `npm run db:migrate` against the configured PostgreSQL database before starting the app.
- Confirm HTTPS, cookie security, session secret, rate limits, and database ownership in the target environment.

## Responsive test targets
320px, 375px, 425px, 480px, 768px, 1024px, 1280px, 1440px.

## Known prototype limitations
- Email verification and password recovery are not implemented.
- Only cash on delivery is available; there is no payment gateway.
- Restaurant fulfilment, delivery updates, and real-time GPS/maps are not integrated.
- Production hosting, TLS termination, and database backup/restore must be configured by the operator.

## Not covered
Live PostgreSQL end-to-end testing, production HTTPS deployment, full-page accessibility/responsive testing, and other role workflows must be completed before public launch.
