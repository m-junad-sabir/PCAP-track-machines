ALTER TABLE manufacturers
  ADD CONSTRAINT manufacturers_id_district_unique UNIQUE (id, district_id);

CREATE TABLE machine_bookings (
  id               serial PRIMARY KEY,
  district_id      int NOT NULL REFERENCES districts(id),
  manufacturer_id  int NOT NULL,
  farmer_name      text NOT NULL CHECK (btrim(farmer_name) <> ''),
  farmer_cnic      text NOT NULL CHECK (btrim(farmer_cnic) <> ''),
  machine_quantity int NOT NULL CHECK (machine_quantity > 0),
  status           text NOT NULL DEFAULT 'booked'
                   CHECK (status IN ('booked', 'allocated', 'delivered', 'cancelled')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT machine_bookings_manufacturer_district_fk
    FOREIGN KEY (manufacturer_id, district_id) REFERENCES manufacturers(id, district_id)
);

CREATE INDEX machine_bookings_district_manufacturer_idx
  ON machine_bookings (district_id, manufacturer_id);
