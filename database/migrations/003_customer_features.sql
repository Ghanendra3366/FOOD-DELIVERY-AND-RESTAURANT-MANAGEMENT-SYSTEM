CREATE TABLE offers (
  code varchar(32) PRIMARY KEY,
  name varchar(120) NOT NULL,
  description varchar(300) NOT NULL,
  discount_type varchar(24) NOT NULL CHECK (discount_type IN ('fixed', 'percent', 'free_delivery')),
  discount_value integer NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  max_discount_paise integer NOT NULL DEFAULT 0 CHECK (max_discount_paise >= 0),
  minimum_subtotal_paise integer NOT NULL DEFAULT 0 CHECK (minimum_subtotal_paise >= 0),
  eligible_category varchar(80),
  first_order_only boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true
);

INSERT INTO offers (
  code, name, description, discount_type, discount_value, max_discount_paise,
  minimum_subtotal_paise, eligible_category, first_order_only
) VALUES
  ('WELCOME125', 'First order saving', '₹125 off your first order above ₹499.', 'fixed', 12500, 12500, 49900, NULL, true),
  ('SPICE20', 'Indian favourites', '20% off Indian menu items, up to ₹150.', 'percent', 20, 15000, 0, 'Indian', false),
  ('FREEDEL', 'Free delivery', 'Free delivery on orders above ₹399.', 'free_delivery', 0, 0, 39900, NULL, false)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS offer_code varchar(32) REFERENCES offers(code) ON DELETE SET NULL;

CREATE TABLE customer_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label varchar(40) NOT NULL,
  recipient varchar(80) NOT NULL,
  address varchar(500) NOT NULL,
  phone varchar(24) NOT NULL,
  city varchar(100) NOT NULL,
  postal_code varchar(16) NOT NULL,
  address_type varchar(20) NOT NULL CHECK (address_type IN ('Home', 'Work', 'Other')),
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_addresses_user_idx ON customer_addresses (user_id, created_at);
CREATE UNIQUE INDEX customer_addresses_one_default_idx ON customer_addresses (user_id) WHERE is_default;

CREATE TABLE cart_offers (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  offer_code varchar(32) NOT NULL REFERENCES offers(code),
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wishlist_items (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_item_id varchar(80) NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, food_item_id)
);

CREATE TABLE customer_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_item_id varchar(80) NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body varchar(1000) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, food_item_id)
);

CREATE TABLE customer_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind varchar(40) NOT NULL,
  title varchar(120) NOT NULL,
  message varchar(500) NOT NULL,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX customer_notifications_user_idx ON customer_notifications (user_id, created_at DESC);

CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  category varchar(40) NOT NULL CHECK (category IN ('Order', 'Delivery', 'Payment', 'Account', 'Food quality', 'Other')),
  message varchar(2000) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_user_idx ON support_tickets (user_id, created_at DESC);
