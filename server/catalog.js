"use strict";

const { Offer, Product } = require("./models");

const products = [
  { slug: "butter-chicken", name: "Butter Chicken", restaurant: "The Spice Route", category: "Indian", description: "Slow-simmered tomato gravy, cream and warming spices.", pricePaise: 34900, image: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=85", vegetarian: false, rating: 4.9, featured: true },
  { slug: "veg-biryani", name: "Garden Veg Biryani", restaurant: "The Spice Route", category: "Biryani", description: "Fragrant basmati rice layered with seasonal vegetables.", pricePaise: 27900, image: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=85", rating: 4.8, featured: true },
  { slug: "paneer-tikka", name: "Paneer Tikka Bowl", restaurant: "The Spice Route", category: "Indian", description: "Charred paneer, fresh salad and mint yogurt.", pricePaise: 24900, image: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=85", rating: 4.7 },
  { slug: "chicken-biryani", name: "Chicken Dum Biryani", restaurant: "The Spice Route", category: "Biryani", description: "Aromatic dum-cooked rice with tender chicken.", pricePaise: 32900, image: "https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=85", vegetarian: false, rating: 4.9, featured: true },
  { slug: "margherita-pizza", name: "Margherita Pizza", restaurant: "Pizza Corner", category: "Pizza", description: "Stone-baked crust, basil, mozzarella and tomato.", pricePaise: 29900, image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=85", rating: 4.8, featured: true },
  { slug: "farmhouse-pizza", name: "Farmhouse Pizza", restaurant: "Pizza Corner", category: "Pizza", description: "Roasted peppers, onion, mushrooms and mozzarella.", pricePaise: 37900, image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=85", rating: 4.7 },
  { slug: "masala-dosa", name: "Masala Dosa", restaurant: "South Indian Kitchen", category: "South Indian", description: "Crisp rice crepe, spiced potato and coconut chutney.", pricePaise: 19900, image: "https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=900&q=85", rating: 4.8 },
  { slug: "veg-hakka-noodles", name: "Veg Hakka Noodles", restaurant: "Golden Wok", category: "Chinese", description: "Wok-tossed noodles with crunchy vegetables.", pricePaise: 22900, image: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=85", rating: 4.6 },
  { slug: "classic-veg-burger", name: "Classic Veg Burger", restaurant: "Burger Junction", category: "Burgers", description: "Crispy garden patty, lettuce and house sauce.", pricePaise: 24900, image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85", rating: 4.7 },
  { slug: "garden-salad", name: "Green Garden Bowl", restaurant: "Green Bowl", category: "Healthy", description: "Avocado, grains, greens and lemon tahini.", pricePaise: 19900, image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=85", rating: 4.9, featured: true },
  { slug: "chocolate-brownie", name: "Warm Chocolate Brownie", restaurant: "Sweet Treats", category: "Desserts", description: "Fudgy cocoa brownie baked fresh each day.", pricePaise: 14900, image: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=85", rating: 4.8 },
  { slug: "cold-coffee", name: "Cold Coffee", restaurant: "City Cafe", category: "Beverages", description: "Slow-brewed coffee blended with chilled milk.", pricePaise: 12900, image: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=85", rating: 4.6 }
];

const offers = [
  { code: "WELCOME125", name: "First order saving", description: "₹125 off your first order above ₹499.", discount_type: "fixed", discount_value: 12500, max_discount_paise: 12500, minimum_subtotal_paise: 49900, first_order_only: true },
  { code: "SPICE20", name: "Indian favourites", description: "20% off Indian dishes, up to ₹150.", discount_type: "percent", discount_value: 20, max_discount_paise: 15000, eligible_category: "Indian" },
  { code: "FREEDEL", name: "Free delivery", description: "Free delivery on orders above ₹399.", discount_type: "free_delivery", minimum_subtotal_paise: 39900 }
];

async function ensureCatalog() {
  if (!await Product.exists({})) {
    try {
      await Product.insertMany(products, { ordered: false });
    } catch (error) {
      if (!error.writeErrors && error.code !== 11000) throw error;
    }
  }
  if (!await Offer.exists({})) {
    try {
      await Offer.insertMany(offers, { ordered: false });
    } catch (error) {
      if (!error.writeErrors && error.code !== 11000) throw error;
    }
  }
}

module.exports = { ensureCatalog, offers, products };
