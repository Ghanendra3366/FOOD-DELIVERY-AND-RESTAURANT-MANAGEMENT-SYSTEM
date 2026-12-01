# Customer accounts

The built-in demo accounts and shared `demo123` password have been removed. There is no default customer or administrator password.

Run the application with the setup steps in [README.md](../README.md), open `pages/public/register.html`, and create a customer account. Use that email and password on the login page.

Passwords are hashed with bcrypt before being saved in PostgreSQL. Login sessions use server-side PostgreSQL storage, an `HttpOnly` cookie, CSRF tokens, and server-side authorization. Old browser demo passwords, carts, and orders are cleared by the browser UI; they are not imported.

For production, use HTTPS and a strong secret in the hosting environment. This app supports cash on delivery only; it does not process card, UPI, or online payments.
