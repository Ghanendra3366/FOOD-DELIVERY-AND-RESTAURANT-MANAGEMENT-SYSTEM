CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL,
  email varchar(254) NOT NULL UNIQUE,
  password_hash text NOT NULL,
  phone varchar(24) NOT NULL,
  role varchar(20) NOT NULL DEFAULT 'customer' CHECK (role = 'customer'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_sessions (
  sid varchar NOT NULL PRIMARY KEY,
  sess json NOT NULL,
  expire timestamp(6) NOT NULL
);
CREATE INDEX user_sessions_expire_idx ON user_sessions (expire);

CREATE TABLE rate_limits (
  key_hash char(64) PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0)
);

CREATE TABLE food_items (
  id varchar(80) PRIMARY KEY,
  name varchar(120) NOT NULL,
  restaurant varchar(120) NOT NULL,
  price_rupees integer NOT NULL CHECK (price_rupees > 0),
  image_url text NOT NULL DEFAULT '',
  available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO food_items (id, name, restaurant, price_rupees, image_url) VALUES
  ('butter-chicken', 'Butter Chicken', 'The Spice Route', 349, 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=80'),
  ('veg-biryani', 'Veg Biryani', 'The Spice Route', 279, 'https://images.unsplash.com/photo-1589302168068-964664d93dc0?auto=format&fit=crop&w=900&q=80'),
  ('margherita-pizza', 'Margherita Pizza', 'Pizza Corner', 299, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80'),
  ('farmhouse-pizza', 'Farmhouse Pizza', 'Pizza Corner', 379, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80'),
  ('pesto-veg-pizza', 'Pesto Veg Pizza', 'Pizza Corner', 349, 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=80');

CREATE TABLE cart_items (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_item_id varchar(80) NOT NULL REFERENCES food_items(id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, food_item_id)
);
CREATE INDEX cart_items_user_id_idx ON cart_items (user_id);

CREATE SEQUENCE order_number_seq START 10001;
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number varchar(20) NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id),
  status varchar(24) NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'preparing', 'out_for_delivery', 'delivered', 'cancelled')),
  payment_method varchar(24) NOT NULL DEFAULT 'cod' CHECK (payment_method = 'cod'),
  delivery_address varchar(500) NOT NULL,
  delivery_phone varchar(24) NOT NULL,
  delivery_instructions varchar(500) NOT NULL DEFAULT '',
  subtotal_paise integer NOT NULL CHECK (subtotal_paise > 0),
  discount_paise integer NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  delivery_fee_paise integer NOT NULL CHECK (delivery_fee_paise >= 0),
  tax_paise integer NOT NULL CHECK (tax_paise >= 0),
  total_paise integer NOT NULL CHECK (total_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_user_created_idx ON orders (user_id, created_at DESC);

CREATE TABLE order_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id varchar(80) NOT NULL,
  product_name varchar(120) NOT NULL,
  restaurant_name varchar(120) NOT NULL,
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  image_url text NOT NULL DEFAULT ''
);
CREATE INDEX order_items_order_id_idx ON order_items (order_id);
