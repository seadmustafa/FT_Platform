-- Faza 6: motoristët e përbashkët, ofertat, dërgesat dhe dorëzimi i parave.

alter table staff drop constraint staff_role_check;
alter table staff add constraint staff_role_check check (role in ('CASHIER','KITCHEN','MANAGER','OWNER','HQ','COURIER'));

-- Turni i motoristit. Vendndodhja mbahet vetëm e fundit dhe fshihet kur mbyllet turni.
create table courier_shift (
  id uuid primary key,
  courier_id bigint not null references staff,
  opening_float int not null check (opening_float >= 0),
  available boolean not null default true,
  lat double precision,
  lng double precision,
  seen_at timestamptz not null,
  opened_at timestamptz not null,
  closed_at timestamptz,
  closed_by bigint references staff,
  missing int not null default 0,
  note text
);
create unique index courier_shift_open on courier_shift (courier_id) where closed_at is null;

create table delivery (
  order_id uuid primary key references orders,
  branch_id bigint not null references branch,
  -- WAITING pret motorist, RETURNED ka ardhur prapë në filial dhe pret një vendim.
  state text not null default 'WAITING' check (state in ('WAITING','ASSIGNED','PICKED_UP','ON_THE_WAY','RETURNING','RETURNED','DELIVERED','CANCELLED')),
  courier_id bigint references staff,
  shift_id uuid references courier_shift,
  distance_km double precision,
  created_at timestamptz not null,
  -- Porositë për më vonë u ofrohen motoristëve pak para orës së tyre.
  offer_from timestamptz not null,
  assigned_at timestamptz,
  picked_up_at timestamptz,
  left_at timestamptz,
  no_answer_at timestamptz,
  no_answer_via text check (no_answer_via in ('WHATSAPP','APP','SMS')),
  returned_at timestamptz,
  delivered_at timestamptz,
  check (state in ('WAITING','CANCELLED','DELIVERED') or (courier_id is not null and shift_id is not null))
);
create index on delivery (branch_id, created_at);
create index delivery_open on delivery (state) where state not in ('DELIVERED','CANCELLED');
create index on delivery (shift_id);

create table delivery_offer (
  id bigint generated always as identity primary key,
  order_id uuid not null references delivery,
  courier_id bigint not null references staff,
  offered_at timestamptz not null,
  expires_at timestamptz not null,
  answer text check (answer in ('ACCEPTED','DECLINED','EXPIRED','WITHDRAWN')),
  answered_at timestamptz,
  -- Kush e caktoi me dorë; bosh kur e propozoi sistemi.
  assigned_by bigint references staff,
  pushed boolean not null default false
);
create unique index delivery_offer_order on delivery_offer (order_id) where answer is null;
create unique index delivery_offer_courier on delivery_offer (courier_id) where answer is null;
create index on delivery_offer (order_id);

-- Çfarë bëri motoristi dhe kur, sipas telefonit të tij. Vjen edhe me vonesë, kur kthehet sinjali.
create table delivery_event (
  id uuid primary key,
  order_id uuid not null references delivery,
  courier_id bigint not null references staff,
  kind text not null check (kind in ('PICKED_UP','LEFT','NO_ANSWER','DELIVERED','RETURNING','RETURNED')),
  at timestamptz not null,
  received_at timestamptz not null,
  -- E vërtetë kur nuk u zbatua dot, p.sh. sepse porosia ishte anuluar ndërkohë.
  ignored boolean not null default false
);
create index on delivery_event (order_id);
create trigger delivery_event_append_only before update or delete on delivery_event for each row execute function forbid_change();
create trigger no_truncate before truncate on delivery_event for each statement execute function forbid_change();

create table delivery_photo (
  order_id uuid primary key references delivery,
  type text not null,
  data bytea not null,
  at timestamptz not null
);

-- Paratë që mblodhi motoristi, deri sa t'ia dorëzojë filialit që i takojnë.
alter table payment add column courier_shift_id uuid references courier_shift;
create index on payment (courier_shift_id);

create table cash_handover (
  id uuid primary key,
  shift_id uuid not null references courier_shift,
  branch_id bigint not null references branch,
  amount int not null check (amount > 0),
  at timestamptz not null,
  received_by bigint references staff,
  received_at timestamptz,
  received int check (received >= 0)
);
create unique index cash_handover_waiting on cash_handover (shift_id, branch_id) where received_at is null;
create function guard_handover() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or old.received_at is not null or
     row(new.id, new.shift_id, new.branch_id, new.amount, new.at) is distinct from row(old.id, old.shift_id, old.branch_id, old.amount, old.at) then
    raise exception 'append_only: cash handovers cannot change' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger cash_handover_guard before update or delete on cash_handover for each row execute function guard_handover();
create trigger no_truncate before truncate on cash_handover for each statement execute function forbid_change();

create table courier_push (
  token text primary key,
  staff_id bigint not null references staff
);

insert into setting values
  ('delivery.offerSeconds', '30'),
  ('delivery.waitMinutes', '5'),
  ('delivery.cashLimit', '20000'),
  ('delivery.maxPerCourier', '3'),
  ('delivery.leadMinutes', '40'),
  ('delivery.usualMinutes', '30'),
  ('delivery.maxMinutes', '50'),
  ('delivery.alertMinutes', '10');
