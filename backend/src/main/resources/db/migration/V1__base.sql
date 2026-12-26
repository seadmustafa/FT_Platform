-- Faza 1: struktura, stafi, katalogu, porositë dhe historiku i pandryshueshëm.
-- Të gjitha shumat janë në lekë, numra të plotë, me TVSH të përfshirë.

create function forbid_change() returns trigger language plpgsql as $$
begin
  raise exception 'append_only: % on % is not allowed', tg_op, tg_table_name using errcode = 'restrict_violation';
end $$;

-- ---------- struktura ----------
-- Një NIPT i përbashkët ose një për pronar: filialet lidhen me subjektin e tyre, sido që të vendoset.
create table legal_entity (
  id bigint generated always as identity primary key,
  name text not null,
  nipt text unique
);

create table branch (
  id bigint generated always as identity primary key,
  legal_entity_id bigint not null references legal_entity,
  code text not null unique,
  name text not null,
  address text not null default '',
  phone text not null default '',
  lat double precision,
  lng double precision,
  online_ordering boolean not null default true,
  active boolean not null default true
);

-- closes < opens do të thotë që filiali mbyllet pas mesnate. Disa rreshta për një ditë = pushim në mes.
create table branch_hours (
  id bigint generated always as identity primary key,
  branch_id bigint not null references branch on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  opens time not null,
  closes time not null
);
create index on branch_hours (branch_id, weekday);

-- ---------- stafi ----------
create table staff (
  id bigint generated always as identity primary key,
  username text not null unique,
  display_name text not null,
  password_hash text,
  pin_hash text,
  role text not null check (role in ('CASHIER','KITCHEN','MANAGER','OWNER','HQ')),
  locale text not null default 'sq',
  active boolean not null default true,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table staff_branch (
  staff_id bigint not null references staff,
  branch_id bigint not null references branch,
  primary key (staff_id, branch_id)
);

create table auth_session (
  token_hash text primary key,
  staff_id bigint references staff,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on auth_session (staff_id);

-- ---------- katalogu ----------
create table category (
  id bigint generated always as identity primary key,
  code text not null unique,
  name jsonb not null check (name ? 'sq'),
  position int not null default 0
);

create table product (
  id bigint generated always as identity primary key,
  category_id bigint not null references category,
  code text not null unique,
  name jsonb not null check (name ? 'sq'),
  description jsonb not null default '{}',
  art text not null default 'classic',
  vat_rate numeric(4,2) not null default 20,
  position int not null default 0,
  active boolean not null default true
);

-- Çmimet vetëm shtohen: rreshti i ri zëvendëson të vjetrin kur vjen ora e tij.
-- branch_id null = gjithë rrjeti. price null te një filial = kthehu te çmimi i rrjetit.
create table product_price (
  id bigint generated always as identity primary key,
  product_id bigint not null references product,
  branch_id bigint references branch,
  price int check (price >= 0),
  effective_at timestamptz not null,
  created_by bigint references staff,
  created_at timestamptz not null default now(),
  check (price is not null or branch_id is not null)
);
create index on product_price (product_id, branch_id, effective_at desc);
create trigger product_price_append_only before update or delete on product_price for each row execute function forbid_change();

create function price_at(p bigint, b bigint, t timestamptz) returns int language sql stable as $$
  select coalesce(
    (select price from product_price where product_id = p and branch_id = b and effective_at <= t order by effective_at desc, id desc limit 1),
    (select price from product_price where product_id = p and branch_id is null and effective_at <= t order by effective_at desc, id desc limit 1))
$$;

create table branch_product (
  branch_id bigint not null references branch,
  product_id bigint not null references product,
  enabled boolean not null default true,
  sold_out_until timestamptz,
  primary key (branch_id, product_id)
);

create function on_sale(p bigint, b bigint, t timestamptz) returns boolean language sql stable as $$
  select pr.active and coalesce((select bp.enabled and (bp.sold_out_until is null or bp.sold_out_until <= t)
    from branch_product bp where bp.product_id = p and bp.branch_id = b), true)
  from product pr where pr.id = p
$$;

create table option_group (
  id bigint generated always as identity primary key,
  code text not null unique,
  name jsonb not null check (name ? 'sq'),
  kind text not null check (kind in ('CHOICE','EXTRA','REMOVE'))
);

create table option_item (
  id bigint generated always as identity primary key,
  group_id bigint not null references option_group,
  code text not null unique,
  name jsonb not null check (name ? 'sq'),
  price int not null default 0 check (price >= 0),
  position int not null default 0,
  active boolean not null default true
);

create table product_option_group (
  product_id bigint not null references product on delete cascade,
  group_id bigint not null references option_group,
  min_choices int not null default 0,
  max_choices int not null default 1,
  position int not null default 0,
  primary key (product_id, group_id),
  check (min_choices >= 0 and max_choices >= greatest(min_choices, 1))
);

-- ---------- porositë ----------
create table order_counter (
  branch_id bigint not null references branch,
  band text not null,
  last_number int not null,
  primary key (branch_id, band)
);

create table orders (
  id uuid primary key,
  branch_id bigint not null references branch,
  number int not null check (number between 1 and 99),
  business_day date not null,
  channel text not null check (channel in ('COUNTER','PHONE','APP','WHATSAPP','WOLT')),
  fulfilment text not null check (fulfilment in ('PICKUP','DELIVERY','DINE_IN')),
  status text not null check (status in ('PENDING','PREPARING','READY','OUT_FOR_DELIVERY','COMPLETED','REJECTED','CANCELLED')),
  customer_name text,
  customer_phone text,
  address jsonb,
  note text,
  subtotal int not null check (subtotal >= 0),
  discount int not null default 0 check (discount >= 0),
  delivery_fee int not null default 0 check (delivery_fee >= 0),
  total int not null check (total >= 0),
  payment_method text not null default 'CASH' check (payment_method in ('CASH','CARD_TERMINAL','MIXED')),
  cash_tendered int,
  promised_at timestamptz,
  reject_reason text,
  created_by bigint references staff,
  created_at timestamptz not null,
  accepted_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  check (total = subtotal - discount + delivery_fee)
);
create index on orders (branch_id, business_day, created_at);
create index on orders (business_day);
create index orders_open on orders (branch_id, number) where status in ('PENDING','PREPARING','READY','OUT_FOR_DELIVERY');

create table order_item (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders,
  line int not null,
  product_id bigint not null references product,
  name jsonb not null,
  quantity int not null check (quantity > 0),
  unit_price int not null check (unit_price >= 0),
  vat_rate numeric(4,2) not null,
  options jsonb not null default '[]',
  note text,
  unique (order_id, line)
);
create index on order_item (product_id);
create trigger order_item_append_only before update or delete on order_item for each row execute function forbid_change();

create table order_event (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders,
  from_status text,
  to_status text not null,
  staff_id bigint references staff,
  detail jsonb not null default '{}',
  at timestamptz not null default now()
);
create index on order_event (order_id);
create trigger order_event_append_only before update or delete on order_event for each row execute function forbid_change();

create table order_cancellation (
  order_id uuid primary key references orders,
  document_no text not null,
  reason text not null check (reason in ('CUSTOMER_LEFT','WRONG_ORDER','OUT_OF_STOCK','KITCHEN_DELAY','PAYMENT_FAILED','NOT_DELIVERED','OTHER')),
  note text,
  food_fate text not null check (food_fate in ('DISCARDED','NOT_COOKED','GIVEN_AWAY')),
  refund int not null,
  requested_by bigint not null references staff,
  approved_by bigint not null references staff,
  at timestamptz not null default now(),
  check (reason <> 'OTHER' or length(trim(note)) > 0)
);
create trigger order_cancellation_append_only before update or delete on order_cancellation for each row execute function forbid_change();

-- Porosia nuk fshihet dhe përmbajtja e saj nuk ndryshon; lëviz vetëm gjendja, dhe vetëm përpara.
create function guard_order() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'append_only: orders cannot be deleted' using errcode = 'restrict_violation';
  end if;
  if row(new.id, new.branch_id, new.number, new.business_day, new.channel, new.subtotal, new.discount, new.delivery_fee, new.total, new.created_at, new.created_by)
     is distinct from
     row(old.id, old.branch_id, old.number, old.business_day, old.channel, old.subtotal, old.discount, old.delivery_fee, old.total, old.created_at, old.created_by) then
    raise exception 'append_only: order content cannot change' using errcode = 'restrict_violation';
  end if;
  if new.status <> old.status and (old.status in ('CANCELLED','REJECTED') or (old.status = 'COMPLETED' and new.status <> 'CANCELLED')) then
    raise exception 'append_only: order % is closed', old.id using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger orders_guard before update or delete on orders for each row execute function guard_order();

-- ---------- historiku i veprimeve ----------
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  branch_id bigint references branch,
  staff_id bigint references staff,
  approved_by bigint references staff,
  action text not null,
  subject text not null default '',
  before jsonb,
  after jsonb
);
create index on audit_log (at desc);
create index on audit_log (branch_id, at desc);
create trigger audit_append_only before update or delete on audit_log for each row execute function forbid_change();

-- TRUNCATE i anashkalon triggerat për rresht, ndaj bllokohet veçmas.
create trigger no_truncate before truncate on product_price for each statement execute function forbid_change();
create trigger no_truncate before truncate on orders for each statement execute function forbid_change();
create trigger no_truncate before truncate on order_item for each statement execute function forbid_change();
create trigger no_truncate before truncate on order_event for each statement execute function forbid_change();
create trigger no_truncate before truncate on order_cancellation for each statement execute function forbid_change();
create trigger no_truncate before truncate on audit_log for each statement execute function forbid_change();

-- ---------- rregullat e qendrës ----------
create table setting (
  key text primary key,
  value jsonb not null
);
insert into setting values
  ('cancel.secondPersonOver', '1000'),
  ('cancel.alwaysTwoPeople', 'false'),
  ('delivery.fee', '200');
