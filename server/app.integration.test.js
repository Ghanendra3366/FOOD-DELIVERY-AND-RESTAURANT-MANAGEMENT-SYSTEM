"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const bcrypt = require("bcryptjs");
const test = require("node:test");
const { readConfig } = require("./config");
const { createPool } = require("./db");
const { createApp } = require("./app");

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test("customer account, session, cart, checkout, and orders persist securely in PostgreSQL", {
  skip: !testDatabaseUrl && "Set TEST_DATABASE_URL to a migrated, isolated test database."
}, async () => {
  const config = readConfig({
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: testDatabaseUrl,
    SESSION_SECRET: process.env.TEST_SESSION_SECRET || randomUUID() + randomUUID(),
    SESSION_COOKIE_SECURE: "false",
    APP_ORIGIN: ""
  });
  const pool = createPool(config);
  const server = createApp({ pool, config }).listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const baseUrl = "http://127.0.0.1:" + server.address().port;
  const testTag = randomUUID();
  const customer = {
    name: "Integration Customer",
    email: "customer-" + testTag + "@example.test",
    password: "A-strong-integration-password",
    phone: "+91 90000 00000"
  };
  const otherCustomer = {
    name: "Other Customer",
    email: "other-" + testTag + "@example.test",
    password: "Another-strong-password-2026",
    phone: "+91 90000 00001"
  };
  const staffAccounts = ["admin", "employee", "delivery"].map(role => ({
    role,
    name: "Integration " + role,
    email: role + "-" + testTag + "@example.test",
    password: "A-strong-staff-password-for-" + role
  }));

  function makeClient() {
    let cookie = "";
    let csrfToken = "";
    async function request(url, options = {}) {
      const headers = new Headers(options.headers || {});
      headers.set("Accept", "application/json");
      if (cookie) headers.set("Cookie", cookie);
      if (options.body !== undefined) headers.set("Content-Type", "application/json");
      const response = await fetch(baseUrl + url, {
        ...options,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        redirect: "manual"
      });
      const cookies = response.headers.getSetCookie
        ? response.headers.getSetCookie()
        : [response.headers.get("set-cookie")].filter(Boolean);
      cookies.forEach(value => {
        cookie = value.split(";", 1)[0];
      });
      const contentType = response.headers.get("content-type") || "";
      const body = contentType.includes("application/json") ? await response.json() : null;
      return { response, body, setCookies: cookies };
    }
    return {
      request,
      async csrf() {
        const result = await request("/api/csrf-token");
        assert.equal(result.response.status, 200);
        csrfToken = result.body.token;
      },
      async mutate(url, method, body, token = csrfToken) {
        return request(url, {
          method,
          headers: { "X-CSRF-Token": token },
          body
        });
      }
    };
  }

  try {
    const anonymous = makeClient();
    const redirect = await anonymous.request("/pages/customer/cart.html");
    assert.equal(redirect.response.status, 302);
    assert.match(redirect.response.headers.get("location"), /requiredRole=customer/);
    for (const role of ["admin", "employee", "delivery"]) {
      const protectedPage = await anonymous.request("/pages/" + role + "/dashboard.html");
      assert.equal(protectedPage.response.status, 302);
      assert.match(protectedPage.response.headers.get("location"), new RegExp("requiredRole=" + role));
    }
    for (const privatePath of ["/package.json", "/README.md", "/server/app.js", "/database/migrations/001_customer_ordering.sql"]) {
      assert.equal((await anonymous.request(privatePath)).response.status, 404, privatePath);
    }

    await anonymous.csrf();
    const catalog = await anonymous.request("/api/food-items");
    const serverProduct = catalog.body.items.find(item => item.id === "butter-chicken");
    assert.ok(serverProduct);
    assert.equal(serverProduct.pricePaise, 34900);
    assert.equal(serverProduct.category, "Indian");
    assert.ok(catalog.body.items.some(item => item.name === "Veg Hakka Noodles"));
    const searchRedirect = await anonymous.request("/pages/customer/search.html?category=Biryani");
    assert.equal(searchRedirect.response.status, 302);
    assert.match(
      searchRedirect.response.headers.get("location"),
      /\/pages\/public\/search\.html\?category=Biryani/
    );
    const registered = await anonymous.mutate("/api/auth/register", "POST", customer);
    assert.equal(registered.response.status, 201, JSON.stringify(registered.body));
    assert.equal(registered.body.user.role, "customer");
    assert.equal(Object.hasOwn(registered.body.user, "password"), false);
    assert.match(registered.setCookies.join("; "), /HttpOnly/i);
    assert.match(registered.setCookies.join("; "), /SameSite=Lax/i);
    const customerSearch = await anonymous.request("/pages/customer/search.html?query=biryani");
    assert.equal(customerSearch.response.status, 302);
    assert.match(customerSearch.response.headers.get("location"), /\/pages\/public\/search\.html\?query=biryani/);
    assert.equal((await anonymous.request("/api/session")).body.user.email, customer.email);
    const persistedHash = await pool.query("SELECT password_hash FROM users WHERE email = $1", [customer.email]);
    assert.notEqual(persistedHash.rows[0].password_hash, customer.password);
    assert.match(persistedHash.rows[0].password_hash, /^\$2[aby]\$12\$/);

    const wrongCsrf = await anonymous.mutate(
      "/api/cart/items",
      "POST",
      { productId: "butter-chicken" },
      "incorrect-token"
    );
    assert.equal(wrongCsrf.response.status, 403);
    await anonymous.csrf();
    const added = await anonymous.mutate("/api/cart/items", "POST", {
      productId: "butter-chicken",
      price: 1
    });
    assert.equal(added.response.status, 200);
    assert.equal(added.body.items[0].pricePaise, 34900);
    const privatePage = await anonymous.request("/pages/customer/cart.html");
    assert.equal(privatePage.response.status, 200);
    assert.match(privatePage.response.headers.get("cache-control"), /private, no-store/);

    const anotherRestaurant = await anonymous.mutate("/api/cart/items", "POST", {
      productId: "margherita-pizza"
    });
    assert.equal(anotherRestaurant.response.status, 409);

    const quantity = await anonymous.mutate("/api/cart/items/butter-chicken", "PATCH", { quantity: 2 });
    assert.equal(quantity.body.totals.totalPaise, 70940);
    const placed = await anonymous.mutate("/api/orders", "POST", {
      address: "12 Market Road, Demo City",
      phone: "+91 90000 00000",
      paymentMethod: "cod"
    });
    assert.equal(placed.response.status, 201, JSON.stringify(placed.body));
    assert.equal(placed.body.order.items[0].quantity, 2);
    assert.equal(placed.body.order.totals.totalPaise, 70940);
    assert.equal((await anonymous.request("/api/cart")).body.items.length, 0);

    await anonymous.csrf();
    const invalidLogin = await anonymous.mutate("/api/auth/login", "POST", {
      email: customer.email,
      password: "wrong-password",
      role: "customer"
    });
    assert.equal(invalidLogin.response.status, 401);
    const wrongRoleLogin = await anonymous.mutate("/api/auth/login", "POST", {
      email: customer.email,
      password: customer.password,
      role: "admin"
    });
    assert.equal(wrongRoleLogin.response.status, 401);
    const login = await anonymous.mutate("/api/auth/login", "POST", {
      email: customer.email,
      password: customer.password,
      role: "customer"
    });
    assert.equal(login.response.status, 200);
    assert.equal(login.body.user.role, "customer");
    await anonymous.csrf();

    const orders = await anonymous.request("/api/orders");
    assert.equal(orders.body.orders.length, 1);
    const orderId = placed.body.order.id;
    const trackedOrder = await anonymous.request("/api/orders/" + orderId);
    assert.equal(trackedOrder.body.order.id, orderId);
    assert.equal(trackedOrder.body.order.status, "confirmed");
    const notifications = await anonymous.request("/api/notifications");
    assert.equal(notifications.body.notifications[0].orderId, orderId);
    assert.equal((await anonymous.mutate(
      "/api/notifications/" + notifications.body.notifications[0].id + "/read",
      "POST",
      {}
    )).response.status, 204);
    assert.equal((await anonymous.mutate("/api/notifications/read-all", "POST", {})).response.status, 204);

    const profile = await anonymous.request("/api/profile");
    assert.equal(profile.body.profile.email, customer.email);
    const updatedProfile = await anonymous.mutate("/api/profile", "PATCH", {
      name: "Updated Integration Customer",
      email: customer.email,
      phone: "+91 90000 00002"
    });
    assert.equal(updatedProfile.response.status, 200);
    assert.equal((await anonymous.request("/api/profile")).body.profile.phone, "+91 90000 00002");

    const savedAddress = await anonymous.mutate("/api/addresses", "POST", {
      label: "Home",
      recipient: customer.name,
      address: "12 Market Road, Demo City",
      phone: customer.phone,
      city: "Demo City",
      postalCode: "560001",
      type: "Home",
      isDefault: true
    });
    assert.equal(savedAddress.response.status, 201);
    const addressId = savedAddress.body.address.id;
    assert.equal((await anonymous.request("/api/addresses")).body.addresses[0].isDefault, true);

    const wishlist = await anonymous.mutate("/api/wishlist", "POST", { productId: "veg-biryani" });
    assert.equal(wishlist.response.status, 201);
    assert.equal((await anonymous.request("/api/wishlist")).body.items[0].id, "veg-biryani");

    const unpurchasedReview = await anonymous.mutate("/api/reviews", "POST", {
      productId: "veg-biryani",
      rating: 5,
      body: "A review without a purchase"
    });
    assert.equal(unpurchasedReview.response.status, 403);
    const review = await anonymous.mutate("/api/reviews", "POST", {
      productId: "butter-chicken",
      rating: 5,
      body: "Fresh food and good portion."
    });
    assert.equal(review.response.status, 201);
    assert.equal((await anonymous.request("/api/reviews")).body.reviews[0].rating, 5);

    assert.ok((await anonymous.request("/api/offers")).body.offers.length >= 3);
    await anonymous.mutate("/api/cart/items", "POST", { productId: "butter-chicken" });
    const appliedOffer = await anonymous.mutate("/api/cart/offer", "POST", { code: "SPICE20" });
    assert.equal(appliedOffer.body.offer.code, "SPICE20");
    assert.equal(appliedOffer.body.totals.discountPaise, 6980);
    const removedOffer = await anonymous.mutate("/api/cart/offer", "DELETE");
    assert.equal(removedOffer.body.offer, null);
    await anonymous.mutate("/api/cart/items", "POST", { productId: "butter-chicken" });
    await anonymous.mutate("/api/cart/offer", "POST", { code: "SPICE20" });
    const promotionalOrder = await anonymous.mutate("/api/orders", "POST", {
      address: "12 Market Road, Demo City",
      phone: "+91 90000 00000",
      paymentMethod: "cod"
    });
    assert.equal(promotionalOrder.response.status, 201);
    assert.equal(promotionalOrder.body.order.offerCode, "SPICE20");
    assert.equal(promotionalOrder.body.order.totals.discountPaise, 18960);
    assert.equal(
      (await anonymous.request("/api/orders/" + promotionalOrder.body.order.id)).body.order.offerCode,
      "SPICE20"
    );
    const support = await anonymous.mutate("/api/support/tickets", "POST", {
      category: "Order",
      orderId,
      message: "Please confirm the expected delivery time for this order."
    });
    assert.equal(support.response.status, 201);
    assert.equal((await anonymous.request("/api/support/tickets")).body.tickets[0].status, "open");

    for (const staff of staffAccounts) {
      const passwordHash = await bcrypt.hash(staff.password, 4);
      await pool.query(
        "INSERT INTO users (name, email, password_hash, phone, role) VALUES ($1, $2, $3, $4, $5)",
        [staff.name, staff.email, passwordHash, "+91 90000 00010", staff.role]
      );
      const staffClient = makeClient();
      await staffClient.csrf();
      const wrongRole = await staffClient.mutate("/api/auth/login", "POST", {
        email: staff.email,
        password: staff.password,
        role: "customer"
      });
      assert.equal(wrongRole.response.status, 401, staff.role);
      await staffClient.csrf();
      const staffLogin = await staffClient.mutate("/api/auth/login", "POST", {
        email: staff.email,
        password: staff.password,
        role: staff.role
      });
      assert.equal(staffLogin.response.status, 200, staff.role);
      assert.equal(staffLogin.body.user.role, staff.role);
      assert.equal((await staffClient.request("/pages/" + staff.role + "/dashboard.html")).response.status, 200);
      assert.equal((await staffClient.request("/api/cart")).response.status, 401);
      const customerPage = await staffClient.request("/pages/customer/cart.html");
      assert.equal(customerPage.response.status, 302);
      assert.match(customerPage.response.headers.get("location"), new RegExp("/pages/" + staff.role + "/dashboard"));
      await staffClient.csrf();
      assert.equal((await staffClient.mutate("/api/auth/logout", "POST")).response.status, 204);
      assert.equal((await staffClient.request("/pages/" + staff.role + "/dashboard.html")).response.status, 302);
    }

    const anotherSession = makeClient();
    await anotherSession.csrf();
    const secondRegistration = await anotherSession.mutate("/api/auth/register", "POST", otherCustomer);
    assert.equal(secondRegistration.response.status, 201);
    await anotherSession.csrf();
    assert.equal((await anotherSession.request("/api/orders")).body.orders.length, 0);
    assert.equal((await anotherSession.request("/api/orders/" + orderId)).response.status, 404);
    assert.equal((await anotherSession.request("/api/cart")).body.items.length, 0);
    assert.equal((await anotherSession.request("/api/addresses")).body.addresses.length, 0);
    assert.equal((await anotherSession.mutate("/api/addresses/" + addressId, "DELETE", {})).response.status, 404);
    assert.equal((await anotherSession.mutate("/api/wishlist/veg-biryani", "DELETE", {})).response.status, 404);
    assert.equal((await anotherSession.request("/api/support/tickets")).body.tickets.length, 0);
    assert.equal((await anotherSession.mutate("/api/support/tickets", "POST", {
      category: "Order",
      orderId,
      message: "I do not own this order and should not be able to access it."
    })).response.status, 404);
    await anonymous.mutate("/api/wishlist/veg-biryani", "DELETE", {});
    await anonymous.mutate("/api/reviews/butter-chicken", "DELETE", {});
    await anonymous.mutate("/api/addresses/" + addressId, "DELETE", {});
    const invalidPasswordChange = await anonymous.mutate("/api/profile/password", "POST", {
      currentPassword: "wrong-current-password",
      newPassword: "Another-strong-password-2026"
    });
    assert.equal(invalidPasswordChange.response.status, 400);
    const changedPassword = await anonymous.mutate("/api/profile/password", "POST", {
      currentPassword: customer.password,
      newPassword: "Another-strong-password-2026"
    });
    assert.equal(changedPassword.response.status, 204);
    const restoredPassword = await anonymous.mutate("/api/profile/password", "POST", {
      currentPassword: "Another-strong-password-2026",
      newPassword: customer.password
    });
    assert.equal(restoredPassword.response.status, 204);

    await anotherSession.csrf();
    const logout = await anotherSession.mutate("/api/auth/logout", "POST");
    assert.equal(logout.response.status, 204);
    assert.equal((await anotherSession.request("/api/cart")).response.status, 401);

    await anonymous.csrf();
    const customerLogout = await anonymous.mutate("/api/auth/logout", "POST");
    assert.equal(customerLogout.response.status, 204);
    assert.equal((await anonymous.request("/api/cart")).response.status, 401);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await pool.query(
      "DELETE FROM user_sessions WHERE sess->'user'->>'email' = ANY($1::text[])",
      [[customer.email, otherCustomer.email]]
    );
    await pool.query(
      `DELETE FROM orders WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1::varchar[]))`,
      [[customer.email, otherCustomer.email]]
    );
    const allEmails = [customer.email, otherCustomer.email, ...staffAccounts.map(account => account.email)];
    await pool.query("DELETE FROM user_sessions WHERE sess->'user'->>'email' = ANY($1::text[])", [allEmails]);
    await pool.query("DELETE FROM users WHERE email = ANY($1::varchar[])", [allEmails]);
    await pool.end();
  }
});
