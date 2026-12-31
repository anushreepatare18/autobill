-- Run this SQL in your Supabase Project -> SQL Editor
-- 1. Create the `bills` table for searchable bill history
create table if not exists public.bills (
  id text primary key,
  template_id text not null default 'shailly',
  invoice_number text not null,
  bill_date text not null,
  customer_name text not null default '',
  grand_total numeric not null default 0,
  payment_status text not null default 'Unpaid',
  pdf_path text default '',
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists bills_invoice_idx on public.bills (invoice_number);
create index if not exists bills_date_idx on public.bills (bill_date desc);

-- Enable Row Level Security (adjust policies if you add multi-user auth later)
alter table public.bills enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.bills to anon, authenticated;

drop policy if exists "Allow anon full access to bills" on public.bills;
create policy "Allow anon full access to bills"
on public.bills
for all
to anon, authenticated
using (true)
with check (true);

-- 2. Create the `invoices` Storage bucket for PDF files
insert into storage.buckets (id, name, public)
values ('invoices', 'invoices', true)
on conflict (id) do nothing;

drop policy if exists "Allow anon read/write on invoices bucket" on storage.objects;
create policy "Allow anon read/write on invoices bucket"
on storage.objects
for all
to anon, authenticated
using (bucket_id = 'invoices')
with check (bucket_id = 'invoices');
