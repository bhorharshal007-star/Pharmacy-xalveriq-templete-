ALTER TABLE inventory_items ADD COLUMN selling_paise INTEGER CHECK(selling_paise BETWEEN 0 AND 1000000000);
ALTER TABLE published_inventory_items ADD COLUMN selling_paise INTEGER CHECK(selling_paise BETWEEN 0 AND 1000000000);
