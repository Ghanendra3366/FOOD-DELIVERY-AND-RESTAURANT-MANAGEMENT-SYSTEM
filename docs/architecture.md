# Architecture

## Current phase: static UI with local demo behavior

THE MARKETS uses HTML and CSS for its pages and includes a small browser-side JavaScript layer for the lead's local demo flow: authentication, role routing, cart, and order history. It makes no network requests; accounts, sessions, carts, and orders are stored as browser JSON. These interactions are for learning and demonstration, not production security.

The inherited prototype remains under the existing root `index.html`, `pages/`, and `css/style.css` paths until its replacement is ready. This prevents the active prototype from breaking during the migration.

## Target static structure

```text
THE-MARKETS/
├── index.html
├── README.md
├── .gitignore
├── assets/
│   ├── images/
│   │   ├── logo/
│   │   ├── restaurants/
│   │   ├── food/
│   │   ├── categories/
│   │   ├── offers/
│   │   ├── users/
│   │   └── placeholders/
│   └── icons/
├── css/
│   ├── variables.css
│   ├── reset.css
│   ├── base.css
│   ├── typography.css
│   ├── layout.css
│   ├── components.css
│   ├── forms.css
│   ├── tables.css
│   ├── utilities.css
│   ├── responsive.css
│   └── main.css
├── pages/
│   ├── public/
│   ├── customer/
│   ├── employee/
│   ├── delivery/
│   └── admin/
└── docs/
```

`main.css` will be the single stylesheet referenced by pages and will import the modular CSS files in a predictable order. The existing `css/style.css` is legacy source and will be retired only after all migrated pages have been verified.

## UI component boundaries

Each page should be assembled from reusable visual patterns rather than page-specific markup:

- Public: site header, footer, search box, category card, restaurant card, food card, offer card.
- Customer: dashboard shell, sidebar item, order card, cart item, price summary, address card, tracking timeline.
- Employee and admin: dashboard shell, statistic card, filter bar, data table, status badge, empty state.
- Delivery: mobile-safe task card, route/status timeline, earnings card, delivery history row.

Classes follow kebab-case, with component children such as `.restaurant-card__image` and `.restaurant-card__content`.

## Future full-stack boundary

The UI will later be replaced or progressively rebuilt as reusable React/Next.js components. The local demo should remain limited to the browser and the project's HTML/CSS/JavaScript curriculum. Do not treat its client-side permission checks as real authorization. Later, replace its local storage and authentication with server-side validation and persistence.

```text
UI → API → Controller → Service → Repository → Database
```

See [future-backend.md](future-backend.md) for the migration plan.

