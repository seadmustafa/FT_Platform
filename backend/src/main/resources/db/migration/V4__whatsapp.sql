-- Faza 3: bisedat në WhatsApp.

create table conversation (
  id bigint generated always as identity primary key,
  phone text not null unique,
  name text not null default '',
  branch_id bigint references branch,
  locale text not null default 'sq',
  -- BOT: përgjigjet asistenti. HUMAN: bisedën e ka marrë një person dhe asistenti hesht.
  mode text not null default 'BOT' check (mode in ('BOT','HUMAN')),
  handoff_reason text check (handoff_reason in ('ASKED','ALLERGY','COMPLAINT','REFUND','MEDIA','UNCLEAR','NO_AI')),
  assigned_to bigint references staff,
  -- Porosia që pret konfirmimin e klientit. Versioni ndryshon me çdo propozim, që një buton i vjetër të mos konfirmojë diçka të re.
  draft jsonb,
  draft_version int not null default 0,
  unread int not null default 0,
  last_inbound_at timestamptz,
  last_message_at timestamptz not null default now(),
  claimed_until timestamptz not null default '-infinity',
  created_at timestamptz not null default now()
);
create index on conversation (last_message_at desc);

create table wa_message (
  id bigint generated always as identity primary key,
  conversation_id bigint not null references conversation on delete cascade,
  wa_id text unique,
  author text not null check (author in ('CUSTOMER','BOT','STAFF')),
  staff_id bigint references staff,
  body text not null,
  buttons jsonb not null default '[]',
  button_id text,
  -- Hyrëse: RECEIVED deri sa ta trajtojë asistenti, pastaj HANDLED. Dalëse: QUEUED, SENT ose FAILED.
  state text not null check (state in ('RECEIVED','HANDLED','QUEUED','SENT','FAILED')),
  error text,
  at timestamptz not null default now()
);
create index on wa_message (conversation_id, id);
create index wa_received on wa_message (conversation_id) where state = 'RECEIVED';
create index wa_queued on wa_message (id) where state = 'QUEUED';

alter table orders add column conversation_id bigint references conversation on delete set null;
create index on orders (conversation_id);

insert into setting values ('whatsapp.keepDays', '90');
