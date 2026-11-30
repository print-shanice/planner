-- a train's, bus's or flight's seat ("car 7 · 12a")
alter table public.stops add column if not exists seat text not null default '';

-- Make the new column available to API writes immediately after this runs.
notify pgrst, 'reload schema';
