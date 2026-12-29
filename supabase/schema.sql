-- ============================================================================
-- StockApp — Esquema SQL para Supabase (Multi-dispositivo)
-- Tablas: products y movements + índices + políticas básicas RLS
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Tabla de productos
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id text not null default 'default',
  nombre text not null,
  sku text default '',
  categoria text not null default 'Otros',
  ubicacion text default '',
  stock integer not null default 0 check (stock >= 0),
  stock_minimo integer not null default 0 check (stock_minimo >= 0),
  precio_coste numeric(10, 2) not null default 0 check (precio_coste >= 0),
  proveedor text default '',
  telefono_proveedor text default '',
  fecha_caducidad date,
  imagen text default '',
  notas text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_business on public.products (business_id);
create index if not exists idx_products_sku on public.products (business_id, sku);
create index if not exists idx_products_caducidad on public.products (business_id, fecha_caducidad);

-- 2. Tabla de historial de movimientos
create table if not exists public.movements (
  id uuid primary key default gen_random_uuid(),
  business_id text not null default 'default',
  product_id uuid not null references public.products(id) on delete cascade,
  delta integer not null,
  stock_resultante integer not null check (stock_resultante >= 0),
  motivo text not null default 'Ajuste manual',
  created_at timestamptz not null default now()
);

create index if not exists idx_movements_product on public.movements (product_id, created_at desc);

-- Trigger automático para updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
before update on public.products
for each row execute function public.set_updated_at();

-- 3. Row Level Security (RLS)
alter table public.products enable row level security;
alter table public.movements enable row level security;

-- Políticas básicas de arranque para usuarios autenticados de un mismo negocio.
-- (En producción multi-cliente, restringe por business_id asociado a auth.uid())
create policy "Permitir lectura de productos a usuarios autenticados"
  on public.products for select
  to authenticated
  using (true);

create policy "Permitir escritura de productos a usuarios autenticados"
  on public.products for all
  to authenticated
  using (true)
  with check (true);

create policy "Permitir lectura de movimientos a usuarios autenticados"
  on public.movements for select
  to authenticated
  using (true);

create policy "Permitir inserción de movimientos a usuarios autenticados"
  on public.movements for insert
  to authenticated
  with check (true);
