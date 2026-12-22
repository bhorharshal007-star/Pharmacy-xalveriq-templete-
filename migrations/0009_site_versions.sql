ALTER TABLE profiles ADD COLUMN social_url TEXT;
ALTER TABLE profiles ADD COLUMN cover_media_id TEXT REFERENCES media(id);
ALTER TABLE profiles ADD COLUMN gallery1_media_id TEXT REFERENCES media(id);
ALTER TABLE profiles ADD COLUMN gallery2_media_id TEXT REFERENCES media(id);
ALTER TABLE media ADD COLUMN object_key TEXT;
ALTER TABLE pharmacies ADD COLUMN template TEXT NOT NULL DEFAULT 'sharma' CHECK(template IN ('sharma','hospital'));
ALTER TABLE inventory_items ADD COLUMN generic_name TEXT;
ALTER TABLE inventory_items ADD COLUMN category TEXT;
ALTER TABLE inventory_items ADD COLUMN internal_notes TEXT;
ALTER TABLE inventory_items ADD COLUMN purchase_paise INTEGER CHECK(purchase_paise>=0);
ALTER TABLE published_inventory_items ADD COLUMN generic_name TEXT;
ALTER TABLE published_inventory_items ADD COLUMN category TEXT;
CREATE INDEX inventory_filter ON inventory_items(pharmacy_id,active,category,manufacturer);
CREATE INDEX inventory_maker ON inventory_items(pharmacy_id,manufacturer);
CREATE TABLE site_versions(
 publication_id TEXT PRIMARY KEY REFERENCES inventory_publications(id),
 pharmacy_id TEXT NOT NULL REFERENCES pharmacies(id),
 profile TEXT NOT NULL CHECK(json_valid(profile)),
 licences TEXT NOT NULL CHECK(json_valid(licences)),
 pharmacists TEXT NOT NULL CHECK(json_valid(pharmacists)),
 show_prices INTEGER NOT NULL
);
CREATE INDEX site_versions_store ON site_versions(pharmacy_id,publication_id);
CREATE VIEW site_drafts AS
 SELECT f.pharmacy_id, json_object('is_demo', is_demo, 'business_name', business_name, 'business_name_hi', business_name_hi, 'tagline', tagline, 'tagline_hi', tagline_hi, 'address_line', address_line, 'address_line_hi', address_line_hi, 'city', city, 'district', district, 'state', state, 'pincode', pincode, 'phone', phone, 'whatsapp', whatsapp, 'email', email, 'contact_links_enabled', contact_links_enabled, 'directions_url', directions_url, 'hours_json', hours_json, 'services_json', services_json, 'about', about, 'about_hi', about_hi, 'public_url', public_url, 'show_xalveriq_credit', show_xalveriq_credit, 'accent_color', accent_color, 'default_language', default_language, 'site_title', site_title, 'site_description', site_description, 'map_url', map_url, 'sections_json', sections_json, 'logo_media_id', logo_media_id, 'storefront_media_id', storefront_media_id, 'cover_media_id', cover_media_id, 'gallery1_media_id', gallery1_media_id, 'gallery2_media_id', gallery2_media_id, 'social_url', social_url) AS profile,
 (SELECT json_group_array(json_object('licence_number', licence_number, 'licence_type', licence_type, 'holder_name', holder_name, 'premises', premises, 'authority', authority, 'valid_until', valid_until, 'status_note', status_note))
   FROM (SELECT * FROM licences WHERE pharmacy_id=f.pharmacy_id AND is_public=1 ORDER BY sort_order,licence_number,id)) AS licences,
 (SELECT json_group_array(json_object('name', name, 'registration_number', registration_number, 'registration_authority', registration_authority, 'qualification', qualification, 'photo_media_id', photo_media_id))
   FROM (SELECT * FROM pharmacists WHERE pharmacy_id=f.pharmacy_id AND is_public=1 ORDER BY sort_order,name,id)) AS pharmacists,
 p.show_prices FROM profiles f JOIN pharmacies p ON p.id=f.pharmacy_id;
INSERT INTO site_versions SELECT p.current_publication_id,d.* FROM site_drafts d JOIN pharmacies p ON p.id=d.pharmacy_id WHERE p.current_publication_id IS NOT NULL;
CREATE TRIGGER prices_revision AFTER UPDATE OF show_prices ON pharmacies WHEN NEW.show_prices<>OLD.show_prices
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=NEW.id; END;
CREATE TRIGGER licences_INSERT_revision AFTER INSERT ON licences
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=NEW.pharmacy_id; END;
CREATE TRIGGER licences_UPDATE_revision AFTER UPDATE ON licences
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=NEW.pharmacy_id; END;
CREATE TRIGGER licences_DELETE_revision AFTER DELETE ON licences
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=OLD.pharmacy_id; END;
CREATE TRIGGER pharmacists_INSERT_revision AFTER INSERT ON pharmacists
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=NEW.pharmacy_id; END;
CREATE TRIGGER pharmacists_UPDATE_revision AFTER UPDATE ON pharmacists
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=NEW.pharmacy_id; END;
CREATE TRIGGER pharmacists_DELETE_revision AFTER DELETE ON pharmacists
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=OLD.pharmacy_id; END;
CREATE TRIGGER profiles_INSERT_revision AFTER INSERT ON profiles
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=NEW.pharmacy_id; END;
CREATE TRIGGER profiles_UPDATE_revision AFTER UPDATE ON profiles
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=NEW.pharmacy_id; END;
CREATE TRIGGER profiles_DELETE_revision AFTER DELETE ON profiles
BEGIN UPDATE pharmacies SET draft_revision=draft_revision+1 WHERE id=OLD.pharmacy_id; END;
