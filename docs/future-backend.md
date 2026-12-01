# Backend and deployment notes

## Intended stack

The customer authentication, cart, and order flow now uses these layers:

```text
HTML/CSS/JavaScript
  → Express API
  → PostgreSQL
```

## Likely core entities

User, Role, CustomerProfile, EmployeeProfile, DeliveryPartner, Restaurant, RestaurantStaff, Category, FoodItem, FoodVariant, Cart, CartItem, Order, OrderItem, Payment, Address, Delivery, Review, Wishlist, Coupon, Offer, Notification, SupportTicket, and AuditLog.

## Migration order

1. Keep the design system and page information architecture intact.
2. Add server APIs and database migrations for new application features.
3. Add email verification, password recovery, and user account management before enabling public account signup.
4. Add restaurant fulfilment and order status updates before promising delivery tracking.
5. Integrate a payment provider only through its hosted/tokenized checkout and server-side webhook flow.

## Important safeguards

- UI visibility is not authorization; backend permissions must be enforced per role.
- Payment collection and personal data must never rely on browser storage or client-side checks in production.
- Run migrations as a release step, keep database backups, and configure TLS and secrets in the hosting environment.
- Put business rules in services, not controllers or page components.
- Keep database access in repositories so the UI and services remain testable.

