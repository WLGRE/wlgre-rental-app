-- Listing details for the public "Available Properties" page (apply.wlgre.com/?available).
-- Staff fill these in on the settings page; the update-units function saves them.

alter table units
  add column rent integer,                              -- monthly, whole dollars; null = not shown
  add column sqft integer,                              -- null = not shown
  add column available_date date,                       -- null = available now
  add column description text not null default '',
  add column photos text[] not null default '{}',       -- paths in the unit-photos bucket; the first is the cover
  add constraint units_rent_check check (rent is null or rent between 1 and 100000),
  add constraint units_sqft_check check (sqft is null or sqft between 1 and 100000),
  add constraint units_description_check check (length(description) <= 5000),
  add constraint units_photos_check check (cardinality(photos) <= 30);

-- Public: anyone can view listing photos. There's no upload policy; uploads go through signed
-- upload URLs that update-units hands out after checking the staff password.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('unit-photos', 'unit-photos', true, 10485760, array['image/jpeg'])
on conflict (id) do nothing;
