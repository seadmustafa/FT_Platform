-- Faza 5: përbërësit, recetat, magazina, shpenzimet, faturat për biznese dhe njoftimet e menaxherit.

create table ingredient (
  id bigint generated always as identity primary key,
  code text not null unique,
  name jsonb not null,
  -- Njësia bazë. Kostot jepen për kg, litër ose copë.
  unit text not null check (unit in ('G','ML','PCS')),
  -- Sa ka një pako kur porositet te furnitori, në njësinë bazë.
  pack numeric(12,3) not null default 1 check (pack > 0),
  -- Artikujt kryesorë numërohen çdo ditë, të tjerët një herë në javë.
  daily boolean not null default false,
  active boolean not null default true
);

create table ingredient_cost (
  id bigint generated always as identity primary key,
  ingredient_id bigint not null references ingredient,
  -- Lekë pa TVSH për kg, litër ose copë.
  cost numeric(12,2) not null check (cost >= 0),
  valid_from timestamptz not null default now(),
  changed_by bigint references staff
);
create index on ingredient_cost (ingredient_id, valid_from desc);
create trigger ingredient_cost_append_only before update or delete on ingredient_cost for each row execute function forbid_change();
create trigger no_truncate before truncate on ingredient_cost for each statement execute function forbid_change();

-- Çdo ndryshim i recetës është version i ri; të vjetrat mbeten.
create table recipe (
  id bigint generated always as identity primary key,
  product_id bigint references product,
  option_id bigint references option_item,
  version int not null,
  -- Sa herë merret porcioni i një zgjedhjeje, p.sh. 0,7 për mishin në Small.
  portion numeric(4,2) not null default 1 check (portion > 0),
  steps jsonb,
  note text,
  created_by bigint references staff,
  created_at timestamptz not null default now(),
  check ((product_id is null) <> (option_id is null)),
  unique (product_id, version),
  unique (option_id, version)
);
create trigger recipe_append_only before update or delete on recipe for each row execute function forbid_change();

create table recipe_line (
  recipe_id bigint not null references recipe,
  position int not null,
  ingredient_id bigint references ingredient,
  -- Një menu përbëhet nga produkte të tjera, që porcioni i patateve të ndryshohet vetëm në një vend.
  component_id bigint references product,
  quantity numeric(12,3) not null check (quantity > 0),
  primary key (recipe_id, position),
  check ((ingredient_id is null) <> (component_id is null))
);
create trigger recipe_line_append_only before update or delete on recipe_line for each row execute function forbid_change();

-- Gjendja mbahet nga triggeri; libri i lëvizjeve është burimi.
create table stock_level (
  branch_id bigint not null references branch,
  ingredient_id bigint not null references ingredient,
  quantity numeric(16,3) not null default 0,
  counted_at timestamptz,
  primary key (branch_id, ingredient_id)
);

create table stock_entry (
  id bigint generated always as identity primary key,
  branch_id bigint not null references branch,
  ingredient_id bigint not null references ingredient,
  kind text not null check (kind in ('SALE','RETURN','DELIVERY','WASTE','COUNT','TRANSFER_OUT','TRANSFER_IN')),
  quantity numeric(14,3) not null,
  -- Vlera në lekë pa TVSH, me koston e asaj dite dhe me të njëjtën shenjë si sasia.
  value numeric(14,4) not null,
  order_id uuid references orders,
  document_id uuid,
  reason text,
  note text,
  staff_id bigint references staff,
  at timestamptz not null
);
create index on stock_entry (branch_id, at);
create index on stock_entry (branch_id, ingredient_id, at desc);
create index on stock_entry (order_id) where order_id is not null;
create trigger stock_entry_append_only before update or delete on stock_entry for each row execute function forbid_change();
create trigger no_truncate before truncate on stock_entry for each statement execute function forbid_change();

create function apply_stock() returns trigger language plpgsql as $$
begin
  insert into stock_level (branch_id, ingredient_id, quantity) values (new.branch_id, new.ingredient_id, new.quantity)
  on conflict (branch_id, ingredient_id) do update set quantity = stock_level.quantity + excluded.quantity;
  return null;
end $$;
create trigger stock_entry_level after insert on stock_entry for each row execute function apply_stock();

-- Kostoja e çdo rreshti të shitur, e ngrirë në momentin e shitjes.
create table item_cost (
  order_id uuid not null references orders,
  line int not null,
  cost numeric(12,4) not null,
  complete boolean not null,
  primary key (order_id, line)
);
create trigger item_cost_append_only before update or delete on item_cost for each row execute function forbid_change();

create table stock_count (
  id uuid primary key,
  branch_id bigint not null references branch,
  staff_id bigint not null references staff,
  at timestamptz not null
);
create index on stock_count (branch_id, at desc);
create table stock_count_line (
  count_id uuid not null references stock_count,
  ingredient_id bigint not null references ingredient,
  expected numeric(14,3) not null,
  counted numeric(14,3) not null check (counted >= 0),
  explanation text,
  primary key (count_id, ingredient_id)
);
create trigger stock_count_append_only before update or delete on stock_count for each row execute function forbid_change();
create trigger stock_count_line_append_only before update or delete on stock_count_line for each row execute function forbid_change();

create table stock_transfer (
  id uuid primary key,
  from_branch_id bigint not null references branch,
  to_branch_id bigint not null references branch,
  sent_by bigint not null references staff,
  sent_at timestamptz not null,
  received_by bigint references staff,
  received_at timestamptz,
  check (from_branch_id <> to_branch_id)
);
create table stock_transfer_line (
  transfer_id uuid not null references stock_transfer,
  ingredient_id bigint not null references ingredient,
  quantity numeric(14,3) not null check (quantity > 0),
  value numeric(14,4) not null,
  primary key (transfer_id, ingredient_id)
);

-- ---------- paratë ----------
create table expense (
  id uuid primary key,
  branch_id bigint not null references branch,
  -- GOODS janë paratë për mall magazine: dalin nga sirtari, por nuk zbriten nga fitimi, sepse përbërësit zbriten nga recetat.
  category text not null check (category in ('SUPPLIES','REPAIR','ENERGY','FUEL','WAGES','RENT','GOODS','OTHER')),
  amount int not null check (amount > 0),
  description text not null default '',
  paid_from text not null check (paid_from in ('DRAWER','BANK','OWNER')),
  -- Pagat dhe qiraja ndahen në ditët që mbulojnë.
  from_day date not null,
  to_day date not null,
  cash_entry_id uuid unique references cash_entry,
  staff_id bigint not null references staff,
  at timestamptz not null,
  voided_at timestamptz,
  voided_by bigint references staff,
  check (to_day >= from_day)
);
create index on expense (branch_id, from_day, to_day);
create function guard_expense() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or old.voided_at is not null or
     row(new.id, new.branch_id, new.amount, new.paid_from, new.from_day, new.to_day, new.cash_entry_id, new.staff_id, new.at)
     is distinct from row(old.id, old.branch_id, old.amount, old.paid_from, old.from_day, old.to_day, old.cash_entry_id, old.staff_id, old.at) then
    raise exception 'append_only: expenses cannot change' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger expense_guard before update or delete on expense for each row execute function guard_expense();
create trigger no_truncate before truncate on expense for each statement execute function forbid_change();

create table expense_photo (
  expense_id uuid primary key references expense,
  type text not null,
  data bytea not null
);

create table delivery_note (
  id uuid primary key,
  branch_id bigint not null references branch,
  supplier text not null,
  invoice_no text not null default '',
  -- Vlera pa TVSH e rreshtave.
  total numeric(14,2) not null,
  staff_id bigint not null references staff,
  at timestamptz not null
);
create index on delivery_note (branch_id, at desc);
create table delivery_line (
  delivery_id uuid not null references delivery_note,
  ingredient_id bigint not null references ingredient,
  quantity numeric(14,3) not null check (quantity > 0),
  -- Çmimi i faturës, lekë pa TVSH për kg, litër ose copë.
  price numeric(12,2) not null check (price >= 0),
  primary key (delivery_id, ingredient_id)
);
create trigger delivery_note_append_only before update or delete on delivery_note for each row execute function forbid_change();
create trigger delivery_line_append_only before update or delete on delivery_line for each row execute function forbid_change();

create table buyer (
  nipt text primary key check (nipt ~ '^[A-Z][0-9]{8}[A-Z]$'),
  name text not null,
  address text not null default ''
);
create table invoice (
  id uuid primary key,
  branch_id bigint not null references branch,
  -- Bosh kur fatura nuk lidhet me një porosi të kuzhinës.
  order_id uuid references orders,
  buyer jsonb not null,
  lines jsonb not null,
  payment text not null check (payment in ('CASH','BANK')),
  total int not null check (total > 0),
  staff_id bigint not null references staff,
  at timestamptz not null
);
create unique index one_invoice_per_order on invoice (order_id) where order_id is not null;
create trigger invoice_append_only before update or delete on invoice for each row execute function forbid_change();
create trigger no_truncate before truncate on invoice for each statement execute function forbid_change();

alter table fiscal_document alter column order_id drop not null;
alter table fiscal_document add column invoice_id uuid references invoice;
alter table fiscal_document add check (order_id is not null or invoice_id is not null);
create unique index one_document_per_invoice on fiscal_document (invoice_id, kind) where invoice_id is not null;
alter table orders drop constraint orders_payment_method_check;
alter table orders add constraint orders_payment_method_check check (payment_method in ('CASH','CARD_TERMINAL','MIXED','BANK'));
alter table payment drop constraint payment_method_check;
alter table payment add constraint payment_method_check check (method in ('CASH','CARD_TERMINAL','BANK'));

-- Xhiroja pa TVSH e çdo porosie. Zbritja ndahet në përpjesëtim, dërgesa ka normën standarde.
create view order_net as
  select o.id, o.branch_id, o.business_day, o.created_at, o.channel, o.status, o.total,
    o.total - v.vat * case when o.subtotal = 0 then 0 else (o.subtotal - o.discount)::numeric / o.subtotal end - o.delivery_fee / 6.0 as net
  from orders o cross join lateral (select coalesce(sum(i.quantity * i.unit_price * i.vat_rate / (100 + i.vat_rate)), 0) as vat from order_item i where i.order_id = o.id) v;

-- ---------- njoftimet dhe raporti i javës ----------
create table alert (
  id bigint generated always as identity primary key,
  -- E njëjta gjë njoftohet vetëm një herë.
  key text not null unique,
  kind text not null,
  branch_id bigint references branch,
  data jsonb not null default '{}',
  at timestamptz not null default now(),
  pushed boolean not null default false
);
create index on alert (at desc);
create index on alert (id) where not pushed;
create table alert_preference (
  staff_id bigint primary key references staff,
  cancel_over int not null default 1000,
  muted text[] not null default '{NEW_ORDER}',
  read_until bigint not null default 0
);
create table web_push (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  locale text not null default 'sq',
  staff_id bigint not null references staff,
  created_at timestamptz not null default now()
);
-- Çelësi me të cilin serveri u paraqitet shërbimeve të njoftimeve. Krijohet vetë herën e parë.
create table push_key (
  id int primary key check (id = 1),
  public_key bytea not null,
  private_key bytea not null
);
create table weekly_comment (
  week date not null,
  -- "ALL" ose filialet e pronarit, p.sh. "1,3".
  scope text not null,
  locale text not null,
  body text not null,
  primary key (week, scope, locale)
);

insert into setting values
  ('stock.explainOver', '3'),
  ('stock.coverDays', '3'),
  ('margin.minimum', '55'),
  ('wolt.commission', '0'),
  ('alert.offlineMinutes', '30');
