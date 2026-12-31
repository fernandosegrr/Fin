-- Personalización visual para cuentas normales (color y últimos 4 dígitos),
-- banco precargado en tarjetas de crédito, pagos fijos con TDC y pagos adelantados.

alter table public.cuentas_financieras
  add column if not exists color text,
  add column if not exists ultimos_cuatro text;

alter table public.cuentas_financieras drop constraint if exists cuentas_color_valido;
alter table public.cuentas_financieras
  add constraint cuentas_color_valido
  check (color is null or color ~ '^#[0-9a-fA-F]{6}$');

alter table public.cuentas_financieras drop constraint if exists cuentas_ultimos_cuatro_valido;
alter table public.cuentas_financieras
  add constraint cuentas_ultimos_cuatro_valido
  check (ultimos_cuatro is null or ultimos_cuatro ~ '^[0-9]{4}$');

alter table public.credit_cards
  add column if not exists bank text;

-- Pagos fijos con tarjeta de crédito
alter table public.gastos_recurrentes
  add column if not exists credit_card_id uuid;

do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.gastos_recurrentes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%metodo_pago%'
  loop
    execute format('alter table public.gastos_recurrentes drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.gastos_recurrentes
  add constraint gastos_recurrentes_metodo_pago_check
  check (metodo_pago in ('tarjeta', 'efectivo', 'credito'));

alter table public.gastos_recurrentes drop constraint if exists recurrente_credit_card_fk;
alter table public.gastos_recurrentes
  add constraint recurrente_credit_card_fk
  foreign key (credit_card_id, user_id)
  references public.credit_cards (id, user_id);

-- Soporte de pagos adelantados de gastos fijos (cubre otro mes distinto al de la fecha real del pago)
alter table public.transacciones
  add column if not exists periodo_cubierto date;

alter table public.transacciones drop constraint if exists transacciones_periodo_cubierto_mes;
alter table public.transacciones
  add constraint transacciones_periodo_cubierto_mes
  check (periodo_cubierto is null or extract(day from periodo_cubierto) = 1);

drop index if exists public.transacciones_recurrente_mes_unico;
create unique index transacciones_recurrente_mes_unico on public.transacciones
  (user_id, gasto_recurrente_id,
   (extract(year from coalesce(periodo_cubierto, fecha))),
   (extract(month from coalesce(periodo_cubierto, fecha))))
  where gasto_recurrente_id is not null and eliminado_en is null;

notify pgrst, 'reload schema';
