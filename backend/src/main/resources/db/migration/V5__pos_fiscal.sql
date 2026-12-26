-- Faza 4: pajisjet e filialit, turnet, pagesat dhe dokumentet fiskale.

create table device (
  id bigint generated always as identity primary key,
  branch_id bigint not null references branch,
  kind text not null check (kind in ('TILL','KITCHEN','HALL')),
  name text not null,
  -- Seria e dokumenteve që lëshon kjo arkë, p.sh. KAV-1. Nuk përdoret kurrë nga një arkë tjetër.
  series text unique,
  -- Numrat që arka u jep klientëve, edhe pa internet.
  number_from int,
  number_to int,
  token_hash text unique,
  created_by bigint references staff,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  check (kind <> 'TILL' or (series is not null and number_from is not null and number_to is not null))
);

create table shift (
  id uuid primary key,
  device_id bigint not null references device,
  branch_id bigint not null references branch,
  staff_id bigint not null references staff,
  opening_float int not null check (opening_float >= 0),
  opened_at timestamptz not null,
  closed_at timestamptz,
  closed_by bigint references staff,
  counted int,
  expected int,
  denominations jsonb,
  explanation text
);
create unique index one_open_shift on shift (device_id) where closed_at is null;
create index on shift (branch_id, opened_at desc);

create function guard_shift() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or old.closed_at is not null then
    raise exception 'append_only: closed shifts cannot change' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger shift_guard before update or delete on shift for each row execute function guard_shift();
create trigger no_truncate before truncate on shift for each statement execute function forbid_change();

-- Para që hyjnë ose dalin nga sirtari jashtë shitjeve.
create table cash_entry (
  id uuid primary key,
  shift_id uuid not null references shift,
  kind text not null check (kind in ('EXPENSE','DROP','ADD')),
  amount int not null check (amount > 0),
  note text not null default '',
  staff_id bigint not null references staff,
  at timestamptz not null
);
create index on cash_entry (shift_id);
create trigger cash_entry_append_only before update or delete on cash_entry for each row execute function forbid_change();

-- Pagesat e çdo porosie. Kthimi i lekëve është një rresht me shumë negative.
create table payment (
  id uuid primary key,
  order_id uuid not null references orders,
  shift_id uuid references shift,
  method text not null check (method in ('CASH','CARD_TERMINAL')),
  amount int not null check (amount <> 0),
  staff_id bigint references staff,
  at timestamptz not null
);
create index on payment (order_id);
create index on payment (shift_id);
create trigger payment_append_only before update or delete on payment for each row execute function forbid_change();
create trigger no_truncate before truncate on payment for each statement execute function forbid_change();

alter table orders
  add column device_id bigint references device,
  add column offline boolean not null default false,
  add column paid_at timestamptz,
  add column called_at timestamptz;

create table fiscal_document (
  id uuid primary key,
  order_id uuid not null references orders,
  kind text not null check (kind in ('SALE','CORRECTION')),
  corrects_id uuid references fiscal_document,
  branch_id bigint not null references branch,
  series text not null,
  year int not null,
  ordinal int not null check (ordinal > 0),
  nipt text not null,
  issued_at timestamptz not null,
  total int not null,
  vat jsonb not null,
  -- NSLF e llogarit lëshuesi; NIVF e kthen administrata pas dërgimit.
  nslf text not null,
  nivf text,
  test boolean not null,
  state text not null default 'QUEUED' check (state in ('QUEUED','REGISTERED')),
  attempts int not null default 0,
  last_error text,
  next_attempt_at timestamptz not null default now(),
  registered_at timestamptz,
  unique (series, year, ordinal)
);
create unique index one_document_per_kind on fiscal_document (order_id, kind);
create index fiscal_queue on fiscal_document (next_attempt_at) where state = 'QUEUED';

create function guard_fiscal() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or old.state = 'REGISTERED' or
     row(new.id, new.order_id, new.kind, new.corrects_id, new.series, new.year, new.ordinal, new.nipt, new.issued_at, new.total, new.vat, new.nslf, new.test)
     is distinct from
     row(old.id, old.order_id, old.kind, old.corrects_id, old.series, old.year, old.ordinal, old.nipt, old.issued_at, old.total, old.vat, old.nslf, old.test) then
    raise exception 'append_only: fiscal documents cannot change' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger fiscal_guard before update or delete on fiscal_document for each row execute function guard_fiscal();
create trigger no_truncate before truncate on fiscal_document for each statement execute function forbid_change();

insert into setting values ('shift.explainOver', '100');
