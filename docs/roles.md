# Roles and access areas

## Public visitor

Can browse the landing page, restaurants, restaurant details, menus, food details, offers, help, and authentication screens. Adding food to the cart requires customer sign-in.

## Customer

Owns personal commerce activity: restaurant discovery, cart, checkout, orders, tracking, addresses, wishlist, reviews, notifications, support, and profile.

## Restaurant employee

Works only with the assigned restaurant: restaurant details, categories, food items, availability, incoming orders, inventory, offers, customers, reviews, analytics, notifications, and settings.

## Delivery partner

Sees available and assigned deliveries, pickup instructions, delivery progress, completed/failed jobs, earnings, history, notifications, and profile details. The delivery interface prioritizes mobile layouts.

## Root admin

Has platform-wide management screens for users, restaurants, categories, food, orders, payments, deliveries, coupons, reviews, reports, support, audit logs, analytics, notifications, and settings.

## Customer authentication

Customer pages are gated by the Express session and customer APIs verify the server-side session on every request. Other role pages remain informational placeholders; this change does not implement employee, delivery, or admin accounts or permissions.

