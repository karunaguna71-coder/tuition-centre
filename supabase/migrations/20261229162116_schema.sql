-- Tuition centre: tables, integrity rules and automatic behaviour.
create schema if not exists private;
revoke all on schema private from public;

create or replace function private.today() returns date language sql stable
set search_path = '' as $$ select (now() at time zone 'Europe/London')::date $$;

-- ---------- people ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('manager','admin','receptionist','accounts','student','lecturer')),
  full_name text not null,
  email text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create sequence public.student_no_seq start 1001;
create table public.students (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  student_no text not null unique default 'S' || nextval('public.student_no_seq'),
  full_name text not null check (length(trim(full_name)) > 1),
  date_of_birth date not null,
  email text,
  phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  address text,
  emergency_name text,
  emergency_phone text,
  email_ok boolean not null default true,
  whatsapp_ok boolean not null default false,
  status text not null default 'active' check (status in ('active','paused','left')),
  notes text,
  created_at timestamptz not null default now()
);

create table public.lecturers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null check (length(trim(full_name)) > 1),
  email text,
  phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  subjects text,
  email_ok boolean not null default true,
  whatsapp_ok boolean not null default false,
  status text not null default 'active' check (status in ('active','left')),
  created_at timestamptz not null default now()
);

-- Kept apart from lecturers so that reception and admin never see pay rates.
create table public.lecturer_rates (
  lecturer_id uuid primary key references public.lecturers(id) on delete cascade,
  hourly_rate numeric(8,2) not null check (hourly_rate >= 0)
);

-- ---------- teaching ----------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text,
  fee numeric(10,2) not null check (fee >= 0),
  active boolean not null default true
);

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id),
  lecturer_id uuid references public.lecturers(id),
  name text not null,
  room text,
  weekdays int[] not null check (cardinality(weekdays) > 0 and weekdays <@ array[1,2,3,4,5,6,7]), -- 1 = Monday
  start_time time not null,
  end_time time not null,
  start_date date not null,
  end_date date not null,
  capacity int not null default 12 check (capacity > 0),
  status text not null default 'open' check (status in ('open','closed')),
  check (end_time > start_time),
  check (end_date >= start_date and end_date <= start_date + 731)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  session_date date not null,
  start_time time not null,
  end_time time not null,
  status text not null default 'scheduled' check (status in ('scheduled','held','cancelled')),
  unique (class_id, session_date)
);
create index on public.sessions (session_date);

create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id),
  class_id uuid not null references public.classes(id),
  enrolled_on date not null default private.today(),
  agreed_fee numeric(10,2) not null check (agreed_fee >= 0),
  status text not null default 'active' check (status in ('active','completed','withdrawn')),
  unique (student_id, class_id)
);
create index on public.enrolments (class_id);

create table public.attendance (
  session_id uuid not null references public.sessions(id) on delete cascade,
  student_id uuid not null references public.students(id),
  status text not null check (status in ('present','late','absent','excused')),
  marked_by uuid references public.profiles(id),
  marked_at timestamptz not null default now(),
  primary key (session_id, student_id)
);
create index on public.attendance (student_id);

-- ---------- fees ----------
create sequence public.invoice_no_seq start 1001;
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique default 'INV-' || nextval('public.invoice_no_seq'),
  student_id uuid not null references public.students(id),
  enrolment_id uuid references public.enrolments(id),
  description text not null,
  amount numeric(10,2) not null check (amount > 0),
  issued_on date not null default private.today(),
  due_on date not null,
  status text not null default 'open' check (status in ('open','void'))
);
create index on public.invoices (student_id);

create sequence public.receipt_no_seq start 5001;
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique default 'R-' || nextval('public.receipt_no_seq'),
  invoice_id uuid not null references public.invoices(id),
  amount numeric(10,2) not null check (amount <> 0), -- negative = refund
  method text not null check (method in ('cash','card','bank transfer','other')),
  paid_on date not null default private.today(),
  reference text,
  recorded_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.payments (invoice_id);

create table public.fee_followups (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id),
  contacted_on date not null default private.today(),
  channel text not null check (channel in ('phone','email','whatsapp','in person')),
  outcome text not null,
  promised_on date,
  next_action_on date,
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.fee_followups (invoice_id);

create view public.invoice_balances with (security_invoker = true) as
select i.*, coalesce(sum(p.amount), 0) as paid, i.amount - coalesce(sum(p.amount), 0) as balance
from public.invoices i left join public.payments p on p.invoice_id = i.id
group by i.id;

-- ---------- lecturer hours and pay ----------
create table public.lecturer_payments (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references public.lecturers(id),
  period_start date not null,
  period_end date not null,
  hours numeric(8,2) not null,
  hourly_rate numeric(8,2) not null,
  amount numeric(10,2) not null,
  status text not null default 'to pay' check (status in ('to pay','paid')),
  paid_on date,
  reference text,
  created_at timestamptz not null default now(),
  check ((status = 'paid') = (paid_on is not null))
);

create table public.work_logs (
  id uuid primary key default gen_random_uuid(),
  lecturer_id uuid not null references public.lecturers(id),
  session_id uuid unique references public.sessions(id) on delete set null,
  work_date date not null,
  hours numeric(5,2) not null check (hours > 0 and hours <= 16),
  kind text not null default 'teaching' check (kind in ('teaching','preparation','marking','meeting','other')),
  note text,
  status text not null default 'submitted' check (status in ('submitted','approved','rejected')),
  payment_id uuid references public.lecturer_payments(id),
  created_at timestamptz not null default now()
);
create index on public.work_logs (lecturer_id, work_date);

-- ---------- running costs ----------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('rent','electricity','gas','water','internet and phone','insurance','supplies','marketing','software','repairs','other')),
  description text not null,
  supplier text,
  amount numeric(10,2) not null check (amount > 0),
  due_on date not null,
  paid_on date,
  recurring boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.expenses (due_on);

-- ---------- messages ----------
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  subject text not null,
  body text not null
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  direction text not null default 'out' check (direction in ('out','in')),
  channel text not null check (channel in ('email','whatsapp','portal')),
  student_id uuid references public.students(id) on delete cascade,
  lecturer_id uuid references public.lecturers(id) on delete cascade,
  address text, -- email or phone used; filled automatically for outgoing messages
  subject text,
  body text not null check (length(body) between 1 and 4000),
  status text not null default 'queued'
    check (status in ('queued','sending','sent','delivered','read','failed','received','handled')),
  error text,
  provider_id text unique,
  reminder_key text unique, -- stops the same automatic reminder going out twice
  created_by uuid references public.profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  check (num_nonnulls(student_id, lecturer_id) <= 1)
);
create index on public.messages (created_at desc);
create index on public.messages (student_id);
create index on public.messages (lecturer_id);

-- ---------- audit ----------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  table_name text not null,
  row_id text,
  action text not null,
  old_row jsonb,
  new_row jsonb
);

create function private.audit() returns trigger language plpgsql security definer set search_path = '' as $$
declare o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
        n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  insert into public.audit_log(table_name, row_id, action, old_row, new_row)
  values (tg_table_name, coalesce(n->>'id', o->>'id', n->>'lecturer_id', o->>'lecturer_id'), lower(tg_op), o, n);
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['profiles','invoices','payments','lecturer_rates','lecturer_payments','work_logs','expenses'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

-- ---------- automatic behaviour ----------
create function private.check_student() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.date_of_birth > (private.today() - interval '16 years')::date then
    raise exception 'Students must be at least 16 years old';
  end if;
  if new.date_of_birth > (private.today() - interval '18 years')::date
     and (coalesce(trim(new.emergency_name),'') = '' or coalesce(trim(new.emergency_phone),'') = '') then
    raise exception 'A parent or guardian name and phone number is needed for students under 18';
  end if;
  return new;
end $$;
create trigger check_student before insert or update of date_of_birth, emergency_name, emergency_phone
  on public.students for each row execute function private.check_student();

-- A class creates its own dated sessions. Changing the timetable rebuilds future, unmarked ones.
create function private.build_sessions() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    delete from public.sessions s where s.class_id = new.id and s.status = 'scheduled'
      and s.session_date >= private.today()
      and not exists (select 1 from public.attendance a where a.session_id = s.id);
  end if;
  insert into public.sessions(class_id, session_date, start_time, end_time)
  select new.id, d::date, new.start_time, new.end_time
  from generate_series(new.start_date::timestamp, new.end_date::timestamp, interval '1 day') d
  where extract(isodow from d)::int = any(new.weekdays)
    and (tg_op = 'INSERT' or d::date >= private.today())
  on conflict (class_id, session_date) do nothing;
  return null;
end $$;
create trigger build_sessions_insert after insert on public.classes
  for each row execute function private.build_sessions();
create trigger build_sessions_update after update of weekdays, start_time, end_time, start_date, end_date on public.classes
  for each row when ((old.weekdays, old.start_time, old.end_time, old.start_date, old.end_date)
    is distinct from (new.weekdays, new.start_time, new.end_time, new.start_date, new.end_date))
  execute function private.build_sessions();

create function private.check_payment() returns trigger language plpgsql security definer set search_path = '' as $$
declare inv public.invoices; total numeric;
begin
  select * into inv from public.invoices where id = new.invoice_id for update;
  if inv.status = 'void' then raise exception 'This invoice has been cancelled'; end if;
  if new.paid_on > private.today() then raise exception 'The payment date cannot be in the future'; end if;
  select coalesce(sum(amount),0) + new.amount into total from public.payments where invoice_id = new.invoice_id;
  if total > inv.amount then raise exception 'That is more than the balance on %', inv.invoice_no; end if;
  if total < 0 then raise exception 'A refund cannot be more than the amount paid'; end if;
  new.recorded_by := coalesce(auth.uid(), new.recorded_by);
  return new;
end $$;
create trigger check_payment before insert on public.payments for each row execute function private.check_payment();

create function private.check_invoice() returns trigger language plpgsql security definer set search_path = '' as $$
declare paid numeric;
begin
  select coalesce(sum(amount),0) into paid from public.payments where invoice_id = new.id;
  if new.status = 'void' and paid <> 0 then raise exception 'Refund the payments before cancelling this invoice'; end if;
  if new.amount < paid then raise exception 'The amount cannot be less than what has been paid'; end if;
  return new;
end $$;
create trigger check_invoice before update on public.invoices for each row execute function private.check_invoice();

create function private.check_work_log() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.payment_id is not null then
    raise exception 'These hours are already in a payment'; end if;
  if new.work_date > private.today() then raise exception 'Hours cannot be logged for a future date'; end if;
  return new;
end $$;
create trigger check_work_log before insert or update on public.work_logs
  for each row execute function private.check_work_log();

-- Outgoing messages: look up the address and respect the person's contact choices.
create function private.prepare_message() returns trigger language plpgsql security definer set search_path = '' as $$
declare e text; p text; eok boolean; wok boolean; nm text;
begin
  if new.direction = 'in' then new.status := 'received'; return new; end if;
  if new.student_id is not null then
    select email, phone, email_ok, whatsapp_ok, full_name into e, p, eok, wok, nm from public.students where id = new.student_id;
  else
    select email, phone, email_ok, whatsapp_ok, full_name into e, p, eok, wok, nm from public.lecturers where id = new.lecturer_id;
  end if;
  if nm is null then raise exception 'Choose who the message is for'; end if;
  if new.channel = 'email' then
    if e is null then raise exception '% has no email address', nm; end if;
    if not eok then raise exception '% has not agreed to email', nm; end if;
    new.address := e;
  elsif new.channel = 'whatsapp' then
    if p is null then raise exception '% has no phone number', nm; end if;
    if not wok then raise exception '% has not agreed to WhatsApp', nm; end if;
    new.address := p;
  else
    new.status := 'sent'; new.sent_at := now();
  end if;
  return new;
end $$;
create trigger prepare_message before insert on public.messages for each row execute function private.prepare_message();

insert into public.message_templates(name, subject, body) values
 ('Fee reminder', 'Fee reminder', 'Hello {name}, a reminder that {balance} for {invoice} was due on {due}. Please pay at reception or by bank transfer. If you have already paid, please ignore this message.'),
 ('Class cancelled', 'Class cancelled', 'Hello {name}, your next class has been cancelled. We will let you know the new date soon.'),
 ('Missed class', 'We missed you', 'Hello {name}, we noticed you missed your last class. Please contact reception if you need help catching up.'),
 ('Hours reminder', 'Please check your hours', 'Hello {name}, please check your hours for this month and add anything that is missing.');
