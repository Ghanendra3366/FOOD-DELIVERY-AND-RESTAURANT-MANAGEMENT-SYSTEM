ALTER TABLE food_items
  ADD COLUMN IF NOT EXISTS category varchar(80) NOT NULL DEFAULT 'Other';

UPDATE food_items
SET category = CASE
  WHEN id = 'butter-chicken' THEN 'Indian'
  WHEN id = 'veg-biryani' THEN 'Biryani'
  WHEN id IN ('margherita-pizza', 'farmhouse-pizza', 'pesto-veg-pizza') THEN 'Pizza'
  ELSE category
END;

INSERT INTO food_items (id, name, restaurant, price_rupees, category, image_url) VALUES
  ('paneer-tikka', 'Paneer Tikka', 'The Spice Route', 249, 'Indian', 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=80'),
  ('dal-makhani', 'Dal Makhani', 'The Spice Route', 229, 'Indian', 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=80'),
  ('chicken-biryani', 'Chicken Biryani', 'The Spice Route', 329, 'Biryani', 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=80'),
  ('masala-dosa', 'Masala Dosa', 'South Indian Kitchen', 199, 'South Indian', 'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=900&q=80'),
  ('veg-hakka-noodles', 'Veg Hakka Noodles', 'Golden Wok', 229, 'Chinese', 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=900&q=80'),
  ('classic-veg-burger', 'Classic Veg Burger', 'Burger Junction', 249, 'Burgers', 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80'),
  ('garden-salad', 'Garden Salad', 'Green Bowl', 199, 'Healthy', 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80'),
  ('chocolate-brownie', 'Chocolate Brownie', 'Sweet Treats', 149, 'Desserts', 'https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=80'),
  ('cold-coffee', 'Cold Coffee', 'City Cafe', 129, 'Beverages', 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80'),
  ('samosa', 'Vegetable Samosa', 'Street Snacks', 49, 'Snacks', 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=80')
ON CONFLICT (id) DO NOTHING;
