"use strict";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, resetCsrfToken } from "./api.js";

const AppContext = createContext(null);
const GUEST_CART_KEY = "themarkets.guest-cart.v1";
const FALLBACK_PRODUCTS = [
  { id: "butter-chicken", name: "Butter Chicken", restaurant: "The Spice Route", category: "Indian", description: "Slow-simmered tomato gravy, cream and warming spices.", pricePaise: 34900, image: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=85", vegetarian: false, rating: 4.9, featured: true },
  { id: "veg-biryani", name: "Garden Veg Biryani", restaurant: "The Spice Route", category: "Biryani", description: "Fragrant basmati rice layered with seasonal vegetables.", pricePaise: 27900, image: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=85", rating: 4.8, featured: true },
  { id: "paneer-tikka", name: "Paneer Tikka Bowl", restaurant: "The Spice Route", category: "Indian", description: "Charred paneer, fresh salad and mint yogurt.", pricePaise: 24900, image: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=85", rating: 4.7 },
  { id: "chicken-biryani", name: "Chicken Dum Biryani", restaurant: "The Spice Route", category: "Biryani", description: "Aromatic dum-cooked rice with tender chicken.", pricePaise: 32900, image: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=85", vegetarian: false, rating: 4.9, featured: true },
  { id: "margherita-pizza", name: "Margherita Pizza", restaurant: "Pizza Corner", category: "Pizza", description: "Stone-baked crust, basil, mozzarella and tomato.", pricePaise: 29900, image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=85", rating: 4.8, featured: true },
  { id: "farmhouse-pizza", name: "Farmhouse Pizza", restaurant: "Pizza Corner", category: "Pizza", description: "Roasted peppers, onion, mushrooms and mozzarella.", pricePaise: 37900, image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=85", rating: 4.7 },
  { id: "masala-dosa", name: "Masala Dosa", restaurant: "South Indian Kitchen", category: "South Indian", description: "Crisp rice crepe, spiced potato and coconut chutney.", pricePaise: 19900, image: "https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=900&q=85", rating: 4.8 },
  { id: "veg-hakka-noodles", name: "Veg Hakka Noodles", restaurant: "Golden Wok", category: "Chinese", description: "Wok-tossed noodles with crunchy vegetables.", pricePaise: 22900, image: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=85", rating: 4.6 },
  { id: "classic-veg-burger", name: "Classic Veg Burger", restaurant: "Burger Junction", category: "Burgers", description: "Crispy garden patty, lettuce and house sauce.", pricePaise: 24900, image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85", rating: 4.7 },
  { id: "garden-salad", name: "Green Garden Bowl", restaurant: "Green Bowl", category: "Healthy", description: "Avocado, grains, greens and lemon tahini.", pricePaise: 19900, image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=85", rating: 4.9, featured: true },
  { id: "chocolate-brownie", name: "Warm Chocolate Brownie", restaurant: "Sweet Treats", category: "Desserts", description: "Fudgy cocoa brownie baked fresh each day.", pricePaise: 14900, image: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=85", rating: 4.8 },
  { id: "cold-coffee", name: "Cold Coffee", restaurant: "City Cafe", category: "Beverages", description: "Slow-brewed coffee blended with chilled milk.", pricePaise: 12900, image: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=85", rating: 4.6 }
];

function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("App context is missing.");
  return value;
}

function readGuestCart() {
  try {
    const value = JSON.parse(localStorage.getItem(GUEST_CART_KEY) || "[]");
    return Array.isArray(value) ? value.filter(item => typeof item.id === "string" && Number.isInteger(item.quantity)) : [];
  } catch (_) {
    return [];
  }
}

function writeGuestCart(items) {
  try {
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch (_) {
    // The cart still works in memory if browser storage is unavailable.
  }
}

function AppProvider({ children }) {
  const [products, setProducts] = useState(FALLBACK_PRODUCTS);
  const [user, setUser] = useState(null);
  const [cart, setCart] = useState(readGuestCart);
  const [cartSummary, setCartSummary] = useState(null);
  const [offers, setOffers] = useState([]);
  const [toast, setToast] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await api("/products");
        if (active && result.items.length) setProducts(result.items);
      } catch (_) {
        // The bundled catalog keeps the homepage useful while the database connects.
      }
      try {
        const result = await api("/auth/me");
        if (!active) return;
        setUser(result.user);
        if (result.user) {
          const currentCart = await api("/cart");
          if (active) {
            setCart(currentCart.items);
            setCartSummary(currentCart);
            localStorage.removeItem(GUEST_CART_KEY);
          }
        } else {
          setCart(readGuestCart());
        }
      } catch (_) {
        if (active) setCart(readGuestCart());
      }
      try {
        const result = await api("/offers");
        if (active) setOffers(result.offers);
      } catch (_) {
        if (active) setOffers([
          { code: "WELCOME125", name: "First order saving", description: "₹125 off your first order above ₹499." },
          { code: "SPICE20", name: "Indian favourites", description: "20% off Indian dishes, up to ₹150." },
          { code: "FREEDEL", name: "Free delivery", description: "Free delivery on orders above ₹399." }
        ]);
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshCart = async () => {
    if (!user) {
      const items = readGuestCart();
      setCart(items);
      return items;
    }
    const result = await api("/cart");
    setCart(result.items);
    setCartSummary(result);
    return result.items;
  };

  const addProduct = async product => {
    if (cart.some(item => item.restaurant && product.restaurant && item.restaurant !== product.restaurant)) {
      setToast("Your bag can include food from one kitchen at a time.");
      return;
    }
    try {
      if (user) {
        const result = await api("/cart/items", { method: "POST", body: { productId: product.id || product.slug, quantity: 1 } });
        setCart(result.items);
        setCartSummary(result);
      } else {
        const current = readGuestCart();
        const found = current.find(item => item.id === product.id);
        const next = found
          ? current.map(item => item.id === product.id ? { ...item, quantity: Math.min(99, item.quantity + 1) } : item)
          : [...current, { ...product, quantity: 1 }];
        writeGuestCart(next);
        setCart(next);
        setCartSummary(null);
      }
      setToast(product.name + " added to your bag.");
    } catch (error) {
      setToast(error.message);
    }
  };

  const changeQuantity = async (productId, quantity) => {
    if (quantity < 1) return removeProduct(productId);
    try {
      if (user) {
        const result = await api("/cart/items/" + encodeURIComponent(productId), { method: "PATCH", body: { quantity } });
        setCart(result.items);
        setCartSummary(result);
      } else {
        const next = readGuestCart().map(item => item.id === productId ? { ...item, quantity: Math.min(99, quantity) } : item);
        writeGuestCart(next);
        setCart(next);
      }
    } catch (error) {
      setToast(error.message);
    }
  };

  const removeProduct = async productId => {
    try {
      if (user) {
        const result = await api("/cart/items/" + encodeURIComponent(productId), { method: "DELETE" });
        setCart(result.items);
        setCartSummary(result);
      } else {
        const next = readGuestCart().filter(item => item.id !== productId);
        writeGuestCart(next);
        setCart(next);
      }
    } catch (error) {
      setToast(error.message);
    }
  };

  const applyOffer = async code => {
    if (!user) throw new Error("Sign in to save and apply an offer to your account cart.");
    const result = await api("/cart/offer", { method: "POST", body: { code } });
    setCart(result.items);
    setCartSummary(result);
    return result;
  };

  const clearOffer = async () => {
    if (!user) return;
    const result = await api("/cart/offer", { method: "DELETE" });
    setCart(result.items);
    setCartSummary(result);
  };

  const signIn = async (credentials, isRegister) => {
    const result = await api(isRegister ? "/auth/register" : "/auth/login", { method: "POST", body: credentials });
    resetCsrfToken();
    const guestItems = readGuestCart();
    const currentCart = await api("/cart");
    const guestRestaurants = new Set(guestItems.map(item => item.restaurant).filter(Boolean));
    const hasKitchenConflict = guestRestaurants.size > 1 || (currentCart.items.length && guestItems.length
      && currentCart.items[0].restaurant !== guestItems[0].restaurant);
    let guestCartMoved = !hasKitchenConflict;
    if (guestCartMoved && guestItems.length) {
      try {
        await api("/cart/merge", { method: "POST", body: { items: guestItems.map(item => ({ productId: item.id, quantity: item.quantity })) } });
      } catch (_) {
        guestCartMoved = false;
      }
    }
    if (guestCartMoved) {
      localStorage.removeItem(GUEST_CART_KEY);
    }
    setUser(result.user);
    const accountCart = guestCartMoved ? await api("/cart") : currentCart;
    setCart(accountCart.items);
    setCartSummary(accountCart);
    setToast(!guestCartMoved
      ? "Signed in. Your saved bag could not be moved and stays in this browser."
      : "Welcome, " + result.user.name + ".");
    return result.user;
  };

  const signOut = async () => {
    await api("/auth/logout", { method: "POST" });
    resetCsrfToken();
    setUser(null);
    setCart(readGuestCart());
    setCartSummary(null);
    setToast("You are signed out.");
  };

  const value = useMemo(() => ({
    products, setProducts, user, setUser, cart, setCart, cartSummary, setCartSummary,
    offers, toast, setToast, refreshCart, addProduct, changeQuantity, removeProduct,
    applyOffer, clearOffer, signIn, signOut
  }), [products, user, cart, cartSummary, offers, toast]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function App() {
  return <AppProvider><BrowserRouter><AppRoutes /></BrowserRouter></AppProvider>;
}

function AppRoutes() {
  const { toast, user } = useApp();
  const location = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [location.pathname]);
  return <>
    <SiteHeader />
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/menu" element={<MenuPage />} />
      <Route path="/restaurants" element={<MenuPage restaurantsOnly />} />
      <Route path="/offers" element={<OffersPage />} />
      <Route path="/cart" element={<CartPage />} />
      <Route path="/orders" element={<OrdersPage />} />
      <Route path="/account" element={<ProfilePage />} />
      <Route path="/login" element={<AuthPage />} />
      <Route path="/register" element={<AuthPage register />} />
      <Route path="/staff" element={user && ["admin", "employee"].includes(user.role) ? <StaffPage /> : <AuthPage staff />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    <SiteFooter />
    {toast && <div className="toast" role="status">{toast}</div>}
  </>;
}

function SiteHeader() {
  const { cart, user, signOut, setToast } = useApp();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  async function handleSignOut() {
    try { await signOut(); navigate("/"); }
    catch (error) { setToast(error.message); }
  }
  return <header className="site-header">
    <div className="header-inner">
      <Link className="brand" to="/" aria-label="THE MARKETS home"><span className="brand-mark">M</span><span>the markets</span></Link>
      <button className="mobile-menu" type="button" aria-expanded={menuOpen} aria-label="Toggle navigation" onClick={() => setMenuOpen(!menuOpen)}>☰</button>
      <nav className={menuOpen ? "main-nav is-open" : "main-nav"} aria-label="Main navigation">
        <NavLink to="/menu" onClick={() => setMenuOpen(false)}>Explore menu</NavLink>
        <NavLink to="/restaurants" onClick={() => setMenuOpen(false)}>Restaurants</NavLink>
        <NavLink to="/offers" onClick={() => setMenuOpen(false)}>Offers</NavLink>
      </nav>
      <div className="header-actions">
        {user ? <>
          <Link className="header-user" to={user.role === "customer" ? "/account" : "/staff"}><span className="user-dot">{user.name.slice(0, 1).toUpperCase()}</span><span>{user.name.split(" ")[0]}</span></Link>
          <button className="text-button signout-button" type="button" onClick={handleSignOut}>Sign out</button>
        </> : <Link className="text-button signin-button" to="/login">Sign in</Link>}
        <Link className="bag-button" to="/cart" aria-label={`Bag with ${count} items`}><span>Bag</span><span className="bag-count">{count}</span></Link>
      </div>
    </div>
  </header>;
}

function HomePage() {
  const { products, addProduct } = useApp();
  const featured = products.filter(item => item.featured).slice(0, 4);
  const picks = featured.length ? featured : products.slice(0, 4);
  return <main>
    <section className="hero-wrap">
      <div className="hero container">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-dot" /> THE NEIGHBOURHOOD, DELIVERED</span>
          <h1>Good food.<br /><em>Good mood.</em><br />Right on time.</h1>
          <p>Discover thoughtful local kitchens and get the meals you love, made fresh and brought to your door.</p>
          <div className="hero-actions"><Link className="button button-primary" to="/menu">Explore the menu <span>↗</span></Link><Link className="button button-quiet" to="/restaurants">Meet our kitchens</Link></div>
          <div className="hero-proof"><div className="avatar-stack"><span>R</span><span>A</span><span>M</span></div><div><strong>Made with care, close by</strong><small>Local kitchens · Fresh every day</small></div></div>
        </div>
        <div className="hero-art" aria-label="Fresh meal from a local kitchen" role="img">
          <div className="hero-photo" />
          <div className="hero-note note-top"><span>✦</span><div><strong>Freshly made</strong><small>Never rushed</small></div></div>
          <div className="hero-note note-bottom"><span className="delivery-icon">↗</span><div><strong>At your door</strong><small>From kitchens nearby</small></div></div>
          <div className="hero-sparkle">✳</div>
        </div>
      </div>
    </section>
    <section className="category-band container" aria-label="Browse by category">
      <div className="category-intro"><span className="eyebrow">WHAT ARE YOU IN THE MOOD FOR?</span><h2>A little something<br />for every craving.</h2></div>
      <div className="category-list">
        {[["🍛", "Indian"], ["🍕", "Pizza"], ["🥗", "Healthy"], ["🍜", "Chinese"], ["🍰", "Desserts"]].map(([emoji, category]) => <Link className="category-pill" to={`/menu?category=${encodeURIComponent(category)}`} key={category}><span>{emoji}</span><strong>{category}</strong><i>↗</i></Link>)}
      </div>
    </section>
    <section className="section container">
      <div className="section-heading"><div><span className="eyebrow">A FEW LOCAL FAVOURITES</span><h2>Popular around here.</h2></div><Link className="text-link" to="/menu">See the full menu <span>↗</span></Link></div>
      <div className="product-grid">{picks.map(product => <ProductCard key={product.id} product={product} onAdd={() => addProduct(product)} />)}</div>
    </section>
    <section className="story-band">
      <div className="container story-inner"><div className="story-photo" role="img" aria-label="A chef preparing a meal" /><div className="story-copy"><span className="eyebrow">A BETTER WAY TO EAT LOCAL</span><h2>Good things happen when you order close.</h2><p>We bring independent kitchens and hungry neighbours together. Less distance, more flavour, and the kind of food you’ll remember.</p><Link className="button button-light" to="/restaurants">Find your new favourite <span>↗</span></Link></div></div>
    </section>
    <section className="section container offer-section">
      <div className="offer-card"><div><span className="eyebrow">A LITTLE WELCOME FROM US</span><h2>Your first order,<br />on the house a little.</h2><p>Use <strong>WELCOME125</strong> for ₹125 off your first order over ₹499.</p><Link className="button button-primary" to="/menu">Find something delicious <span>↗</span></Link></div><div className="offer-stamp"><span>₹</span><strong>125</strong><small>OFF</small></div></div>
      <div className="promise-grid"><div><span>01</span><strong>Thoughtful kitchens</strong><p>Small teams cooking food they’re proud of.</p></div><div><span>02</span><strong>Easy, honest ordering</strong><p>Clear menus and simple checkout, every time.</p></div><div><span>03</span><strong>Good food, closer</strong><p>More neighbourhood flavour, less waiting.</p></div></div>
    </section>
  </main>;
}

function ProductCard({ product, onAdd }) {
  return <article className="product-card">
    <div className="product-image-wrap"><img src={product.image} alt={product.name} loading="lazy" /><span className={product.vegetarian ? "food-mark veg" : "food-mark nonveg"} title={product.vegetarian ? "Vegetarian" : "Contains meat"}><i /></span>{product.featured && <span className="product-tag">LOCAL FAVOURITE</span>}</div>
    <div className="product-info"><div className="product-meta"><span>{product.restaurant}</span><span className="rating">★ {Number(product.rating).toFixed(1)}</span></div><h3>{product.name}</h3><p>{product.description}</p><div className="product-bottom"><strong>{money(product.pricePaise)}</strong><button type="button" aria-label={`Add ${product.name} to bag`} onClick={onAdd}>＋ <span>Add</span></button></div></div>
  </article>;
}

function MenuPage({ restaurantsOnly = false }) {
  const { products, addProduct } = useApp();
  const location = useLocation();
  const initialCategory = new URLSearchParams(location.search).get("category") || "All";
  const [category, setCategory] = useState(initialCategory);
  const [query, setQuery] = useState("");
  const categories = useMemo(() => ["All", ...new Set(products.map(item => item.category))], [products]);
  const visible = products.filter(product => {
    const text = `${product.name} ${product.restaurant} ${product.category}`.toLowerCase();
    return (category === "All" || product.category === category) && (!query || text.includes(query.toLowerCase()));
  });
  const restaurants = [...new Set(visible.map(product => product.restaurant))];
  return <main className="page-main container">
    <div className="page-intro"><span className="eyebrow">{restaurantsOnly ? "KITCHENS IN YOUR NEIGHBOURHOOD" : "MADE FRESH, CHOSEN BY YOU"}</span><h1>{restaurantsOnly ? "Meet the kitchens." : "Find something lovely."}</h1><p>Good food from independent kitchens, ready when you are.</p></div>
    <form className="menu-search" onSubmit={event => event.preventDefault()}><label className="sr-only" htmlFor="menu-query">Search dishes and restaurants</label><span>⌕</span><input id="menu-query" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search dishes, kitchens, flavours..." /><button type="button" onClick={() => setQuery("")}>Clear</button></form>
    <div className="filter-row" aria-label="Filter by category">{categories.map(item => <button key={item} type="button" className={category === item ? "filter-chip active" : "filter-chip"} onClick={() => setCategory(item)}>{item}</button>)}</div>
    {restaurantsOnly ? restaurants.map(restaurant => <section className="restaurant-group" key={restaurant}><div className="section-heading"><div><span className="eyebrow">NEIGHBOURHOOD KITCHEN</span><h2>{restaurant}</h2></div><span className="restaurant-hours">● Open today · 25–40 min</span></div><div className="product-grid">{visible.filter(product => product.restaurant === restaurant).map(product => <ProductCard key={product.id} product={product} onAdd={() => addProduct(product)} />)}</div></section>) : <div className="product-grid menu-grid">{visible.map(product => <ProductCard key={product.id} product={product} onAdd={() => addProduct(product)} />)}</div>}
    {!visible.length && <div className="empty-state"><span>⌕</span><h2>No dishes found</h2><p>Try a different search or category.</p><button className="button button-primary" type="button" onClick={() => { setQuery(""); setCategory("All"); }}>Clear filters</button></div>}
  </main>;
}

function OffersPage() {
  const { offers } = useApp();
  return <main className="page-main container"><div className="page-intro"><span className="eyebrow">A LITTLE EXTRA GOODNESS</span><h1>Lovely little offers.</h1><p>Use a code at checkout and make a good meal even better.</p></div><div className="offers-grid">{offers.map(offer => <article className="offer-tile" key={offer.code}><span className="eyebrow">THE MARKETS TREAT</span><h2>{offer.name}</h2><p>{offer.description}</p><div className="offer-code"><span>{offer.code}</span><Link to="/menu">Order now ↗</Link></div></article>)}</div></main>;
}

function CartPage() {
  const { cart, user, cartSummary, products, changeQuantity, removeProduct, applyOffer, clearOffer, setToast, refreshCart } = useApp();
  const [offerCode, setOfferCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState(null);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState(user ? user.phone : "");
  const [instructions, setInstructions] = useState("");
  useEffect(() => { if (user) refreshCart().catch(error => setToast(error.message)); }, [user]);
  const normalizedCart = cart.map(item => ({ ...products.find(product => product.id === item.id || product.id === item.slug), ...item }));
  const subtotal = normalizedCart.reduce((sum, item) => sum + (item.pricePaise || 0) * item.quantity, 0);
  const totals = cartSummary && user ? cartSummary.totals : {
    subtotalPaise: subtotal,
    discountPaise: subtotal >= 50000 ? 5000 : 0,
    deliveryFeePaise: subtotal ? 2900 : 0,
    taxPaise: Math.round((subtotal - (subtotal >= 50000 ? 5000 : 0)) * 0.05),
    totalPaise: subtotal - (subtotal >= 50000 ? 5000 : 0) + (subtotal ? 2900 : 0) + Math.round((subtotal - (subtotal >= 50000 ? 5000 : 0)) * 0.05)
  };
  async function checkout(event) {
    event.preventDefault();
    if (!user) return setToast("Sign in or create an account to place your order.");
    setBusy(true);
    try {
      const result = await api("/orders", { method: "POST", body: { address, phone, instructions, paymentMethod: "cod" } });
      setOrder(result.order);
      await refreshCart();
    } catch (error) {
      setToast(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function submitOffer(event) {
    event.preventDefault();
    try {
      await applyOffer(offerCode);
      setToast("Offer applied.");
    } catch (error) {
      setToast(error.message);
    }
  }
  if (order) return <main className="page-main container"><div className="success-panel"><div className="success-icon">✓</div><span className="eyebrow">ORDER PLACED</span><h1>That’s on its way.</h1><p>Order <strong>{order.orderNumber}</strong> is confirmed. Pay cash when it arrives.</p><div className="success-actions"><Link className="button button-primary" to="/orders">Track your order</Link><Link className="button button-quiet" to="/menu">Keep exploring</Link></div></div></main>;
  return <main className="page-main container cart-page"><div className="page-intro"><span className="eyebrow">YOUR NEXT GOOD MEAL</span><h1>Your bag.</h1><p>A few lovely things, headed your way.</p></div>
    {!normalizedCart.length ? <div className="empty-state"><span>⌑</span><h2>Your bag is taking a little break.</h2><p>Find a local favourite and we’ll keep it here.</p><Link className="button button-primary" to="/menu">Explore the menu</Link></div> : <div className="checkout-layout">
      <section className="cart-items-panel"><div className="panel-heading"><h2>In your bag <span>({normalizedCart.length})</span></h2><Link to="/menu">Add something else ↗</Link></div>
        {normalizedCart.map(item => <article className="cart-item" key={item.id}><img src={item.image} alt=""/><div className="cart-item-copy"><span className="product-kitchen">{item.restaurant}</span><h3>{item.name}</h3><strong>{money(item.pricePaise)}</strong><button className="remove-link" type="button" onClick={() => removeProduct(item.id)}>Remove</button></div><div className="quantity-control"><button aria-label="Decrease quantity" type="button" onClick={() => changeQuantity(item.id, item.quantity - 1)}>−</button><span>{item.quantity}</span><button aria-label="Increase quantity" type="button" onClick={() => changeQuantity(item.id, item.quantity + 1)}>＋</button></div></article>)}
        {user && <form className="coupon-form" onSubmit={submitOffer}><label htmlFor="coupon-code">Have a little code?</label><div><input id="coupon-code" value={offerCode} onChange={event => setOfferCode(event.target.value.toUpperCase())} placeholder="e.g. WELCOME125" maxLength={32}/><button className="button button-outline" type="submit">Apply</button></div>{cartSummary?.offer && <p className="applied-offer">✓ {cartSummary.offer.code} applied <button type="button" onClick={clearOffer}>Remove</button></p>}{cartSummary?.offerMessage && <p className="field-note">{cartSummary.offerMessage}</p>}</form>}
        {!user && <div className="signin-nudge"><span>↗</span><p>Sign in to save your bag and use a special offer.</p><Link to="/login">Sign in</Link></div>}
      </section>
      <aside className="checkout-card"><h2>Good things, totalled.</h2><div className="price-line"><span>Subtotal</span><span>{money(totals.subtotalPaise)}</span></div>{totals.discountPaise > 0 && <div className="price-line discount-line"><span>Neighbourhood saving</span><span>−{money(totals.discountPaise)}</span></div>}<div className="price-line"><span>Delivery</span><span>{totals.deliveryFeePaise ? money(totals.deliveryFeePaise) : "—"}</span></div><div className="price-line"><span>Taxes</span><span>{money(totals.taxPaise)}</span></div><div className="price-total"><span>Total</span><strong>{money(totals.totalPaise)}</strong></div>
        <form className="delivery-form" onSubmit={checkout}><h3>Where should we bring it?</h3><label htmlFor="delivery-address">Delivery address</label><textarea id="delivery-address" value={address} onChange={event => setAddress(event.target.value)} placeholder="Building, street, area and city" required minLength={8} maxLength={500}/><label htmlFor="delivery-phone">Phone number</label><input id="delivery-phone" type="tel" value={phone} onChange={event => setPhone(event.target.value)} required/><label htmlFor="delivery-notes">Delivery note <span>Optional</span></label><input id="delivery-notes" value={instructions} onChange={event => setInstructions(event.target.value)} maxLength={500} placeholder="Door code, landmark…"/><button className="button button-primary checkout-submit" disabled={busy} type="submit">{busy ? "Placing your order…" : user ? "Place order · Pay on delivery" : "Sign in to checkout"}</button>{!user && <Link className="checkout-signin" to="/login">New here? Create an account</Link>}<p className="secure-note">⌑ Secure checkout · Cash on delivery</p></form>
      </aside>
    </div>}
  </main>;
}

function AuthPage({ register = false, staff = false }) {
  const { signIn, setToast } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const [form, setForm] = useState({ name: "", phone: "", email: "", password: "", role: staff ? "admin" : "customer", remember: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signIn(form, register);
      navigate(staff ? "/staff" : params.get("next") || "/account", { replace: true });
    } catch (issue) {
      setError(issue.message);
      setToast("");
    } finally {
      setBusy(false);
    }
  }
  return <main className="auth-layout container"><div className="auth-aside"><span className="eyebrow">A PLACE AT OUR TABLE</span><h1>{register ? "A good meal starts here." : "Welcome back to good."}</h1><p>{register ? "Create your account, save your favourites, and find your next local favourite." : "Your favourite kitchens and the meals you love are just a sign-in away."}</p><div className="auth-aside-art"><span>Good food</span><i>✳</i><strong>Good people</strong></div></div>
    <form className="auth-card" onSubmit={submit}><span className="eyebrow">{staff ? "TEAM SIGN IN" : register ? "CREATE YOUR ACCOUNT" : "YOUR TABLE IS WAITING"}</span><h2>{register ? "Come on in." : "Let’s get you in."}</h2><p>{register ? "A few details and you’re all set." : "Enter the details linked to your account."}</p>
      {register && <><label htmlFor="auth-name">Full name</label><input id="auth-name" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} minLength={2} maxLength={80} autoComplete="name" required/><label htmlFor="auth-phone">Phone number</label><input id="auth-phone" type="tel" value={form.phone} onChange={event => setForm({ ...form, phone: event.target.value })} autoComplete="tel" required/></>}
      {staff && <><label htmlFor="auth-role">Team role</label><select id="auth-role" value={form.role} onChange={event => setForm({ ...form, role: event.target.value })}><option value="admin">Administrator</option><option value="employee">Restaurant team</option></select></>}
      <label htmlFor="auth-email">Email address</label><input id="auth-email" type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} autoComplete="email" required/>
      <label htmlFor="auth-password">Password</label><input id="auth-password" type="password" value={form.password} onChange={event => setForm({ ...form, password: event.target.value })} minLength={register ? 12 : 1} maxLength={72} autoComplete={register ? "new-password" : "current-password"} required/>
      {!register && <label className="remember-check"><input type="checkbox" checked={form.remember} onChange={event => setForm({ ...form, remember: event.target.checked })}/><span>Keep me signed in</span></label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary auth-submit" type="submit" disabled={busy}>{busy ? "One moment…" : register ? "Create my account" : "Sign in"}</button>
      <p className="auth-switch">{staff ? <Link to="/login">Customer sign in</Link> : register ? <>Already have an account? <Link to="/login">Sign in</Link></> : <>New to THE MARKETS? <Link to="/register">Create an account</Link></>}</p>
    </form>
  </main>;
}

function OrdersPage() {
  const { user, setToast } = useApp();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!user) { setLoading(false); return; }
    api("/orders").then(result => setOrders(result.orders)).catch(error => setToast(error.message)).finally(() => setLoading(false));
  }, [user]);
  if (!user) return <SignInPrompt heading="Your orders live here." copy="Sign in to see order updates and past favourites." />;
  return <main className="page-main container"><div className="page-intro"><span className="eyebrow">FROM OUR KITCHEN TO YOUR DOOR</span><h1>Your orders.</h1><p>Every good meal, all in one place.</p></div>{loading ? <p className="loading-line">Gathering your orders…</p> : orders.length ? <div className="order-list">{orders.map(order => <OrderCard order={order} key={order.id}/>)}</div> : <div className="empty-state"><span>⌑</span><h2>No orders yet</h2><p>Your next favourite could be one tap away.</p><Link className="button button-primary" to="/menu">Find a meal</Link></div>}</main>;
}

function OrderCard({ order }) {
  const [expanded, setExpanded] = useState(false);
  return <article className="order-card"><button className="order-head" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><div><span className="eyebrow">{order.createdAt ? new Date(order.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "RECENT ORDER"}</span><h2>{order.orderNumber}</h2></div><span className={`status-badge status-${order.status}`}>{order.status.replaceAll("_", " ")}</span><strong>{money(order.totals.totalPaise)}</strong><span className="order-chevron">{expanded ? "−" : "+"}</span></button>{expanded && <div className="order-details"><ul>{order.items.map((item, index) => <li key={item.productId + index}><span>{item.quantity} × {item.name}</span><span>{money(item.pricePaise * item.quantity)}</span></li>)}</ul><p>Delivering to: {order.address}</p><small>Cash on delivery · {order.phone}</small></div>}</article>;
}

function ProfilePage() {
  const { user, setToast, setUser } = useApp();
  const [profile, setProfile] = useState(user);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) api("/profile").then(result => setProfile(result.profile)).catch(error => setToast(error.message)); }, [user]);
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await api("/profile", { method: "PATCH", body: profile });
      setUser({ ...user, ...result.profile });
      setProfile(result.profile);
      setToast("Your details are saved.");
    } catch (error) { setToast(error.message); }
    finally { setBusy(false); }
  }
  if (!user) return <SignInPrompt heading="Make it yours." copy="Sign in to manage your account and saved details." />;
  return <main className="page-main container"><div className="page-intro"><span className="eyebrow">YOUR LITTLE CORNER</span><h1>Account details.</h1><p>Keep your details up to date for an easy checkout.</p></div><form className="profile-card" onSubmit={save}><div className="profile-avatar">{user.name.slice(0, 1).toUpperCase()}</div><div><span className="eyebrow">SIGNED IN AS</span><h2>{user.email}</h2></div><label htmlFor="profile-name">Name</label><input id="profile-name" value={profile?.name || ""} onChange={event => setProfile({ ...profile, name: event.target.value })} required minLength={2} maxLength={80}/><label htmlFor="profile-phone">Phone</label><input id="profile-phone" type="tel" value={profile?.phone || ""} onChange={event => setProfile({ ...profile, phone: event.target.value })} required/><div><button className="button button-primary" disabled={busy}>{busy ? "Saving…" : "Save my details"}</button></div></form><div className="account-links"><Link to="/orders">View my orders ↗</Link><Link to="/cart">Back to my bag ↗</Link></div></main>;
}

function StaffPage() {
  const { user, setToast } = useApp();
  const isAdmin = user.role === "admin";
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState({ slug: "", name: "", restaurant: "", category: "", description: "", price: "", image: "", vegetarian: true, featured: false, available: true });
  async function loadOrders() {
    const result = await api("/admin/orders");
    setOrders(result.orders);
  }
  async function loadProducts() {
    const result = await api("/admin/products");
    setProducts(result.products);
  }
  useEffect(() => {
    Promise.all([loadOrders(), isAdmin ? loadProducts() : Promise.resolve()])
      .catch(error => setToast(error.message))
      .finally(() => setLoading(false));
  }, []);
  async function updateStatus(order, status) {
    try {
      await api(`/admin/orders/${order.id}/status`, { method: "PATCH", body: { status } });
      await loadOrders();
      setToast("Order status updated.");
    } catch (error) { setToast(error.message); }
  }
  function beginEdit(product) {
    setEditingId(product.databaseId);
    setDraft({
      slug: product.slug,
      name: product.name,
      restaurant: product.restaurant,
      category: product.category,
      description: product.description,
      price: (product.pricePaise / 100).toFixed(2),
      image: product.image,
      vegetarian: product.vegetarian,
      featured: product.featured,
      available: product.available
    });
  }
  function resetDraft() {
    setEditingId(null);
    setDraft({ slug: "", name: "", restaurant: "", category: "", description: "", price: "", image: "", vegetarian: true, featured: false, available: true });
  }
  async function saveProduct(event) {
    event.preventDefault();
    setSavingProduct(true);
    const body = {
      slug: draft.slug,
      name: draft.name,
      restaurant: draft.restaurant,
      category: draft.category,
      description: draft.description,
      pricePaise: Math.round(Number(draft.price) * 100),
      image: draft.image,
      vegetarian: draft.vegetarian,
      featured: draft.featured,
      available: draft.available
    };
    try {
      await api(editingId ? `/admin/products/${editingId}` : "/admin/products", { method: editingId ? "PATCH" : "POST", body });
      await loadProducts();
      resetDraft();
      setToast(editingId ? "Menu item updated." : "Menu item added.");
    } catch (error) {
      setToast(error.message);
    } finally {
      setSavingProduct(false);
    }
  }
  async function toggleAvailability(product) {
    try {
      await api(`/admin/products/${product.databaseId}`, {
        method: "PATCH",
        body: {
          slug: product.slug,
          name: product.name,
          restaurant: product.restaurant,
          category: product.category,
          description: product.description,
          pricePaise: product.pricePaise,
          image: product.image,
          vegetarian: product.vegetarian,
          featured: product.featured,
          available: !product.available
        }
      });
      await loadProducts();
      setToast(product.available ? "Menu item hidden." : "Menu item is available again.");
    } catch (error) { setToast(error.message); }
  }
  const slugFromName = value => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  return <main className="page-main container">
    <div className="page-intro"><span className="eyebrow">THE KITCHEN DESK</span><h1>Order board.</h1><p>Keep today’s orders moving smoothly.</p></div>
    {loading ? <p className="loading-line">Loading the order board…</p> : <div className="staff-orders">{orders.map(order => <article className="staff-order" key={order.id}><div><span className="eyebrow">{order.orderNumber}</span><h2>{order.customer.name}</h2><p>{order.items.map(item => `${item.quantity} × ${item.name}`).join(" · ")}</p><small>{order.address} · {order.phone}</small></div><div className="staff-order-actions"><strong>{money(order.totals.totalPaise)}</strong><label className="sr-only" htmlFor={`status-${order.id}`}>Update order {order.orderNumber} status</label><select id={`status-${order.id}`} value={order.status} onChange={event => updateStatus(order, event.target.value)}><option value="confirmed">Confirmed</option><option value="preparing">Preparing</option><option value="out_for_delivery">Out for delivery</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select></div></article>)}{!orders.length && <div className="empty-state"><span>⌑</span><h2>No orders on the board</h2><p>New customer orders will appear here.</p></div>}</div>}
    {isAdmin && <section className="admin-products-section"><div className="page-intro"><span className="eyebrow">MENU MANAGEMENT</span><h2>{editingId ? "Edit a dish." : "Add a dish."}</h2><p>Keep the restaurant menu fresh and available.</p></div>
      <div className="product-admin-grid"><form className="product-admin-form" onSubmit={saveProduct}>
        <label htmlFor="product-name">Dish name</label><input id="product-name" value={draft.name} onChange={event => setDraft(current => ({ ...current, name: event.target.value, ...(!editingId ? { slug: slugFromName(event.target.value) } : {}) }))} required minLength={2} maxLength={120}/>
        <label htmlFor="product-slug">Menu ID</label><input id="product-slug" value={draft.slug} onChange={event => setDraft({ ...draft, slug: event.target.value })} required pattern="[a-z0-9-]{2,80}" maxLength={80}/>
        <div className="product-admin-pair"><div><label htmlFor="product-restaurant">Restaurant</label><input id="product-restaurant" value={draft.restaurant} onChange={event => setDraft({ ...draft, restaurant: event.target.value })} required maxLength={120}/></div><div><label htmlFor="product-category">Category</label><input id="product-category" value={draft.category} onChange={event => setDraft({ ...draft, category: event.target.value })} required maxLength={80}/></div></div>
        <div className="product-admin-pair"><div><label htmlFor="product-price">Price (₹)</label><input id="product-price" type="number" min="0.01" max="100000" step="0.01" value={draft.price} onChange={event => setDraft({ ...draft, price: event.target.value })} required/></div><div className="product-admin-flags"><label className="product-vegetarian"><input type="checkbox" checked={draft.vegetarian} onChange={event => setDraft({ ...draft, vegetarian: event.target.checked })}/> Vegetarian</label><label className="product-vegetarian"><input type="checkbox" checked={draft.featured} onChange={event => setDraft({ ...draft, featured: event.target.checked })}/> Featured</label></div></div>
        <label htmlFor="product-image">Image URL</label><input id="product-image" type="url" value={draft.image} onChange={event => setDraft({ ...draft, image: event.target.value })} maxLength={2000}/>
        <label htmlFor="product-description">Description</label><textarea id="product-description" rows="3" value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} maxLength={400}/>
        <div className="product-admin-actions"><button className="button button-primary" disabled={savingProduct}>{savingProduct ? "Saving…" : editingId ? "Save changes" : "Add to menu"}</button>{editingId && <button className="button button-quiet" type="button" onClick={resetDraft}>Cancel edit</button>}</div>
      </form><div className="admin-product-list">{products.map(product => <article className="admin-product-row" key={product.databaseId}><div><strong>{product.name}</strong><span>{product.restaurant} · {money(product.pricePaise)}</span><small>{product.available ? "Available" : "Hidden"}</small></div><div><button className="text-button" type="button" onClick={() => beginEdit(product)}>Edit</button><button className="text-button" type="button" onClick={() => toggleAvailability(product)}>{product.available ? "Hide" : "Show"}</button></div></article>)}</div></div>
    </section>}
  </main>;
}

function SignInPrompt({ heading, copy }) {
  return <main className="page-main container"><div className="empty-state"><span>✳</span><h1>{heading}</h1><p>{copy}</p><Link className="button button-primary" to="/login">Sign in to continue</Link></div></main>;
}

function NotFoundPage() {
  return <main className="page-main container"><div className="empty-state"><span>⌕</span><h1>This page wandered off.</h1><p>Let’s find you something delicious instead.</p><Link className="button button-primary" to="/">Back home</Link></div></main>;
}

function SiteFooter() {
  return <footer className="site-footer"><div className="footer-main container"><div className="footer-brand"><Link className="brand" to="/"><span className="brand-mark">M</span><span>the markets</span></Link><p>Neighbourhood kitchens, good food, and a little more joy at your table.</p></div><div><span className="eyebrow">EXPLORE</span><Link to="/menu">The menu</Link><Link to="/restaurants">Our kitchens</Link><Link to="/offers">Little offers</Link></div><div><span className="eyebrow">YOUR MARKETS</span><Link to="/account">Your account</Link><Link to="/orders">Your orders</Link><Link to="/cart">Your bag</Link></div><div className="footer-note"><span>Good food, closer.</span><span>Made with care, for your neighbourhood.</span></div></div><div className="footer-bottom container"><span>© 2026 THE MARKETS</span><span>Independent kitchens · Local favourites</span></div></footer>;
}

function money(paise) {
  const amount = Number(paise || 0) / 100;
  return "₹" + amount.toLocaleString("en-IN", { maximumFractionDigits: amount % 1 ? 2 : 0 });
}

export default App;
