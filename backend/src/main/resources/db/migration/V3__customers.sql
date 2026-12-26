-- Faza 2: klientët, pikët, kuponët, ofertat, njoftimet dhe vlerësimet.

create table customer (
  id bigint generated always as identity primary key,
  phone text unique,
  name text not null default '',
  locale text not null default 'sq',
  birthday date,
  favorite_branch_id bigint references branch,
  offers_enabled boolean not null default true,
  order_updates_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table login_code (
  id bigint generated always as identity primary key,
  phone text not null,
  code_hash text not null,
  ip text not null,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on login_code (phone, created_at desc);
create index on login_code (ip, created_at desc);

alter table auth_session add column customer_id bigint references customer;
alter table auth_session add constraint one_owner check (num_nonnulls(staff_id, customer_id) = 1);
create index on auth_session (customer_id);

create table customer_address (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer,
  label text not null check (label in ('HOME','WORK','OTHER')),
  address jsonb not null
);
create index on customer_address (customer_id);

alter table orders add column customer_id bigint references customer;
alter table orders add column scheduled_for timestamptz;
create index on orders (customer_id, created_at desc);

create table points_entry (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer,
  order_id uuid references orders,
  delta int not null check (delta <> 0),
  reason text not null check (reason in ('EARNED','REVERSED','REDEEMED','ADJUSTED')),
  at timestamptz not null default now()
);
create index on points_entry (customer_id);
create unique index points_once_per_order on points_entry (order_id, reason) where order_id is not null;
create trigger points_append_only before update or delete on points_entry for each row execute function forbid_change();
create trigger no_truncate before truncate on points_entry for each statement execute function forbid_change();

create table reward (
  id bigint generated always as identity primary key,
  product_id bigint not null references product,
  points int not null check (points > 0),
  active boolean not null default true
);
insert into reward (product_id, points) select id, v.points from (values ('pepsi', 400), ('fries-s', 500), ('small', 800), ('churros-lotus', 900)) v(code, points) join product using (code);

create table campaign (
  id bigint generated always as identity primary key,
  title jsonb not null check (title ? 'sq'),
  body jsonb not null check (body ? 'sq'),
  audience text not null check (audience in ('INACTIVE_30_DAYS','WEEKLY','BIRTHDAY_MONTH','EVERYONE','CODE')),
  kind text not null check (kind in ('FREE_PRODUCT','PERCENT','AMOUNT')),
  value int not null default 0,
  product_id bigint references product,
  required_category_id bigint references category,
  min_subtotal int not null default 0,
  code text unique check (code = upper(code)),
  send_at timestamptz not null,
  valid_until timestamptz not null,
  sent_at timestamptz,
  recipients int not null default 0,
  created_by bigint references staff,
  created_at timestamptz not null default now(),
  check ((kind = 'FREE_PRODUCT') = (product_id is not null)),
  check (kind <> 'PERCENT' or value between 1 and 100),
  check (kind <> 'AMOUNT' or value > 0),
  check ((audience = 'CODE') = (code is not null)),
  check (valid_until > send_at)
);

create table coupon (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer,
  campaign_id bigint references campaign,
  reward_id bigint references reward,
  title jsonb not null,
  body jsonb not null default '{}',
  kind text not null check (kind in ('FREE_PRODUCT','PERCENT','AMOUNT')),
  value int not null default 0,
  product_id bigint references product,
  required_category_id bigint references category,
  min_subtotal int not null default 0,
  valid_until timestamptz not null,
  used_order_id uuid references orders,
  created_at timestamptz not null default now(),
  unique (customer_id, campaign_id)
);
create index on coupon (used_order_id);

create table notification (
  id bigint generated always as identity primary key,
  customer_id bigint not null references customer,
  kind text not null check (kind in ('ORDER','OFFER','REVIEW_REPLY')),
  title text not null,
  body text not null,
  order_id uuid references orders,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  push_state text not null default 'QUEUED' check (push_state in ('QUEUED','SENT','SKIPPED','FAILED'))
);
create index on notification (customer_id, created_at desc);
create index notification_queue on notification (id) where push_state = 'QUEUED';

create table push_token (
  token text primary key,
  customer_id bigint not null references customer,
  created_at timestamptz not null default now()
);
create index on push_token (customer_id);

create table review (
  order_id uuid primary key references orders,
  customer_id bigint not null references customer,
  food int not null check (food between 1 and 5),
  delivery int check (delivery between 1 and 5),
  tags text[] not null default '{}',
  comment text,
  reply text,
  replied_by bigint references staff,
  created_at timestamptz not null default now(),
  replied_at timestamptz
);

insert into setting values
  ('points.lekPerPoint', '10'),
  ('delivery.radiusKm', '4'),
  ('offers.daysBetween', '7');
