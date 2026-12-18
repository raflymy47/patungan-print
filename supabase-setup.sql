-- ==========================================================================
-- PatunganPrint — Setup Supabase (MODE DEMO / MVP)
-- Jalankan SEKALI di: Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- Catatan keamanan: aturan (policy) di bawah sengaja dibuat TERBUKA agar
-- MVP jalan tanpa login. Siapa pun yang tahu URL + publishable key bisa
-- membaca/mengubah pesanan (cukup untuk MVP / demo tugas).
-- ==========================================================================

-- 1) TABEL PESANAN ---------------------------------------------------------
create table if not exists public.orders (
  code        text primary key,              -- contoh: PP-1612-AB3K
  status      text not null default 'paid'
              check (status in ('paid', 'printing', 'ready', 'done')),
  created_at  bigint not null,               -- waktu dibuat (epoch ms)
  updated_at  bigint not null,               -- waktu diubah (epoch ms)
  data        jsonb  not null                -- seluruh detail pesanan
);

create index if not exists orders_created_at_idx on public.orders (created_at desc);

-- Izinkan Data API (publishable/anon key) mengakses tabel ini.
-- Wajib jika opsi "Grant API access to new tables automatically" tidak dicentang.
grant select, insert, update, delete on table public.orders to anon, authenticated;

-- 2) ROW LEVEL SECURITY (wajib aktif) -----------------------------------
alter table public.orders enable row level security;

drop policy if exists "demo_select_orders" on public.orders;
drop policy if exists "demo_insert_orders" on public.orders;
drop policy if exists "demo_update_orders" on public.orders;
drop policy if exists "demo_delete_orders" on public.orders;

create policy "demo_select_orders" on public.orders
  for select to anon, authenticated using (true);

create policy "demo_insert_orders" on public.orders
  for insert to anon, authenticated with check (status = 'paid');

create policy "demo_update_orders" on public.orders
  for update to anon, authenticated using (true) with check (true);

create policy "demo_delete_orders" on public.orders
  for delete to anon, authenticated using (true);

-- 3) REALTIME: kirim perubahan tabel orders ke browser -------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;

-- 4) STORAGE BUCKET untuk file PDF (private, maks 25 MB, hanya PDF) ------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pdf', 'pdf', false, 26214400, array['application/pdf'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "demo_upload_pdf" on storage.objects;
drop policy if exists "demo_read_pdf"   on storage.objects;
drop policy if exists "demo_delete_pdf" on storage.objects;

create policy "demo_upload_pdf" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'pdf');

create policy "demo_read_pdf" on storage.objects
  for select to anon, authenticated using (bucket_id = 'pdf');

create policy "demo_delete_pdf" on storage.objects
  for delete to anon, authenticated using (bucket_id = 'pdf');

-- Selesai! Cek: Table Editor -> orders, dan Storage -> bucket "pdf".
