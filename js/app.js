/* THE MARKETS customer interface. Authentication and order data come from the server. */
(function () {
  "use strict";

  let csrfToken = null;
  const ROLE_DESTINATIONS = {
    customer: new Set([
      "dashboard", "cart", "checkout", "orders", "order-details", "track-order",
      "profile", "addresses", "wishlist", "reviews", "offers", "notifications", "support",
      "categories", "restaurants", "food-details"
    ]),
    admin: new Set([
      "analytics", "audit-logs", "categories", "coupons", "customers", "dashboard", "deliveries",
      "delivery-partners", "employees", "food-items", "notifications", "offers", "order-details",
      "orders", "payments", "profile", "reports", "restaurant-details", "restaurants", "reviews",
      "support", "support-details", "system-settings", "users"
    ]),
    employee: new Set([
      "add-food", "analytics", "availability", "categories", "customers", "dashboard", "edit-food",
      "food-items", "inventory", "menu", "notifications", "offers", "order-details", "orders",
      "profile", "restaurant", "reviews", "settings"
    ]),
    delivery: new Set([
      "assigned-orders", "available-deliveries", "completed", "dashboard", "delivery-progress",
      "earnings", "failed", "history", "notifications", "order-details", "pickup", "profile",
      "settings", "support"
    ])
  };
  if (/^\/pages\/customer\//.test(window.location.pathname)) {
    const customerContent = document.querySelector(".dashboard-content");
    if (customerContent) {
      customerContent.classList.add("is-loading");
      customerContent.setAttribute("aria-busy", "true");
    }
  }

  class ApiError extends Error {
    constructor(status, message, fields) {
      super(message);
      this.status = status;
      this.fields = fields;
    }
  }

  function showMessage(message, type) {
    let box = document.querySelector(".js-app-message");
    if (!box) {
      box = document.createElement("div");
      box.className = "app-message js-app-message";
      box.setAttribute("role", "status");
      document.body.appendChild(box);
    }
    box.textContent = message;
    box.dataset.type = type || "info";
    box.classList.add("is-visible");
    window.setTimeout(() => box.classList.remove("is-visible"), 4000);
  }

  function finishCustomerPageLoading() {
    const content = document.querySelector(".dashboard-content.is-loading");
    if (!content) return;
    content.classList.remove("is-loading");
    content.removeAttribute("aria-busy");
  }

  function showFormError(error, message) {
    if (!error) {
      showMessage(message, "error");
      return;
    }
    error.textContent = message;
    error.hidden = false;
  }

  function hideFormError(error) {
    if (error) {
      error.textContent = "";
      error.hidden = true;
    }
  }

  function clearLegacyBrowserData() {
    try {
      ["theMarketsUsers", "theMarketsUser", "theMarketsRememberedUser", "theMarketsOrders", "theMarketsPendingCartItem"]
        .forEach(key => {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        });
      Object.keys(localStorage).filter(key => key.indexOf("theMarketsCart_") === 0)
        .forEach(key => localStorage.removeItem(key));
    } catch (error) {
      console.error("Could not remove old browser-only account data.", error);
    }
  }

  async function getCsrfToken() {
    if (csrfToken) return csrfToken;
    const response = await fetch("/api/csrf-token", { credentials: "same-origin", headers: { Accept: "application/json" } });
    const body = await readResponse(response);
    if (!response.ok) throw new ApiError(response.status, body.error || "Could not start a secure session.");
    csrfToken = body.token;
    return csrfToken;
  }

  async function readResponse(response) {
    if (response.status === 204) return null;
    const contentType = response.headers.get("content-type") || "";
    if (contentType.indexOf("application/json") === -1) {
      throw new ApiError(response.status, "The server returned an unexpected response. Please reload and try again.");
    }
    return response.json();
  }

  async function api(url, options) {
    const settings = options || {};
    const method = settings.method || "GET";
    const headers = Object.assign({ Accept: "application/json" }, settings.headers || {});
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      headers["Content-Type"] = "application/json";
      headers["X-CSRF-Token"] = await getCsrfToken();
    }
    let response;
    try {
      response = await fetch("/api" + url, {
        method,
        credentials: "same-origin",
        headers,
        body: settings.body === undefined ? undefined : JSON.stringify(settings.body)
      });
    } catch (_) {
      throw new ApiError(0, "Cannot connect to THE MARKETS server. Check that the local server is running.");
    }
    const body = await readResponse(response);
    if (!response.ok) throw new ApiError(response.status, body.error || "The request could not be completed.", body.fields);
    return body;
  }

  function money(paise) {
    return "₹" + (Number(paise || 0) / 100).toLocaleString("en-IN", {
      minimumFractionDigits: Number(paise || 0) % 100 ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  function setText(selector, value) {
    const element = document.querySelector(selector);
    if (element) element.textContent = value;
  }

  function updateUserUI(user) {
    document.querySelectorAll("[data-user-name]").forEach(element => {
      element.textContent = user ? user.name : "Guest";
    });
    document.querySelectorAll("[data-user-email]").forEach(element => {
      element.textContent = user ? user.email : "";
    });
    document.querySelectorAll("[data-user-role]").forEach(element => {
      element.textContent = user ? user.role : "guest";
    });
    document.querySelectorAll(".dashboard-topbar h1").forEach(heading => {
      const original = heading.dataset.originalTitle || heading.textContent;
      heading.dataset.originalTitle = original;
      if (user && /good (morning|afternoon|evening)/i.test(original)) {
        heading.textContent = original.split(",")[0] + ", " + user.name;
      }
    });
    document.querySelectorAll(".dashboard-topbar .btn--outline").forEach(link => {
      if (user) link.textContent = user.name.split(/\s+/)[0];
    });
    const publicHeaderActions = document.querySelector(".site-header .header-actions");
    if (user && publicHeaderActions) {
      const links = [...publicHeaderActions.querySelectorAll("a")];
      const accountLink = links.find(link => /login\.html(?:[?#].*)?$/.test(link.getAttribute("href") || ""));
      const logoutLink = links.find(link => /register\.html(?:[?#].*)?$/.test(link.getAttribute("href") || ""));
      const cartLink = links.find(link => /cart\.html(?:[?#].*)?$/.test(link.getAttribute("href") || ""));
      if (accountLink) {
        accountLink.href = "/pages/" + user.role + "/dashboard.html";
        accountLink.textContent = "My account";
        accountLink.className = "btn btn--ghost btn--sm";
      }
      if (logoutLink) {
        logoutLink.href = "/pages/public/login.html";
        logoutLink.textContent = "Log out";
        logoutLink.classList.add("js-logout");
      }
      if (cartLink && user.role !== "customer") cartLink.hidden = true;
    }
    document.querySelectorAll(".js-logout").forEach(link => {
      link.addEventListener("click", async event => {
        event.preventDefault();
        link.setAttribute("aria-disabled", "true");
        try {
          await api("/auth/logout", { method: "POST" });
          csrfToken = null;
          window.location.assign(link.href);
        } catch (error) {
          link.removeAttribute("aria-disabled");
          showMessage(error.message, "error");
        }
      }, { once: true });
    });
  }

  function updateCartLinks(quantity) {
    document.querySelectorAll("a[href]").forEach(link => {
      const href = link.getAttribute("href") || "";
      if (!link.classList.contains("js-add-to-cart")
        && /cart\.html(?:[?#].*)?$/.test(href)
        && /^\s*Cart(?:\s*(?:\(\d+\)|·\s*\d+))?\s*$/i.test(link.textContent)) {
        link.textContent = quantity ? "Cart (" + quantity + ")" : "Cart";
      }
    });
  }

  function syncFoodCatalog(items) {
    const buttons = [...document.querySelectorAll(".js-add-to-cart[data-product-id]")];
    if (!buttons.length) return;
    const products = new Map(items.map(item => [item.id, item]));
    buttons.forEach(button => {
      const item = products.get(button.dataset.productId);
      if (!item) {
        button.dataset.productAvailable = "false";
        button.setAttribute("aria-disabled", "true");
        button.textContent = "Unavailable";
        return;
      }
      button.dataset.productAvailable = "true";
      button.removeAttribute("aria-disabled");
      button.setAttribute("aria-label", "Add " + item.name + " to cart");
      const card = button.closest(".food-card");
      const price = card
        ? card.querySelector(".card__body > strong")
        : button.closest(".stack") && button.closest(".stack").querySelector(".split > strong.card-title");
      if (price) price.textContent = money(item.pricePaise);
    });
  }

  function filterCatalogItems(items, params) {
    const terms = (params.get("query") || "").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const category = (params.get("category") || "").toLocaleLowerCase();
    const restaurant = (params.get("restaurant") || "").toLocaleLowerCase();
    const price = params.get("price") || "";
    return items.filter(item => {
      const searchable = (item.name + " " + item.restaurant + " " + item.category).toLocaleLowerCase();
      if (!terms.every(term => searchable.includes(term))) return false;
      if (category && item.category.toLocaleLowerCase() !== category) return false;
      if (restaurant && item.restaurant.toLocaleLowerCase() !== restaurant) return false;
      const rupees = item.pricePaise / 100;
      if (price === "under-300" && rupees >= 300) return false;
      if (price === "300-500" && (rupees < 300 || rupees > 500)) return false;
      if (price === "over-500" && rupees <= 500) return false;
      return true;
    });
  }

  function populateSelect(select, placeholder, values, selectedValue) {
    const options = [new Option(placeholder, "")];
    values.forEach(value => options.push(new Option(value, value)));
    select.replaceChildren(...options);
    if (values.includes(selectedValue)) select.value = selectedValue;
  }

  function foodCard(item) {
    const card = document.createElement("article");
    card.className = "card food-card";
    const image = document.createElement("img");
    image.className = "card__image";
    image.src = item.image;
    image.alt = item.name;
    const body = document.createElement("div");
    body.className = "card__body stack";
    const name = document.createElement("h3");
    name.className = "card-title";
    name.textContent = item.name;
    const details = document.createElement("p");
    details.className = "muted";
    details.textContent = item.restaurant + " · " + item.category;
    const price = document.createElement("strong");
    price.textContent = money(item.pricePaise);
    body.append(name, details, price);
    const footer = document.createElement("div");
    footer.className = "card__footer";
    const button = document.createElement("button");
    button.className = "btn btn--primary btn--sm js-add-to-cart";
    button.type = "button";
    button.dataset.productId = item.id;
    button.textContent = "Add to cart";
    const wishlist = document.createElement("button");
    wishlist.className = "btn btn--outline btn--sm js-add-to-wishlist";
    wishlist.type = "button";
    wishlist.dataset.productId = item.id;
    wishlist.textContent = "♡ Save";
    footer.append(button, wishlist);
    card.append(image, body, footer);
    return card;
  }

  function restaurantCard(name, items) {
    const card = document.createElement("article");
    card.className = "card restaurant-card";
    const image = document.createElement("img");
    image.className = "card__image";
    image.src = items[0].image;
    image.alt = name;
    const body = document.createElement("div");
    body.className = "card__body stack";
    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = name;
    const categories = [...new Set(items.map(item => item.category))].join(" · ");
    const description = document.createElement("p");
    description.className = "muted";
    description.textContent = items.length + (items.length === 1 ? " menu item · " : " menu items · ") + categories;
    body.append(title, description);
    const footer = document.createElement("div");
    footer.className = "card__footer";
    const link = document.createElement("a");
    link.className = "btn btn--outline btn--sm";
    link.href = "/pages/public/search.html?restaurant=" + encodeURIComponent(name);
    link.textContent = "View menu";
    footer.appendChild(link);
    card.append(image, body, footer);
    return card;
  }

  function groupByRestaurant(items) {
    const groups = new Map();
    items.forEach(item => {
      if (!groups.has(item.restaurant)) groups.set(item.restaurant, []);
      groups.get(item.restaurant).push(item);
    });
    return groups;
  }

  function renderFoodSearch(items) {
    const form = document.querySelector("#food-search-form");
    if (!form) return;
    const params = new URLSearchParams(window.location.search);
    const query = form.querySelector('[name="query"]');
    const category = form.querySelector('[name="category"]');
    const restaurant = form.querySelector('[name="restaurant"]');
    const type = form.querySelector('[name="type"]');
    const categories = [...new Set(items.map(item => item.category))].sort();
    const restaurants = [...new Set(items.map(item => item.restaurant))].sort();
    query.value = params.get("query") || "";
    populateSelect(category, "All categories", categories, params.get("category") || "");
    populateSelect(restaurant, "All restaurants", restaurants, params.get("restaurant") || "");
    type.value = ["food", "restaurants"].includes(params.get("type")) ? params.get("type") : "all";
    const matchingItems = filterCatalogItems(items, params);
    const foodResults = document.querySelector("#search-food-results");
    const restaurantResults = document.querySelector("#search-restaurant-results");
    const foodSection = document.querySelector("#search-food-section");
    const restaurantSection = document.querySelector("#search-restaurants-section");
    const empty = document.querySelector("#food-search-empty");
    const summary = document.querySelector("#food-search-summary");
    const groups = groupByRestaurant(matchingItems);
    foodResults.replaceChildren(...matchingItems.map(foodCard));
    restaurantResults.replaceChildren(...[...groups].map(([name, products]) => restaurantCard(name, products)));
    setupCartButtons(foodResults);
    setupWishlistButtons(foodResults);
    foodSection.hidden = type.value === "restaurants";
    restaurantSection.hidden = type.value === "food";
    empty.hidden = matchingItems.length > 0;
    summary.textContent = "Showing " + matchingItems.length + " food item" + (matchingItems.length === 1 ? "" : "s")
      + " from " + groups.size + " restaurant" + (groups.size === 1 ? "" : "s") + ".";
  }

  function renderRestaurantList(items) {
    const input = document.querySelector("#restaurant-search, #customer-restaurant-search");
    if (!input) return;
    const form = input.form;
    const params = new URLSearchParams(window.location.search);
    const selects = [...form.querySelectorAll("select")];
    const category = selects[0] || document.createElement("select");
    const price = selects[1] || document.createElement("select");
    selects.slice(2).forEach(select => select.remove());
    if (!category.isConnected) form.insertBefore(category, form.querySelector('button[type="submit"]'));
    if (!price.isConnected) form.insertBefore(price, form.querySelector('button[type="submit"]'));
    input.name = "query";
    input.value = params.get("query") || "";
    form.action = "/pages/public/restaurants.html";
    form.method = "get";
    category.name = "category";
    category.setAttribute("aria-label", "Food category");
    price.name = "price";
    price.setAttribute("aria-label", "Price range");
    populateSelect(category, "All categories", [...new Set(items.map(item => item.category))].sort(), params.get("category") || "");
    populateSelect(price, "Any price", ["under-300", "300-500", "over-500"], params.get("price") || "");
    const priceLabels = { "under-300": "Under ₹300", "300-500": "₹300–₹500", "over-500": "Over ₹500" };
    [...price.options].forEach(option => {
      if (priceLabels[option.value]) option.textContent = priceLabels[option.value];
    });
    const matchingItems = filterCatalogItems(items, params);
    const section = form.closest("section");
    const grid = section && section.querySelector(".grid");
    const groups = groupByRestaurant(matchingItems);
    if (grid) grid.replaceChildren(...[...groups].map(([name, products]) => restaurantCard(name, products)));
    const count = section && section.querySelector("p.muted");
    if (count) count.textContent = "Showing " + groups.size + " restaurant" + (groups.size === 1 ? "" : "s") + " with available menu items.";
    const pagination = section && section.querySelector('nav[aria-label="Restaurant pagination"]');
    if (pagination) pagination.remove();
    const lead = document.querySelector(".page-hero .lead");
    if (lead) lead.textContent = "Browse restaurants with available menu items. Filter by dish, category, or price.";
  }

  function renderCategoryLinks(items) {
    const counts = new Map();
    items.forEach(item => counts.set(item.category, (counts.get(item.category) || 0) + 1));
    const cards = [...document.querySelectorAll(".category-card")];
    const container = cards.length ? cards[0].parentElement : null;
    const present = new Set(cards.map(card => {
      const heading = card.querySelector("h2, h3");
      return heading ? heading.textContent.trim() : "";
    }));
    const icons = {
      Beverages: "🥤",
      Biryani: "🥘",
      Burgers: "🍔",
      Chinese: "🥢",
      Desserts: "🍰",
      Healthy: "🥗",
      Indian: "🍛",
      Pizza: "🍕",
      Snacks: "🍟",
      "South Indian": "🥞"
    };
    if (container) {
      counts.forEach((count, category) => {
        if (present.has(category)) return;
        const card = document.createElement("a");
        card.className = "category-card";
        const icon = document.createElement("span");
        icon.className = "category-card__icon";
        icon.textContent = icons[category] || "🍽️";
        const details = document.createElement("div");
        const heading = document.createElement("h3");
        heading.textContent = category;
        const description = document.createElement("p");
        description.className = "muted";
        details.append(heading, description);
        card.append(icon, details);
        container.appendChild(card);
      });
    }
    document.querySelectorAll(".category-card").forEach(card => {
      const heading = card.querySelector("h2, h3");
      if (!heading) return;
      const category = heading.textContent.trim();
      const count = counts.get(category) || 0;
      const link = card.matches("a") ? card : card.querySelector("a");
      if (link) link.href = "/pages/public/search.html?category=" + encodeURIComponent(category);
      const description = card.querySelector("p");
      if (description) description.textContent = count + " menu item" + (count === 1 ? "" : "s") + " available";
      card.hidden = count === 0;
    });
  }

  function renderRestaurantLinks() {
    document.querySelectorAll(".restaurant-card").forEach(card => {
      const heading = card.querySelector("h2, h3");
      const link = [...card.querySelectorAll("a")].find(anchor => /view (menu|restaurant)/i.test(anchor.textContent));
      if (heading && link) {
        link.href = "/pages/public/search.html?restaurant=" + encodeURIComponent(heading.textContent.trim());
      }
    });
  }

  function safeDestination(role) {
    const params = new URLSearchParams(window.location.search);
    const destination = params.get("next");
    const destinations = ROLE_DESTINATIONS[role];
    return destinations && destinations.has(destination) ? destination : "dashboard";
  }

  function preserveAuthenticationContext() {
    const source = new URLSearchParams(window.location.search);
    const context = new URLSearchParams();
    const destination = source.get("next");
    const productId = source.get("add");
    const orderId = source.get("orderId");
    if (source.get("requiredRole") === "customer") context.set("requiredRole", "customer");
    if (ROLE_DESTINATIONS.customer.has(destination)) context.set("next", destination);
    if (productId && /^[a-z0-9-]{1,80}$/.test(productId)) context.set("add", productId);
    if (destination === "order-details" && orderId && /^[0-9a-f-]{36}$/i.test(orderId)) {
      context.set("orderId", orderId);
    }
    const query = context.toString();
    if (!query) return;
    document.querySelectorAll('a[href="register.html"], a[href="login.html"]').forEach(link => {
      link.href += "?" + query;
    });
  }

  async function finishAuthentication(formError, user) {
    csrfToken = null;
    const params = new URLSearchParams(window.location.search);
    const productId = params.get("add");
    if (user.role === "customer" && productId && /^[a-z0-9-]{1,80}$/.test(productId)) {
      try {
        await api("/cart/items", { method: "POST", body: { productId, quantity: 1 } });
      } catch (error) {
        showFormError(formError, "You are signed in, but the selected item could not be added: " + error.message);
        return;
      }
    }
    const destination = safeDestination(user.role);
    const paths = destination => "/pages/" + user.role + "/" + destination + ".html";
    if (destination === "order-details") {
      const orderId = params.get("orderId");
      window.location.assign(orderId && /^[0-9a-f-]{36}$/i.test(orderId)
        ? paths(destination) + "?id=" + encodeURIComponent(orderId)
        : paths("orders"));
      return;
    }
    window.location.assign(paths(destination));
  }

  function setupLogin() {
    const form = document.querySelector("#login-form");
    if (!form) return;
    const error = form.querySelector(".form-error");
    const roleSelect = form.querySelector("#login-role");
    const roleNotice = document.querySelector("#login-role-notice");
    const registrationLinks = document.querySelectorAll('a[href="register.html"]');
    const registrationPrompt = document.querySelector("#customer-register-prompt");
    const staffAccountNotice = document.querySelector("#staff-account-notice");
    const requestedRole = new URLSearchParams(window.location.search).get("requiredRole")
      || new URLSearchParams(window.location.search).get("role");
    if (roleSelect && ROLE_DESTINATIONS[requestedRole]) roleSelect.value = requestedRole;
    const updateRoleNotice = () => {
      const selectedRole = roleSelect ? roleSelect.value : "customer";
      if (roleNotice) {
        roleNotice.textContent = requestedRole
          ? "Sign in with your " + selectedRole + " account to continue."
          : "";
        roleNotice.hidden = !requestedRole;
      }
      registrationLinks.forEach(link => {
        link.hidden = selectedRole !== "customer";
      });
      if (registrationPrompt) registrationPrompt.hidden = selectedRole !== "customer";
      if (staffAccountNotice) staffAccountNotice.hidden = selectedRole === "customer";
    };
    if (roleSelect) roleSelect.addEventListener("change", updateRoleNotice);
    updateRoleNotice();
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      hideFormError(error);
      try {
        const result = await api("/auth/login", {
          method: "POST",
          body: {
            email: form.querySelector("#login-email").value.trim(),
            password: form.querySelector("#login-password").value,
            role: roleSelect ? roleSelect.value : "customer",
            remember: Boolean(form.querySelector("#remember") && form.querySelector("#remember").checked)
          }
        });
        await finishAuthentication(error, result.user);
      } catch (requestError) {
        showFormError(error, requestError.message);
      } finally {
        button.disabled = false;
      }
    });
  }

  function setupRegister() {
    const form = document.querySelector("#register-form");
    if (!form) return;
    const error = form.querySelector(".form-error");
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const password = form.querySelector("#new-password").value;
      if (password !== form.querySelector("#confirm-password").value) {
        showFormError(error, "Passwords do not match.");
        return;
      }
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      hideFormError(error);
      try {
        const result = await api("/auth/register", {
          method: "POST",
          body: {
            name: form.querySelector("#full-name").value.trim(),
            phone: form.querySelector("#phone").value.trim(),
            email: form.querySelector("#register-email").value.trim(),
            password,
            remember: Boolean(form.querySelector("#remember") && form.querySelector("#remember").checked)
          }
        });
        await finishAuthentication(error, result.user);
      } catch (requestError) {
        showFormError(error, requestError.message);
      } finally {
        button.disabled = false;
      }
    });
  }

  function setupCartButtons(root) {
    (root || document).querySelectorAll(".js-add-to-cart").forEach(button => {
      button.addEventListener("click", async event => {
        event.preventDefault();
        if (button.dataset.pending === "true") return;
        if (button.dataset.productAvailable === "false") {
          showMessage("This food item is currently unavailable.", "error");
          return;
        }
        const productId = button.dataset.productId;
        if (!productId) {
          showMessage("This food item is not available.", "error");
          return;
        }
        let navigating = false;
        button.dataset.pending = "true";
        button.setAttribute("aria-disabled", "true");
        try {
          const cart = await api("/cart/items", { method: "POST", body: { productId, quantity: 1 } });
          updateCartLinks(cart.items.reduce((sum, item) => sum + item.quantity, 0));
          showMessage("Added to your cart.", "success");
          if (button.dataset.stay !== "true") {
            navigating = true;
            window.setTimeout(() => window.location.assign("/pages/customer/cart.html"), 250);
          }
        } catch (error) {
          if (error.status === 401) {
            const query = new URLSearchParams({ requiredRole: "customer", next: "cart", add: productId });
            navigating = true;
            window.location.assign("/pages/public/login.html?" + query.toString());
            return;
          }
          showMessage(error.message, "error");
        } finally {
          if (!navigating) {
            delete button.dataset.pending;
            button.removeAttribute("aria-disabled");
          }
        }
      });
    });
  }

  function setupWishlistButtons(root) {
    (root || document).querySelectorAll(".js-add-to-wishlist").forEach(button => {
      button.addEventListener("click", async event => {
        event.preventDefault();
        if (button.dataset.pending === "true") return;
        const productId = button.dataset.productId;
        if (!productId) {
          showMessage("This food item is not available.", "error");
          return;
        }
        button.dataset.pending = "true";
        button.disabled = true;
        try {
          await api("/wishlist", { method: "POST", body: { productId } });
          showMessage("Saved to your wishlist.", "success");
        } catch (error) {
          if (error.status === 401) {
            window.location.assign("/pages/public/login.html?" + new URLSearchParams({
              requiredRole: "customer",
              next: "dashboard"
            }).toString());
            return;
          }
          showMessage(error.message, "error");
        } finally {
          delete button.dataset.pending;
          button.disabled = false;
        }
      });
    });
  }

  function totalsToUI(totals, prefix) {
    const values = {
      subtotal: totals.subtotalPaise,
      discount: totals.discountPaise,
      delivery: totals.deliveryFeePaise,
      taxes: totals.taxPaise,
      total: totals.totalPaise
    };
    Object.keys(values).forEach(key => setText("#" + prefix + "-" + key, money(values[key])));
  }

  function cartItemElement(item) {
    const article = document.createElement("article");
    article.className = "surface split cart-item";
    const image = document.createElement("img");
    image.src = item.image;
    image.alt = item.name;
    image.width = 96;
    image.height = 72;
    const details = document.createElement("div");
    details.className = "stack cart-item__details";
    const name = document.createElement("h2");
    name.textContent = item.name;
    const restaurant = document.createElement("p");
    restaurant.className = "muted";
    restaurant.textContent = item.restaurant;
    const price = document.createElement("strong");
    price.textContent = money(item.pricePaise);
    const controls = document.createElement("div");
    controls.className = "cluster cart-item__controls";
    const decrease = document.createElement("button");
    decrease.className = "btn btn--ghost btn--sm";
    decrease.type = "button";
    decrease.dataset.cartAction = "decrease";
    decrease.dataset.id = item.id;
    decrease.textContent = "−";
    decrease.setAttribute("aria-label", "Decrease quantity of " + item.name);
    const quantity = document.createElement("span");
    quantity.className = "quantity";
    quantity.setAttribute("aria-label", "Quantity");
    quantity.textContent = item.quantity;
    const increase = document.createElement("button");
    increase.className = "btn btn--ghost btn--sm";
    increase.type = "button";
    increase.dataset.cartAction = "increase";
    increase.dataset.id = item.id;
    increase.textContent = "+";
    increase.setAttribute("aria-label", "Increase quantity of " + item.name);
    const remove = document.createElement("button");
    remove.className = "btn btn--danger btn--sm";
    remove.type = "button";
    remove.dataset.cartAction = "remove";
    remove.dataset.id = item.id;
    remove.textContent = "Remove";
    controls.append(decrease, quantity, increase, remove);
    details.append(name, restaurant, price, controls);
    const lineTotal = document.createElement("strong");
    lineTotal.textContent = money(item.pricePaise * item.quantity);
    article.append(image, details, lineTotal);
    return article;
  }

  async function renderCart() {
    const list = document.querySelector("#cart-items");
    if (!list) return;
    const cart = await api("/cart");
    const items = cart.items;
    list.replaceChildren();
    const empty = document.querySelector("#cart-empty");
    const summary = document.querySelector("#cart-summary");
    const cartSection = list.closest(".two-column");
    if (empty) empty.hidden = items.length > 0;
    if (cartSection) cartSection.hidden = items.length === 0;
    if (summary) summary.hidden = items.length === 0;
    items.forEach(item => list.appendChild(cartItemElement(item)));
    if (items.length) totalsToUI(cart.totals, "cart");
    updateCartLinks(items.reduce((sum, item) => sum + item.quantity, 0));
    list.querySelectorAll("[data-cart-action]").forEach(button => {
      button.addEventListener("click", async () => {
        const item = items.find(candidate => candidate.id === button.dataset.id);
        if (!item) return;
        button.disabled = true;
        try {
          if (button.dataset.cartAction === "remove") {
            await api("/cart/items/" + encodeURIComponent(item.id), { method: "DELETE" });
          } else {
            const quantity = item.quantity + (button.dataset.cartAction === "increase" ? 1 : -1);
            if (quantity < 1) return;
            await api("/cart/items/" + encodeURIComponent(item.id), { method: "PATCH", body: { quantity } });
          }
          await renderCart();
        } catch (error) {
          showMessage(error.message, "error");
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  function checkoutItemElement(item) {
    const row = document.createElement("div");
    row.className = "split";
    const label = document.createElement("span");
    label.textContent = item.name + " × " + item.quantity;
    const amount = document.createElement("strong");
    amount.textContent = money(item.pricePaise * item.quantity);
    row.append(label, amount);
    return row;
  }

  async function renderCheckout() {
    const form = document.querySelector("#checkout-form");
    if (!form) return;
    const cart = await api("/cart");
    const empty = document.querySelector("#checkout-empty");
    const content = document.querySelector("#checkout-content");
    if (empty) empty.hidden = cart.items.length > 0;
    if (content) content.hidden = cart.items.length === 0;
    if (!cart.items.length) return;
    const list = document.querySelector("#checkout-items");
    list.replaceChildren(...cart.items.map(checkoutItemElement));
    totalsToUI(cart.totals, "checkout");
    const addresses = await api("/addresses");
    const addressSelect = document.querySelector("#checkout-saved-address");
    const addressField = form.querySelector("#delivery-address");
    const phoneField = form.querySelector("#delivery-phone");
    if (addressSelect) {
      addressSelect.replaceChildren(new Option("Enter a new delivery address", ""));
      addresses.addresses.forEach(address => {
        const option = new Option(address.label + " · " + address.city, address.id, false, address.isDefault);
        addressSelect.add(option);
      });
      if (!addressField.value && addresses.addresses.some(address => address.isDefault)) {
        addressSelect.value = addresses.addresses.find(address => address.isDefault).id;
      }
      addressSelect.addEventListener("change", () => {
        const selected = addresses.addresses.find(address => address.id === addressSelect.value);
        if (!selected) {
          addressField.value = "";
          phoneField.value = "";
          return;
        }
        addressField.value = selected.address + ", " + selected.city + " " + selected.postalCode;
        phoneField.value = selected.phone;
      });
      if (addressSelect.value) addressSelect.dispatchEvent(new Event("change"));
    }
    const offerCode = document.querySelector("#checkout-offer-code");
    const offerApply = document.querySelector("#checkout-offer-apply");
    const offerRemove = document.querySelector("#checkout-offer-remove");
    const offerFeedback = document.querySelector("#checkout-offer-feedback");
    if (offerCode && offerApply && offerFeedback) {
      offerCode.value = cart.offer ? cart.offer.code : "";
      offerFeedback.textContent = cart.offer
        ? cart.offer.name + " applied."
        : cart.offerMessage || "";
      offerFeedback.hidden = !offerFeedback.textContent;
      if (offerRemove) offerRemove.hidden = !cart.offer;
      offerApply.onclick = async () => {
        offerApply.disabled = true;
        try {
          const updated = await api("/cart/offer", { method: "POST", body: { code: offerCode.value.trim() } });
          totalsToUI(updated.totals, "checkout");
          offerCode.value = updated.offer ? updated.offer.code : "";
          offerFeedback.textContent = updated.offer ? updated.offer.name + " applied." : "";
          offerFeedback.hidden = !offerFeedback.textContent;
          if (offerRemove) offerRemove.hidden = !updated.offer;
          showMessage("Offer applied.", "success");
        } catch (error) {
          offerFeedback.textContent = error.message;
          offerFeedback.hidden = false;
          offerFeedback.className = "form-error";
        } finally {
          offerApply.disabled = false;
        }
      };
      if (offerRemove) {
        offerRemove.onclick = async () => {
          offerRemove.disabled = true;
          try {
            const updated = await api("/cart/offer", { method: "DELETE" });
            totalsToUI(updated.totals, "checkout");
            offerCode.value = "";
            offerFeedback.textContent = "Offer removed.";
            offerFeedback.className = "caption";
            offerFeedback.hidden = false;
            offerRemove.hidden = true;
          } catch (error) {
            offerFeedback.textContent = error.message;
            offerFeedback.className = "form-error";
            offerFeedback.hidden = false;
          } finally {
            offerRemove.disabled = false;
          }
        };
      }
    }
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector('[type="submit"]');
      button.disabled = true;
      try {
        const result = await api("/orders", {
          method: "POST",
          body: {
            address: form.querySelector("#delivery-address").value,
            phone: form.querySelector("#delivery-phone").value,
            instructions: form.querySelector("#instructions").value,
            paymentMethod: form.querySelector('input[name="payment"]:checked').value
          }
        });
        window.location.assign("order-details.html?id=" + encodeURIComponent(result.order.id));
      } catch (error) {
        showFormError(form.querySelector(".form-error"), error.message);
        button.disabled = false;
      }
    });
  }

  function orderRow(order) {
    const row = document.createElement("tr");
    const dateCell = document.createElement("td");
    const orderNumber = document.createElement("strong");
    orderNumber.textContent = order.orderNumber;
    const date = document.createElement("span");
    date.className = "caption";
    date.textContent = new Date(order.createdAt).toLocaleDateString("en-IN");
    dateCell.append(orderNumber, document.createElement("br"), date);
    row.appendChild(dateCell);

    const restaurantCell = document.createElement("td");
    const restaurantNames = [...new Set(order.items.map(item => item.restaurant))].join(", ");
    restaurantCell.textContent = restaurantNames + " · " + order.items.reduce((sum, item) => sum + item.quantity, 0) + " items";
    row.appendChild(restaurantCell);

    const amountCell = document.createElement("td");
    amountCell.textContent = money(order.totals.totalPaise);
    row.appendChild(amountCell);

    const statusCell = document.createElement("td");
    const status = document.createElement("span");
    status.className = "status-badge status-" + order.status.replace(/_/g, "-");
    status.textContent = order.status.replace(/_/g, " ");
    statusCell.appendChild(status);
    row.appendChild(statusCell);

    const actionCell = document.createElement("td");
    const link = document.createElement("a");
    link.className = "btn btn--outline btn--sm";
    link.href = "order-details.html?id=" + encodeURIComponent(order.id);
    link.textContent = "Details";
    actionCell.appendChild(link);
    row.appendChild(actionCell);
    return row;
  }

  async function renderOrders() {
    const list = document.querySelector("#order-list");
    if (!list) return;
    const result = await api("/orders");
    list.replaceChildren(...result.orders.map(orderRow));
    const empty = document.querySelector("#orders-empty");
    const table = document.querySelector("#orders-table-wrap");
    if (empty) empty.hidden = result.orders.length > 0;
    if (table) table.hidden = result.orders.length === 0;
  }

  async function renderOrderDetails() {
    const content = document.querySelector("#order-details-content");
    if (!content) return;
    const orderId = new URLSearchParams(window.location.search).get("id");
    if (!orderId) {
      showOrderNotFound(content);
      return;
    }
    let result;
    try {
      result = await api("/orders/" + encodeURIComponent(orderId));
    } catch (error) {
      if (error.status === 404) {
        showOrderNotFound(content);
        return;
      }
      throw error;
    }
    const order = result.order;
    content.hidden = false;
    const empty = document.querySelector("#order-not-found");
    if (empty) empty.hidden = true;
    document.querySelectorAll("[data-order-id]").forEach(element => {
      element.textContent = order.orderNumber;
    });
    const set = (selector, value) => {
      const element = content.querySelector(selector);
      if (element) element.textContent = value;
    };
    set("[data-order-date]", new Date(order.createdAt).toLocaleString("en-IN"));
    set("[data-order-status]", order.status.replace(/_/g, " "));
    set("[data-order-address]", order.address + " · " + order.phone);
    set("[data-order-payment]", "Cash on delivery");
    set("[data-order-instructions]", order.instructions || "No special instructions.");
    set("[data-order-subtotal]", money(order.totals.subtotalPaise));
    set("[data-order-offer]", order.offerCode || "None");
    set("[data-order-discount]", money(order.totals.discountPaise));
    set("[data-order-delivery]", money(order.totals.deliveryFeePaise));
    set("[data-order-taxes]", money(order.totals.taxPaise));
    set("[data-order-total]", money(order.totals.totalPaise));
    const items = content.querySelector("#order-items");
    items.replaceChildren(...order.items.map(checkoutItemElement));
  }

  function showOrderNotFound(content) {
    content.hidden = true;
    const empty = document.querySelector("#order-not-found");
    if (empty) empty.hidden = false;
  }

  async function renderDashboard() {
    const orderCount = document.querySelector("#dashboard-order-count");
    if (!orderCount) return;
    const [result, addresses, wishlist] = await Promise.all([
      api("/orders"),
      api("/addresses"),
      api("/wishlist")
    ]);
    const orders = result.orders;
    orderCount.textContent = orders.length;
    const counts = document.querySelectorAll(".dashboard-content .grid--4 .stat-card strong");
    if (counts[1]) counts[1].textContent = orders.filter(order => !["delivered", "cancelled"].includes(order.status)).length;
    if (counts[2]) counts[2].textContent = addresses.addresses.length;
    if (counts[3]) counts[3].textContent = wishlist.items.length;
    const card = document.querySelector(".dashboard-content > .grid--2 > article.surface.stack");
    if (!card) return;
    const latest = orders[0];
    const eyebrow = card.querySelector("p.eyebrow");
    const heading = card.querySelector("h2");
    const status = card.querySelector(".status-badge");
    const summary = card.querySelector("p.muted");
    const links = card.querySelectorAll(".cluster a");
    if (eyebrow) eyebrow.textContent = "Latest order";
    if (heading) heading.textContent = latest ? latest.orderNumber : "No orders yet";
    if (status) status.textContent = latest ? latest.status.replace(/_/g, " ") : "No active order";
    if (summary) {
      summary.textContent = latest
        ? latest.items.map(item => item.name + " × " + item.quantity).join(", ")
        : "Place an order at checkout and it will appear here.";
    }
    if (links[0]) {
      links[0].hidden = !latest;
      links[0].textContent = "View latest order";
      if (latest) links[0].href = "order-details.html?id=" + encodeURIComponent(latest.id);
    }
    if (links[1]) {
      links[1].textContent = "Order history";
      links[1].href = "orders.html";
    }
  }

  function featureElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function featureField(parent, labelText, name, options) {
    const settings = options || {};
    const group = featureElement("div", "form-group");
    const label = featureElement("label", "form-label", labelText);
    const control = document.createElement(settings.tag || "input");
    control.id = name;
    control.name = name;
    if (settings.tag !== "textarea" && settings.tag !== "select") control.type = settings.type || "text";
    if (settings.tag === "textarea") control.rows = settings.rows || 3;
    if (settings.required !== false) control.required = true;
    if (settings.value !== undefined) control.value = settings.value;
    if (settings.minLength) control.minLength = settings.minLength;
    if (settings.maxLength) control.maxLength = settings.maxLength;
    if (settings.autocomplete) control.autocomplete = settings.autocomplete;
    if (settings.options) settings.options.forEach(value => control.add(new Option(value, value)));
    control.className = "form-control";
    label.htmlFor = name;
    group.append(label, control);
    parent.appendChild(group);
    return control;
  }

  function featureFeedback(parent) {
    const feedback = featureElement("p", "caption");
    feedback.setAttribute("role", "status");
    feedback.hidden = true;
    parent.appendChild(feedback);
    return feedback;
  }

  function setFeedback(element, message, isError) {
    element.textContent = message;
    element.hidden = !message;
    element.className = isError ? "form-error" : "caption";
  }

  function featureButton(text, className, action, id) {
    const button = featureElement("button", className, text);
    button.type = "button";
    button.dataset.featureAction = action;
    if (id) button.dataset.id = id;
    return button;
  }

  async function renderProfilePage(root) {
    const result = await api("/profile");
    const profile = result.profile;
    const layout = featureElement("section", "grid grid--2");
    const profileForm = featureElement("form", "surface form-grid");
    profileForm.id = "profile-edit-form";
    profileForm.appendChild(featureElement("h2", "", "Personal details"));
    featureField(profileForm, "Full name", "profile-name", {
      value: profile.name,
      minLength: 2,
      maxLength: 80,
      autocomplete: "name"
    });
    featureField(profileForm, "Email", "profile-email", {
      type: "email",
      value: profile.email,
      maxLength: 254,
      autocomplete: "email"
    });
    featureField(profileForm, "Phone", "profile-phone", {
      type: "tel",
      value: profile.phone,
      maxLength: 24,
      autocomplete: "tel"
    });
    const profileFeedback = featureFeedback(profileForm);
    const profileSubmit = featureElement("button", "btn btn--primary", "Save changes");
    profileSubmit.type = "submit";
    profileForm.appendChild(profileSubmit);
    profileForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (!profileForm.reportValidity()) return;
      profileSubmit.disabled = true;
      try {
        const saved = await api("/profile", {
          method: "PATCH",
          body: {
            name: profileForm.elements["profile-name"].value.trim(),
            email: profileForm.elements["profile-email"].value.trim(),
            phone: profileForm.elements["profile-phone"].value.trim()
          }
        });
        document.querySelectorAll("[data-user-name]").forEach(element => {
          element.textContent = saved.profile.name;
        });
        document.querySelectorAll("[data-user-email]").forEach(element => {
          element.textContent = saved.profile.email;
        });
        document.querySelectorAll(".dashboard-topbar .btn--outline").forEach(link => {
          link.textContent = saved.profile.name.split(/\s+/)[0];
        });
        setFeedback(profileFeedback, "Your profile was saved.", false);
      } catch (error) {
        setFeedback(profileFeedback, error.message, true);
      } finally {
        profileSubmit.disabled = false;
      }
    });

    const passwordForm = featureElement("form", "surface form-grid");
    passwordForm.id = "password-change-form";
    passwordForm.appendChild(featureElement("h2", "", "Change password"));
    featureField(passwordForm, "Current password", "current-password", {
      type: "password",
      minLength: 1,
      maxLength: 72,
      autocomplete: "current-password"
    });
    featureField(passwordForm, "New password", "new-password", {
      type: "password",
      minLength: 12,
      maxLength: 72,
      autocomplete: "new-password"
    });
    featureField(passwordForm, "Confirm new password", "confirm-password", {
      type: "password",
      minLength: 12,
      maxLength: 72,
      autocomplete: "new-password"
    });
    const passwordFeedback = featureFeedback(passwordForm);
    const passwordSubmit = featureElement("button", "btn btn--primary", "Update password");
    passwordSubmit.type = "submit";
    passwordForm.appendChild(passwordSubmit);
    passwordForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (!passwordForm.reportValidity()) return;
      const newPassword = passwordForm.elements["new-password"].value;
      if (newPassword !== passwordForm.elements["confirm-password"].value) {
        setFeedback(passwordFeedback, "The new passwords do not match.", true);
        return;
      }
      passwordSubmit.disabled = true;
      try {
        await api("/profile/password", {
          method: "POST",
          body: {
            currentPassword: passwordForm.elements["current-password"].value,
            newPassword
          }
        });
        passwordForm.reset();
        setFeedback(passwordFeedback, "Your password was updated. Other signed-in sessions were logged out.", false);
      } catch (error) {
        setFeedback(passwordFeedback, error.message, true);
      } finally {
        passwordSubmit.disabled = false;
      }
    });

    const accountLinks = featureElement("aside", "surface stack");
    accountLinks.append(
      featureElement("h2", "", "Account"),
      featureElement("p", "muted", "Customer account created " + new Date(profile.createdAt).toLocaleDateString("en-IN") + ".")
    );
    const addressesLink = featureElement("a", "btn btn--outline", "Manage saved addresses");
    addressesLink.href = "addresses.html";
    accountLinks.appendChild(addressesLink);
    layout.append(profileForm, featureElement("div", "stack"));
    layout.children[1].append(passwordForm, accountLinks);
    root.replaceChildren(layout);
  }

  function addressCard(address) {
    const card = featureElement("article", "surface stack");
    const title = featureElement("div", "split");
    title.appendChild(featureElement("h2", "", address.label));
    if (address.isDefault) title.appendChild(featureElement("span", "badge badge--success", "Default"));
    const addressLine = featureElement("p", "", address.recipient + "\n" + address.address + "\n" +
      address.city + " " + address.postalCode + "\n" + address.phone);
    const type = featureElement("p", "caption", address.type);
    const actions = featureElement("div", "cluster");
    actions.append(
      featureButton("Edit", "btn btn--outline btn--sm", "edit-address", address.id),
      featureButton("Delete", "btn btn--danger btn--sm", "delete-address", address.id)
    );
    if (!address.isDefault) actions.appendChild(
      featureButton("Set as default", "btn btn--ghost btn--sm", "default-address", address.id)
    );
    card.append(title, addressLine, type, actions);
    return card;
  }

  async function renderAddressesPage(root) {
    const result = await api("/addresses");
    const layout = featureElement("section", "grid grid--2");
    const list = featureElement("div", "stack");
    list.id = "saved-address-list";
    if (result.addresses.length) {
      result.addresses.forEach(address => list.appendChild(addressCard(address)));
    } else {
      list.appendChild(featureElement("div", "empty-state", "No saved addresses yet. Add one to select it quickly at checkout."));
    }

    const form = featureElement("form", "surface form-grid");
    form.id = "saved-address-form";
    form.appendChild(featureElement("h2", "", "Add saved address"));
    const label = featureField(form, "Address label", "address-label", { value: "Home", maxLength: 40 });
    const recipient = featureField(form, "Recipient name", "address-recipient", { maxLength: 80, autocomplete: "name" });
    const phone = featureField(form, "Phone", "address-phone", { type: "tel", maxLength: 24, autocomplete: "tel" });
    const address = featureField(form, "Address", "address-line", { tag: "textarea", maxLength: 500, autocomplete: "street-address" });
    const city = featureField(form, "City", "address-city", { maxLength: 100, autocomplete: "address-level2" });
    const postalCode = featureField(form, "Postal code", "address-postal-code", { maxLength: 16, autocomplete: "postal-code" });
    const type = featureField(form, "Address type", "address-type", { tag: "select", options: ["Home", "Work", "Other"] });
    const defaultGroup = featureElement("label", "form-check");
    const isDefault = document.createElement("input");
    isDefault.type = "checkbox";
    isDefault.name = "isDefault";
    defaultGroup.append(isDefault, document.createTextNode(" Set as default address"));
    form.appendChild(defaultGroup);
    const feedback = featureFeedback(form);
    const submit = featureElement("button", "btn btn--primary", "Save address");
    submit.type = "submit";
    const cancel = featureElement("button", "btn btn--ghost", "Cancel edit");
    cancel.type = "button";
    cancel.hidden = true;
    form.append(submit, cancel);

    function resetAddressForm() {
      form.reset();
      label.value = "Home";
      form.dataset.addressId = "";
      form.querySelector("h2").textContent = "Add saved address";
      submit.textContent = "Save address";
      cancel.hidden = true;
      setFeedback(feedback, "", false);
    }

    cancel.addEventListener("click", resetAddressForm);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      submit.disabled = true;
      const body = {
        label: label.value.trim(),
        recipient: recipient.value.trim(),
        phone: phone.value.trim(),
        address: address.value.trim(),
        city: city.value.trim(),
        postalCode: postalCode.value.trim(),
        type: type.value,
        isDefault: isDefault.checked
      };
      try {
        const id = form.dataset.addressId;
        await api(id ? "/addresses/" + encodeURIComponent(id) : "/addresses", {
          method: id ? "PATCH" : "POST",
          body
        });
        resetAddressForm();
        showMessage("Address saved.", "success");
        await renderAddressesPage(root);
      } catch (error) {
        setFeedback(feedback, error.message, true);
      } finally {
        submit.disabled = false;
      }
    });

    list.addEventListener("click", async event => {
      const button = event.target.closest("[data-feature-action]");
      if (!button) return;
      const selected = result.addresses.find(item => item.id === button.dataset.id);
      if (!selected) return;
      button.disabled = true;
      try {
        if (button.dataset.featureAction === "edit-address") {
          form.dataset.addressId = selected.id;
          label.value = selected.label;
          recipient.value = selected.recipient;
          phone.value = selected.phone;
          address.value = selected.address;
          city.value = selected.city;
          postalCode.value = selected.postalCode;
          type.value = selected.type;
          isDefault.checked = selected.isDefault;
          form.querySelector("h2").textContent = "Edit saved address";
          submit.textContent = "Save changes";
          cancel.hidden = false;
          form.scrollIntoView({ behavior: "smooth", block: "start" });
        } else if (button.dataset.featureAction === "default-address") {
          await api("/addresses/" + encodeURIComponent(selected.id) + "/default", { method: "POST", body: {} });
          await renderAddressesPage(root);
        } else if (button.dataset.featureAction === "delete-address"
          && window.confirm("Delete this saved address?")) {
          await api("/addresses/" + encodeURIComponent(selected.id), { method: "DELETE" });
          await renderAddressesPage(root);
        }
      } catch (error) {
        showMessage(error.message, "error");
      } finally {
        button.disabled = false;
      }
    });

    layout.append(list, form);
    root.replaceChildren(layout);
  }

  async function renderWishlistPage(root) {
    const result = await api("/wishlist");
    const grid = featureElement("section", "grid grid--3");
    if (!result.items.length) {
      const empty = featureElement("section", "empty-state");
      empty.append(
        featureElement("span", "empty-state__icon", "♡"),
        featureElement("h2", "", "Your wishlist is empty"),
        featureElement("p", "muted", "Save food from search results and it will appear here.")
      );
      const browse = featureElement("a", "btn btn--primary", "Explore food");
      browse.href = "/pages/public/search.html";
      empty.appendChild(browse);
      root.replaceChildren(empty);
      return;
    }
    result.items.forEach(item => {
      const card = foodCard(item);
      const wishlistButton = card.querySelector(".js-add-to-wishlist");
      if (wishlistButton) wishlistButton.remove();
      const remove = featureElement("button", "btn btn--danger btn--sm js-remove-wishlist", "Remove");
      remove.type = "button";
      remove.dataset.productId = item.id;
      card.querySelector(".card__footer").appendChild(remove);
      grid.appendChild(card);
    });
    root.replaceChildren(grid);
    setupCartButtons(root);
    root.querySelectorAll(".js-remove-wishlist").forEach(button => {
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await api("/wishlist/" + encodeURIComponent(button.dataset.productId), { method: "DELETE" });
          await renderWishlistPage(root);
        } catch (error) {
          showMessage(error.message, "error");
          button.disabled = false;
        }
      });
    });
  }

  function reviewCard(review) {
    const card = featureElement("article", "surface stack");
    const heading = featureElement("div", "split");
    heading.append(
      featureElement("strong", "", review.restaurant + " · " + review.name),
      featureElement("span", "rating", review.rating + " / 5")
    );
    card.append(
      heading,
      featureElement("p", "", review.body),
      featureElement("p", "caption", "Updated " + new Date(review.updatedAt).toLocaleDateString("en-IN"))
    );
    const actions = featureElement("div", "cluster");
    actions.append(
      featureButton("Edit", "btn btn--outline btn--sm", "edit-review", review.productId),
      featureButton("Delete", "btn btn--danger btn--sm", "delete-review", review.productId)
    );
    card.appendChild(actions);
    return card;
  }

  async function renderReviewsPage(root) {
    const result = await api("/reviews");
    const layout = featureElement("section", "grid grid--2");
    const list = featureElement("div", "stack");
    list.appendChild(featureElement("h2", "", "My reviews"));
    if (result.reviews.length) result.reviews.forEach(review => list.appendChild(reviewCard(review)));
    else list.appendChild(featureElement("p", "muted", "You have not reviewed any ordered items yet."));

    const form = featureElement("form", "surface form-grid");
    form.appendChild(featureElement("h2", "", "Review an item you ordered"));
    const product = featureField(form, "Purchased item", "review-product", { tag: "select" });
    product.add(new Option("Choose a food item", ""));
    result.eligibleItems.forEach(item => product.add(new Option(item.restaurant + " · " + item.name, item.id)));
    featureField(form, "Rating", "review-rating", { tag: "select", options: ["5", "4", "3", "2", "1"] });
    const body = featureField(form, "Your review", "review-body", {
      tag: "textarea",
      minLength: 5,
      maxLength: 1000,
      rows: 5
    });
    const feedback = featureFeedback(form);
    const submit = featureElement("button", "btn btn--primary", "Submit review");
    submit.type = "submit";
    const cancel = featureElement("button", "btn btn--ghost", "Cancel edit");
    cancel.type = "button";
    cancel.hidden = true;
    form.append(submit, cancel);

    function resetReviewForm() {
      form.reset();
      form.dataset.productId = "";
      product.disabled = false;
      form.querySelector("h2").textContent = "Review an item you ordered";
      submit.textContent = "Submit review";
      cancel.hidden = true;
      setFeedback(feedback, "", false);
    }
    cancel.addEventListener("click", resetReviewForm);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const productId = form.dataset.productId || product.value;
      if (!productId) {
        setFeedback(feedback, "Choose an item you ordered.", true);
        return;
      }
      submit.disabled = true;
      try {
        await api(form.dataset.productId
          ? "/reviews/" + encodeURIComponent(productId)
          : "/reviews", {
          method: form.dataset.productId ? "PATCH" : "POST",
          body: { productId, rating: Number(form.elements["review-rating"].value), body: body.value.trim() }
        });
        showMessage("Review saved.", "success");
        await renderReviewsPage(root);
      } catch (error) {
        setFeedback(feedback, error.message, true);
      } finally {
        submit.disabled = false;
      }
    });
    list.addEventListener("click", async event => {
      const button = event.target.closest("[data-feature-action]");
      if (!button) return;
      const selected = result.reviews.find(review => review.productId === button.dataset.id);
      if (!selected) return;
      button.disabled = true;
      try {
        if (button.dataset.featureAction === "edit-review") {
          form.dataset.productId = selected.productId;
          product.value = selected.productId;
          product.disabled = true;
          form.elements["review-rating"].value = String(selected.rating);
          body.value = selected.body;
          form.querySelector("h2").textContent = "Edit your review";
          submit.textContent = "Save review";
          cancel.hidden = false;
          form.scrollIntoView({ behavior: "smooth", block: "start" });
        } else if (button.dataset.featureAction === "delete-review"
          && window.confirm("Delete your review?")) {
          await api("/reviews/" + encodeURIComponent(selected.productId), { method: "DELETE" });
          await renderReviewsPage(root);
        }
      } catch (error) {
        showMessage(error.message, "error");
      } finally {
        button.disabled = false;
      }
    });
    layout.append(list, form);
    root.replaceChildren(layout);
  }

  async function renderOffersPage(root) {
    const result = await api("/offers");
    const grid = featureElement("section", "grid grid--3");
    result.offers.forEach(offer => {
      const card = featureElement("article", "offer-card");
      const requirement = offer.minimumSubtotalPaise
        ? "Minimum order " + money(offer.minimumSubtotalPaise)
        : "No minimum order";
      const terms = [requirement];
      if (offer.eligibleCategory) terms.push(offer.eligibleCategory + " items only");
      if (offer.firstOrderOnly) terms.push("First order only");
      card.append(
        featureElement("p", "eyebrow", "Available offer"),
        featureElement("h2", "", offer.name),
        featureElement("p", "", offer.description + " " + terms.join(" · ")),
        featureElement("span", "offer-card__code", offer.code)
      );
      const use = featureElement("button", "btn btn--outline btn--sm", "Use offer");
      use.type = "button";
      use.dataset.code = offer.code;
      card.appendChild(use);
      use.addEventListener("click", async () => {
        use.disabled = true;
        try {
          await api("/cart/offer", { method: "POST", body: { code: offer.code } });
          window.location.assign("checkout.html");
        } catch (error) {
          showMessage(error.message, "error");
        } finally {
          use.disabled = false;
        }
      });
      grid.appendChild(card);
    });
    root.replaceChildren(grid);
  }

  function trackingCard(order) {
    const card = featureElement("article", "surface stack");
    const header = featureElement("div", "split");
    const details = featureElement("div", "stack");
    details.append(
      featureElement("p", "eyebrow", order.orderNumber),
      featureElement("h2", "", "Current order status")
    );
    const status = featureElement("span", "status-badge status-" + order.status.replace(/_/g, "-"), order.status.replace(/_/g, " "));
    header.append(details, status);
    const items = order.items.map(item => item.name + " × " + item.quantity).join(", ");
    card.append(
      header,
      featureElement("p", "muted", items),
      featureElement("p", "", "Delivery address: " + order.address + " · " + order.phone),
      featureElement("p", "caption", "Last recorded status: " + new Date(order.createdAt).toLocaleString("en-IN"))
    );
    const note = featureElement("p", "alert", "This is the latest status saved for your order. Live location and restaurant status updates are not available.");
    card.appendChild(note);
    const link = featureElement("a", "btn btn--outline btn--sm", "View order details");
    link.href = "order-details.html?id=" + encodeURIComponent(order.id);
    card.appendChild(link);
    return card;
  }

  async function renderTrackingPage(root) {
    const result = await api("/orders");
    if (!result.orders.length) {
      const empty = featureElement("section", "empty-state");
      empty.append(
        featureElement("h2", "", "No orders to track"),
        featureElement("p", "muted", "Orders you place will appear here with their saved status.")
      );
      root.replaceChildren(empty);
      return;
    }
    const list = featureElement("section", "stack");
    result.orders.forEach(order => list.appendChild(trackingCard(order)));
    root.replaceChildren(list);
  }

  async function renderNotificationsPage(root) {
    const result = await api("/notifications");
    const layout = featureElement("div", "stack");
    const unread = result.notifications.filter(notification => !notification.readAt).length;
    const header = featureElement("div", "split");
    header.appendChild(featureElement("p", "lead", unread ? unread + " unread notification" + (unread === 1 ? "" : "s") : "You are all caught up."));
    const markAll = featureElement("button", "btn btn--outline btn--sm", "Mark all as read");
    markAll.type = "button";
    markAll.disabled = !unread;
    markAll.addEventListener("click", async () => {
      markAll.disabled = true;
      try {
        await api("/notifications/read-all", { method: "POST", body: {} });
        await renderNotificationsPage(root);
      } catch (error) {
        showMessage(error.message, "error");
        markAll.disabled = false;
      }
    });
    header.appendChild(markAll);
    layout.appendChild(header);
    if (!result.notifications.length) {
      layout.appendChild(featureElement("div", "empty-state", "No notifications yet. Order updates and support request confirmations will appear here."));
    }
    result.notifications.forEach(notification => {
      const card = featureElement("article", "surface split");
      const details = featureElement("div", "stack");
      details.append(
        featureElement("span", notification.readAt ? "badge" : "badge badge--info", notification.kind),
        featureElement("h2", "", notification.title),
        featureElement("p", "muted", notification.message),
        featureElement("p", "caption", new Date(notification.createdAt).toLocaleString("en-IN") +
          (notification.readAt ? " · Read" : " · Unread"))
      );
      card.appendChild(details);
      if (notification.orderId) {
        const orderLink = featureElement("a", "btn btn--ghost btn--sm", "View order");
        orderLink.href = "order-details.html?id=" + encodeURIComponent(notification.orderId);
        card.appendChild(orderLink);
      }
      if (!notification.readAt) {
        const mark = featureButton("Mark read", "btn btn--ghost btn--sm", "read-notification", String(notification.id));
        mark.addEventListener("click", async () => {
          mark.disabled = true;
          try {
            await api("/notifications/" + encodeURIComponent(notification.id) + "/read", { method: "POST", body: {} });
            await renderNotificationsPage(root);
          } catch (error) {
            showMessage(error.message, "error");
            mark.disabled = false;
          }
        });
        card.appendChild(mark);
      }
      layout.appendChild(card);
    });
    root.replaceChildren(layout);
  }

  async function renderSupportPage(root) {
    const [ticketsResult, ordersResult] = await Promise.all([api("/support/tickets"), api("/orders")]);
    const layout = featureElement("section", "grid grid--2");
    const list = featureElement("div", "stack");
    list.appendChild(featureElement("h2", "", "Your support requests"));
    if (!ticketsResult.tickets.length) list.appendChild(featureElement("p", "muted", "You have not submitted a support request."));
    ticketsResult.tickets.forEach(ticket => {
      const card = featureElement("article", "surface stack");
      card.append(
        featureElement("div", "split", ticket.category),
        featureElement("p", "", ticket.message),
        featureElement("span", "status-badge status-" + ticket.status, ticket.status),
        featureElement("p", "caption", "Submitted " + new Date(ticket.createdAt).toLocaleString("en-IN"))
      );
      list.appendChild(card);
    });

    const form = featureElement("form", "surface form-grid");
    form.appendChild(featureElement("h2", "", "Contact support"));
    featureField(form, "Issue category", "support-category", {
      tag: "select",
      options: ["Order", "Delivery", "Payment", "Account", "Food quality", "Other"]
    });
    const order = featureField(form, "Related order (optional)", "support-order", { tag: "select" });
    order.add(new Option("No specific order", ""));
    ordersResult.orders.forEach(item => order.add(new Option(item.orderNumber, item.id)));
    featureField(form, "Message", "support-message", {
      tag: "textarea",
      minLength: 10,
      maxLength: 2000,
      rows: 5
    });
    form.appendChild(featureElement("p", "caption", "Your request is saved for the support team. Response handling is not connected yet."));
    const feedback = featureFeedback(form);
    const submit = featureElement("button", "btn btn--primary", "Submit request");
    submit.type = "submit";
    form.appendChild(submit);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      submit.disabled = true;
      try {
        await api("/support/tickets", {
          method: "POST",
          body: {
            category: form.elements["support-category"].value,
            orderId: order.value || null,
            message: form.elements["support-message"].value.trim()
          }
        });
        showMessage("Support request saved.", "success");
        await renderSupportPage(root);
      } catch (error) {
        setFeedback(feedback, error.message, true);
      } finally {
        submit.disabled = false;
      }
    });
    layout.append(list, form);
    root.replaceChildren(layout);
  }

  async function renderCustomerFeaturePage() {
    const heading = document.querySelector(".dashboard-topbar h1");
    const root = document.querySelector(".dashboard-content");
    if (!heading || !root) return;
    const page = heading.textContent.trim().toLowerCase();
    const renderers = {
      "your profile": renderProfilePage,
      "saved addresses": renderAddressesPage,
      "your wishlist": renderWishlistPage,
      "reviews": renderReviewsPage,
      "offers and coupons": renderOffersPage,
      "track order": renderTrackingPage,
      "notifications": renderNotificationsPage,
      "support": renderSupportPage
    };
    const renderer = renderers[page];
    if (!renderer) return;
    try {
      await renderer(root);
    } catch (error) {
      root.replaceChildren(featureElement("p", "error-state", "Could not load this page. " + error.message));
      throw error;
    } finally {
      finishCustomerPageLoading();
    }
  }

  async function initialize() {
    clearLegacyBrowserData();
    setupLogin();
    setupRegister();
    setupCartButtons();
    preserveAuthenticationContext();
    let user = null;
    try {
      const result = await api("/session");
      user = result.user;
    } catch (error) {
      showMessage(error.message, "error");
      const content = document.querySelector(".dashboard-content");
      if (content) content.replaceChildren(featureElement("p", "error-state", "Could not verify your account. Reload this page after the server is available."));
      finishCustomerPageLoading();
      return;
    }
    updateUserUI(user);
    const needsCatalog = document.querySelector(
      ".js-add-to-cart[data-product-id], #food-search-form, #restaurant-search, #customer-restaurant-search, .category-card"
    );
    if (needsCatalog) {
      try {
        const result = await api("/food-items");
        syncFoodCatalog(result.items);
        renderFoodSearch(result.items);
        renderRestaurantList(result.items);
        renderCategoryLinks(result.items);
        renderRestaurantLinks();
      } catch (error) {
        showMessage(error.message, "error");
      }
    }
    if (!user) {
      updateCartLinks(0);
      finishCustomerPageLoading();
      return;
    }
    if (user.role !== "customer") {
      finishCustomerPageLoading();
      return;
    }
    try {
      const cart = await api("/cart");
      updateCartLinks(cart.items.reduce((sum, item) => sum + item.quantity, 0));
      await Promise.all([
        renderCart(),
        renderCheckout(),
        renderOrders(),
        renderOrderDetails(),
        renderDashboard(),
        renderCustomerFeaturePage()
      ]);
      finishCustomerPageLoading();
    } catch (error) {
      showMessage(error.message, "error");
      const content = document.querySelector(".dashboard-content");
      if (content) content.replaceChildren(featureElement("p", "error-state", "Could not load your account data. " + error.message));
      finishCustomerPageLoading();
    }
  }

  document.addEventListener("DOMContentLoaded", initialize);
})();
