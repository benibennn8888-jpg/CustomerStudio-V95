-- Shared online reference for WhatsApp problem-reason phrases.
-- Run this script ONCE in Supabase SQL Editor before using learned references.
-- Rows are shared by authenticated CustomerStudio users; no reference is stored
-- only in a browser-local database.

create table if not exists public.customer_problem_reason_references (
  normalized_pattern text primary key,
  raw_pattern text not null,
  problem_reason text not null
    check (problem_reason in (
      'Tutup Permanen',
      'Bangkrut',
      'Alih Usaha',
      'Toko Kecewa',
      'Tidak Mau Update KTP',
      'Tidak Potensi',
      'Tidak Potensi Satu Divisi',
      'Toko Kasus',
      'Fiktif',
      'Blacklist',
      'LTT'
    )),
  other_reason text,
  source text not null default 'whatsapp-paste',
  is_active boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_problem_reason_references_pattern_not_empty
    check (length(btrim(normalized_pattern)) >= 3)
);

create index if not exists customer_problem_reason_references_active_idx
  on public.customer_problem_reason_references (is_active, updated_at desc);

alter table public.customer_problem_reason_references enable row level security;

drop policy if exists "Authenticated users can read shared problem reason references"
  on public.customer_problem_reason_references;
create policy "Authenticated users can read shared problem reason references"
  on public.customer_problem_reason_references
  for select to authenticated
  using (true);

drop policy if exists "Authenticated users can add shared problem reason references"
  on public.customer_problem_reason_references;
create policy "Authenticated users can add shared problem reason references"
  on public.customer_problem_reason_references
  for insert to authenticated
  with check (auth.uid() is not null);

drop policy if exists "Authenticated users can update shared problem reason references"
  on public.customer_problem_reason_references;
create policy "Authenticated users can update shared problem reason references"
  on public.customer_problem_reason_references
  for update to authenticated
  using (auth.uid() is not null)
  with check (auth.uid() is not null);

grant select, insert, update
  on public.customer_problem_reason_references
  to authenticated;
