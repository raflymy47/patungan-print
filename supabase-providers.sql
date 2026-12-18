-- ==========================================================================
-- PatunganPrint — Tabel status online penyedia (Teman Print & Mitra Pro)
-- Jalankan SEKALI di: Supabase Dashboard -> SQL Editor -> New query -> Run
-- (Tabel orders tidak perlu diubah: data penyedia ikut tersimpan di kolom data.)
-- ==========================================================================

create table if not exists public.provider_status (
  provider_id text primary key,          -- contoh: tp-andi, pro-berkah
  online      boolean not null default true,
  updated_at  bigint  not null
);

grant select, insert, update on table public.provider_status to anon, authenticated;

alter table public.provider_status enable row level security;

drop policy if exists "demo_select_status" on public.provider_status;
drop policy if exists "demo_insert_status" on public.provider_status;
drop policy if exists "demo_update_status" on public.provider_status;

create policy "demo_select_status" on public.provider_status
  for select to anon, authenticated using (true);
create policy "demo_insert_status" on public.provider_status
  for insert to anon, authenticated with check (true);
create policy "demo_update_status" on public.provider_status
  for update to anon, authenticated using (true) with check (true);

-- Realtime: status online langsung terlihat di halaman mahasiswa
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'provider_status'
  ) then
    alter publication supabase_realtime add table public.provider_status;
  end if;
end $$;
