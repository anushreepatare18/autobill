-- Run this in Supabase -> SQL Editor AFTER creating your user in Authentication -> Users
-- This locks down `bills` and `invoices` so ONLY your signed-in account can read/write.

-- 1. Revoke public/anon access on `bills`
revoke all on table public.bills from anon;
grant select, insert, update, delete on table public.bills to authenticated;

drop policy if exists "Allow anon full access to bills" on public.bills;
drop policy if exists "Allow authenticated full access to bills" on public.bills;
create policy "Allow authenticated full access to bills"
on public.bills
for all
to authenticated
using (true)
with check (true);

-- 2. Lock down `invoices` storage bucket to authenticated users only
update storage.buckets set public = false where id = 'invoices';

drop policy if exists "Allow anon read/write on invoices bucket" on storage.objects;
drop policy if exists "Allow authenticated access on invoices bucket" on storage.objects;
create policy "Allow authenticated access on invoices bucket"
on storage.objects
for all
to authenticated
using (bucket_id = 'invoices')
with check (bucket_id = 'invoices');
