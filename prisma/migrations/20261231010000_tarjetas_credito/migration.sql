-- Soporte completo para Tarjetas de Crédito y MSI (Meses Sin Intereses),
-- compatible con RLS por usuario y sin romper cuentas de débito/efectivo ni auditoría.

create table if not exists public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  credit_limit numeric not null check (credit_limit > 0),
  closing_day integer not null check (closing_day between 1 and 31),
  due_day integer not null check (due_day between 1 and 31),
  current_balance numeric not null default 0,
  color text not null default '#1F4B38',
  last_four text check (last_four is null or last_four ~ '^[0-9]{4}$'),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create index if not exists credit_cards_user_idx on public.credit_cards (user_id, created_at);

alter table public.credit_cards enable row level security;

drop policy if exists credit_cards_por_usuario on public.credit_cards;
create policy credit_cards_por_usuario on public.credit_cards
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Vínculo de transacciones con tarjetas de crédito y MSI
alter table public.transacciones
  add column if not exists credit_card_id uuid,
  add column if not exists installments_total integer,
  add column if not exists installment_number integer,
  add column if not exists installment_group_id uuid;

-- Ampliar metodo_pago en transacciones para admitir 'credito'
do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.transacciones'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%metodo_pago%'
  loop
    execute format('alter table public.transacciones drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.transacciones
  add constraint transacciones_metodo_pago_check
  check (metodo_pago in ('tarjeta', 'efectivo', 'credito'));

-- Ampliar naturaleza_valida y categoria_naturaleza_valida para soportar 'credit_card_payment'
alter table public.transacciones drop constraint if exists naturaleza_valida;
alter table public.transacciones add constraint naturaleza_valida check (naturaleza in (
  'ingreso','egreso','apoyo','rendimiento','retencion','reembolso',
  'financiacion','pago_deuda','ajuste_entrada','ajuste_salida',
  'traspaso','ingreso_pendiente','egreso_pendiente','credit_card_payment'
));

alter table public.categorias drop constraint if exists categoria_naturaleza_valida;
alter table public.categorias add constraint categoria_naturaleza_valida check (
  naturaleza is null or naturaleza in (
    'ingreso','egreso','apoyo','rendimiento','retencion','reembolso',
    'financiacion','pago_deuda','ajuste_entrada','ajuste_salida',
    'traspaso','ingreso_pendiente','egreso_pendiente','credit_card_payment'
  )
);

-- FKs compuestas de propiedad y validaciones de MSI y pagos a tarjeta
alter table public.transacciones drop constraint if exists credit_card_propietario_fk;
alter table public.transacciones
  add constraint credit_card_propietario_fk
  foreign key (credit_card_id, user_id)
  references public.credit_cards (id, user_id);

alter table public.transacciones drop constraint if exists transacciones_msi_valido;
alter table public.transacciones
  add constraint transacciones_msi_valido check (
    (installments_total is null and installment_number is null)
    or (installments_total between 2 and 60 and installment_number between 1 and installments_total)
  );

alter table public.transacciones drop constraint if exists credit_card_payment_valido;
alter table public.transacciones
  add constraint credit_card_payment_valido check (
    naturaleza <> 'credit_card_payment'
    or (credit_card_id is not null and cuenta_id is not null)
  );

create index if not exists transacciones_credit_card_fecha
  on public.transacciones (user_id, credit_card_id, fecha)
  where credit_card_id is not null and eliminado_en is null;

-- Actualizar trigger de validación de movimientos financieros para soportar tarjeta de crédito
create or replace function public.validar_movimiento_financiero() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare cat public.categorias;
begin
  if tg_table_name = 'transacciones' then
    select * into cat from public.categorias where id = new.categoria_id and user_id = new.user_id;
    if not found then raise exception 'La categoría no pertenece al usuario'; end if;
    new.naturaleza := coalesce(new.naturaleza, cat.naturaleza, cat.tipo::text);

    if new.credit_card_id is not null then
      if not exists(select 1 from public.credit_cards where id = new.credit_card_id and user_id = new.user_id) then
        raise exception 'La tarjeta de crédito no pertenece al usuario';
      end if;
    end if;

    if new.naturaleza = 'credit_card_payment' then
      if new.credit_card_id is null then
        raise exception 'Falta la tarjeta de crédito del pago';
      end if;
      if new.cuenta_id is null then
        select id into new.cuenta_id
        from public.cuentas_financieras
        where user_id = new.user_id
          and codigo = case when new.metodo_pago = 'efectivo' then 'efectivo' else 'principal' end;
      end if;
      if new.cuenta_id is null then
        raise exception 'Falta la cuenta de origen del pago a tarjeta';
      end if;
    elsif new.credit_card_id is not null then
      -- Gasto o reembolso en tarjeta de crédito: NO toca cuentas de débito/efectivo.
      new.cuenta_id := null;
      new.metodo_pago := 'credito';
    else
      if new.cuenta_id is null then
        select id into new.cuenta_id
        from public.cuentas_financieras
        where user_id = new.user_id
          and codigo = case when new.metodo_pago = 'efectivo' then 'efectivo' else 'principal' end;
      end if;
      if new.cuenta_id is null then raise exception 'Falta la cuenta del movimiento'; end if;
    end if;

    if new.cliente_id is not null and not exists(select 1 from public.clientes where id = new.cliente_id and user_id = new.user_id) then
      raise exception 'El cliente no pertenece al usuario';
    end if;
    if new.gasto_recurrente_id is not null and not exists(select 1 from public.gastos_recurrentes where id = new.gasto_recurrente_id and user_id = new.user_id) then
      raise exception 'El pago recurrente no pertenece al usuario';
    end if;
    if new.movimiento_relacionado_id is not null and not exists(select 1 from public.transacciones where id = new.movimiento_relacionado_id and user_id = new.user_id) then
      raise exception 'El movimiento relacionado no pertenece al usuario';
    end if;
  else
    if new.cuenta_origen_id is null then
      select id into new.cuenta_origen_id from public.cuentas_financieras where user_id = new.user_id and codigo = case when new.origen = 'efectivo' then 'efectivo' else 'principal' end;
    end if;
    if new.cuenta_destino_id is null then
      select id into new.cuenta_destino_id from public.cuentas_financieras where user_id = new.user_id and codigo = case when new.destino = 'efectivo' then 'efectivo' else 'principal' end;
    end if;
    if new.cuenta_origen_id is null or new.cuenta_destino_id is null then
      raise exception 'Faltan las cuentas del traspaso';
    end if;
  end if;

  new.actualizado_en := now();
  return new;
end $$;

-- Recálculo automático de credit_cards.current_balance al insertar/editar/eliminar/restaurar transacciones
create or replace function public.recalcular_saldo_tarjeta_credito() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  tarjeta_id uuid;
begin
  for tarjeta_id in
    select distinct id
    from (values (case when tg_op <> 'INSERT' then old.credit_card_id else null end),
                 (case when tg_op <> 'DELETE' then new.credit_card_id else null end)) v(id)
    where id is not null
  loop
    update public.credit_cards cc
    set current_balance = coalesce((
          select sum(
            case
              when t.naturaleza in ('credit_card_payment', 'reembolso') then -t.monto
              else t.monto
            end
          )
          from public.transacciones t
          where t.credit_card_id = cc.id
            and t.user_id = cc.user_id
            and t.eliminado_en is null
        ), 0),
        updated_at = now()
    where cc.id = tarjeta_id;
  end loop;
  return coalesce(new, old);
end $$;

revoke all on function public.recalcular_saldo_tarjeta_credito() from public;

drop trigger if exists sincronizar_saldo_tarjeta_credito on public.transacciones;
create trigger sincronizar_saldo_tarjeta_credito
  after insert or update or delete on public.transacciones
  for each row execute function public.recalcular_saldo_tarjeta_credito();

-- Actualizar buscar_historial_financiero para incluir información de tarjeta de crédito
create or replace function public.buscar_historial_financiero(
  p_busqueda text default '', p_tipo text default 'todos', p_metodo text default 'todos',
  p_cuenta uuid default null, p_categoria uuid default null, p_naturaleza text default null,
  p_desde date default null, p_hasta date default null, p_revision boolean default false,
  p_offset integer default 0, p_limite integer default 50
) returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
  with movimientos as (
    select 'transaccion'::text clase,'tx-'||t.id::text key,t.fecha,t.creado_en,
      to_jsonb(t)||jsonb_build_object(
        'categoria', to_jsonb(c)-'user_id',
        'cliente', case when cli.id is null then null else jsonb_build_object('id',cli.id,'nombre',cli.nombre) end,
        'cuenta', case when a.id is null then null else jsonb_build_object('id',a.id,'nombre',a.nombre) end,
        'cuenta_destino', case when b.id is null then null else jsonb_build_object('id',b.id,'nombre',b.nombre) end,
        'credit_card', case when cc.id is null then null else jsonb_build_object('id',cc.id,'name',cc.name,'last_four',cc.last_four,'color',cc.color) end
      ) data
    from public.transacciones t
    join public.categorias c on c.id=t.categoria_id
    left join public.clientes cli on cli.id=t.cliente_id
    left join public.cuentas_financieras a on a.id=t.cuenta_id
    left join public.cuentas_financieras b on b.id=t.cuenta_destino_id
    left join public.credit_cards cc on cc.id=t.credit_card_id
    where t.user_id=auth.uid() and t.eliminado_en is null
      and (p_desde is null or t.fecha>=p_desde) and (p_hasta is null or t.fecha<=p_hasta)
      and (p_tipo='todos' or (p_tipo='ingreso' and t.naturaleza in('ingreso','apoyo','rendimiento')) or (p_tipo='egreso' and t.naturaleza in('egreso','retencion')))
      and (p_metodo='todos' or t.metodo_pago=p_metodo)
      and (p_cuenta is null or t.cuenta_id=p_cuenta or t.cuenta_destino_id=p_cuenta or t.credit_card_id=p_cuenta)
      and (p_categoria is null or t.categoria_id=p_categoria)
      and (p_naturaleza is null or t.naturaleza=p_naturaleza)
      and (not p_revision or t.requiere_revision)
      and (coalesce(p_busqueda,'')='' or position(lower(p_busqueda) in lower(concat_ws(' ',t.descripcion,c.nombre,c.familia,cli.nombre,a.nombre,b.nombre,cc.name,array_to_string(t.etiquetas,' '))))>0)
    union all
    select 'transferencia','tr-'||t.id::text,t.fecha,t.creado_en,
      to_jsonb(t)||jsonb_build_object('cuenta_origen',jsonb_build_object('id',a.id,'nombre',a.nombre),'cuenta_destino',jsonb_build_object('id',b.id,'nombre',b.nombre))
    from public.transferencias t left join public.cuentas_financieras a on a.id=t.cuenta_origen_id left join public.cuentas_financieras b on b.id=t.cuenta_destino_id
    where t.user_id=auth.uid() and t.eliminado_en is null and p_tipo='todos' and p_categoria is null and not p_revision
      and (p_naturaleza is null or p_naturaleza='traspaso')
      and (p_desde is null or t.fecha>=p_desde) and (p_hasta is null or t.fecha<=p_hasta)
      and (p_metodo='todos' or t.origen=p_metodo or t.destino=p_metodo)
      and (p_cuenta is null or t.cuenta_origen_id=p_cuenta or t.cuenta_destino_id=p_cuenta)
      and (coalesce(p_busqueda,'')='' or position(lower(p_busqueda) in lower(concat_ws(' ',t.descripcion,a.nombre,b.nombre)))>0)
  ), pagina as (
    select * from movimientos order by fecha desc,creado_en desc,key desc
    limit greatest(1,least(coalesce(p_limite,50),1000)) offset greatest(0,coalesce(p_offset,0))
  ) select jsonb_build_object('filas',coalesce((select jsonb_agg(to_jsonb(pagina)) from pagina),'[]'::jsonb),'total',(select count(*) from movimientos));
$$;

grant select, insert, update, delete on public.credit_cards to authenticated;
do $$ begin
  if exists(select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.credit_cards to service_role;
  end if;
end $$;

notify pgrst, 'reload schema';
