-- Who can see and do what. The website hides buttons; these rules are the real lock.

create function private.my_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = auth.uid() and active $$;
create function private.is(variadic roles text[]) returns boolean language sql stable security definer set search_path = '' as
$$ select coalesce(private.my_role() = any(roles), false) $$;
create function private.my_student() returns uuid language sql stable security definer set search_path = '' as
$$ select id from public.students where profile_id = auth.uid() and private.my_role() = 'student' $$;
create function private.my_lecturer() returns uuid language sql stable security definer set search_path = '' as
$$ select id from public.lecturers where profile_id = auth.uid() and private.my_role() = 'lecturer' $$;
create function private.my_classes() returns setof uuid language sql stable security definer set search_path = '' as
$$ select class_id from public.enrolments where student_id = private.my_student() and status <> 'withdrawn'
   union select id from public.classes where lecturer_id = private.my_lecturer() $$;

grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.today(), private.my_role(), private.is(text[]), private.my_student(),
  private.my_lecturer(), private.my_classes() to authenticated;

-- Nobody who is signed out can read anything.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon;
grant usage on all sequences in schema public to authenticated;
grant select on all tables in schema public to authenticated;
grant insert, update on public.students, public.lecturers, public.lecturer_rates, public.courses, public.classes,
  public.message_templates, public.expenses to authenticated;
grant update (role, active, full_name) on public.profiles to authenticated;
grant update (status) on public.sessions, public.enrolments to authenticated;
grant insert, update on public.invoices, public.work_logs to authenticated;
grant insert on public.payments, public.fee_followups to authenticated;
grant insert (direction, channel, student_id, lecturer_id, subject, body) on public.messages to authenticated;
grant update (status) on public.messages to authenticated;
grant update (status, paid_on, reference) on public.lecturer_payments to authenticated;
grant delete on public.expenses, public.message_templates to authenticated;
grant all on all tables in schema public to service_role;
grant usage on all sequences in schema public to service_role;
grant usage on schema private to service_role;
grant execute on all functions in schema private to service_role;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- people
create policy read_own_or_manager on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is('manager','admin')));
create policy manager_updates on public.profiles for update to authenticated
  using ((select private.is('manager')) and id <> (select auth.uid()));

create policy read on public.students for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')) or id = (select private.my_student()));
create policy add on public.students for insert to authenticated
  with check ((select private.is('manager','admin','receptionist')) and profile_id is null);
create policy edit on public.students for update to authenticated
  using ((select private.is('manager','admin','receptionist')));

create policy read on public.lecturers for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')) or id = (select private.my_lecturer()));
create policy add on public.lecturers for insert to authenticated
  with check ((select private.is('manager','admin')) and profile_id is null);
create policy edit on public.lecturers for update to authenticated using ((select private.is('manager','admin')));

create policy read on public.lecturer_rates for select to authenticated
  using ((select private.is('manager','accounts')) or lecturer_id = (select private.my_lecturer()));
create policy add on public.lecturer_rates for insert to authenticated with check ((select private.is('manager','accounts')));
create policy edit on public.lecturer_rates for update to authenticated using ((select private.is('manager','accounts')));

-- Linking a person to a login is done only by the invite-user function.
create function private.protect_login_link() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.profile_id is distinct from old.profile_id and auth.uid() is not null then
    raise exception 'Use Invite to connect a login'; end if;
  return new;
end $$;
create trigger protect_login_link before update on public.students for each row execute function private.protect_login_link();
create trigger protect_login_link before update on public.lecturers for each row execute function private.protect_login_link();

-- teaching
create policy read on public.courses for select to authenticated using ((select private.my_role()) is not null);
create policy add on public.courses for insert to authenticated with check ((select private.is('manager','admin')));
create policy edit on public.courses for update to authenticated using ((select private.is('manager','admin')));

create policy read on public.classes for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')) or id in (select private.my_classes()));
create policy add on public.classes for insert to authenticated with check ((select private.is('manager','admin')));
create policy edit on public.classes for update to authenticated using ((select private.is('manager','admin')));

create policy read on public.sessions for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')) or class_id in (select private.my_classes()));
create policy edit on public.sessions for update to authenticated using ((select private.is('manager','admin')));

create policy read on public.enrolments for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')) or student_id = (select private.my_student()));
create policy edit on public.enrolments for update to authenticated using ((select private.is('manager','admin','receptionist')));

create policy read on public.attendance for select to authenticated
  using ((select private.is('manager','admin','receptionist')) or student_id = (select private.my_student())
    or ((select private.my_lecturer()) is not null and exists (select 1 from public.sessions s where s.id = session_id)));

-- money in
create policy read on public.invoices for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')) or student_id = (select private.my_student()));
create policy add on public.invoices for insert to authenticated with check ((select private.is('manager','accounts')));
create policy edit on public.invoices for update to authenticated using ((select private.is('manager','accounts')));

create policy read on public.payments for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts'))
    or exists (select 1 from public.invoices i where i.id = invoice_id and i.student_id = (select private.my_student())));
create policy add on public.payments for insert to authenticated
  with check ((select private.is('manager','accounts')) or ((select private.is('receptionist')) and amount > 0));

create policy read on public.fee_followups for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')));
create policy add on public.fee_followups for insert to authenticated
  with check ((select private.is('manager','receptionist','accounts')) and created_by = (select auth.uid()));

-- lecturer hours and pay
create policy read on public.work_logs for select to authenticated
  using ((select private.is('manager','accounts')) or lecturer_id = (select private.my_lecturer()));
create policy add on public.work_logs for insert to authenticated
  with check (status = 'submitted' and payment_id is null and session_id is null
    and ((select private.is('manager','accounts')) or lecturer_id = (select private.my_lecturer())));
create policy edit on public.work_logs for update to authenticated
  using ((select private.is('manager','accounts'))) with check ((select private.is('manager','accounts')) and payment_id is null);

create policy read on public.lecturer_payments for select to authenticated
  using ((select private.is('manager','accounts')) or lecturer_id = (select private.my_lecturer()));
create policy edit on public.lecturer_payments for update to authenticated
  using ((select private.is('manager','accounts')) and status = 'to pay') with check ((select private.is('manager','accounts')));

-- running costs
create policy read on public.expenses for select to authenticated using ((select private.is('manager','accounts')));
create policy add on public.expenses for insert to authenticated with check ((select private.is('manager','accounts')));
create policy edit on public.expenses for update to authenticated using ((select private.is('manager','accounts')));
create policy remove on public.expenses for delete to authenticated using ((select private.is('manager','accounts')) and paid_on is null);

-- messages
create policy read on public.messages for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts'))
    or student_id = (select private.my_student()) or lecturer_id = (select private.my_lecturer()));
create policy staff_send on public.messages for insert to authenticated
  with check (direction = 'out' and created_by = (select auth.uid()) and (select private.is('manager','admin','receptionist','accounts')));
create policy write_to_centre on public.messages for insert to authenticated
  with check (direction = 'in' and channel = 'portal' and created_by = (select auth.uid())
    and (student_id = (select private.my_student()) or lecturer_id = (select private.my_lecturer())));
create policy mark_handled on public.messages for update to authenticated
  using (direction = 'in' and (select private.is('manager','admin','receptionist','accounts'))) with check (direction = 'in' and status = 'handled');

create policy read on public.message_templates for select to authenticated
  using ((select private.is('manager','admin','receptionist','accounts')));
create policy write on public.message_templates for all to authenticated
  using ((select private.is('manager','admin'))) with check ((select private.is('manager','admin')));

create policy read on public.audit_log for select to authenticated using ((select private.is('manager')));

-- ---------- actions called by the website ----------

-- Enrol a student and raise the fee as one or more monthly instalments.
create function public.enrol_student(p_student uuid, p_class uuid, p_fee numeric, p_instalments int, p_first_due date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare cls public.classes; ttl text; std numeric; eid uuid; part numeric; prev text;
begin
  if not private.is('manager','admin','receptionist') then raise exception 'You cannot enrol students'; end if;
  if p_instalments is null or p_instalments not between 1 and 12 then raise exception 'Choose between 1 and 12 instalments'; end if;
  if p_fee is null or p_fee < 0 or p_first_due is null then raise exception 'Enter the fee and the first due date'; end if;
  select * into cls from public.classes where id = p_class for update;
  if cls.id is null or cls.status <> 'open' then raise exception 'This class is not open for enrolment'; end if;
  if not exists (select 1 from public.students where id = p_student and status = 'active') then
    raise exception 'This student is not active'; end if;
  select title, fee into ttl, std from public.courses where id = cls.course_id;
  if p_fee < std and not private.is('manager','admin') then
    raise exception 'Only an admin or manager can agree a fee below the course price'; end if;
  select status into prev from public.enrolments where student_id = p_student and class_id = p_class;
  if prev in ('active','completed') then raise exception 'This student is already in this class'; end if;
  if (select count(*) from public.enrolments where class_id = p_class and status = 'active') >= cls.capacity then
    raise exception 'This class is full'; end if;
  insert into public.enrolments(student_id, class_id, agreed_fee) values (p_student, p_class, p_fee)
  on conflict (student_id, class_id) do update set status = 'active', agreed_fee = excluded.agreed_fee, enrolled_on = private.today()
  returning id into eid;
  part := trunc(p_fee / p_instalments, 2);
  if p_fee > 0 then
    if part = 0 then raise exception 'The fee is too small to split'; end if;
    insert into public.invoices(student_id, enrolment_id, description, amount, due_on)
    select p_student, eid,
      ttl || case when p_instalments > 1 then format(' (instalment %s of %s)', n, p_instalments) else '' end,
      case when n = p_instalments then p_fee - part * (p_instalments - 1) else part end,
      (p_first_due + make_interval(months => n - 1))::date
    from generate_series(1, p_instalments) n;
  end if;
  return eid;
end $$;

-- Save a class register. The lecturer's teaching hours are logged from it.
create function public.save_register(p_session uuid, p_marks jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.sessions; c public.classes;
begin
  select * into s from public.sessions where id = p_session for update;
  select * into c from public.classes where id = s.class_id;
  if s.id is null or not (private.is('manager','admin','receptionist') or coalesce(c.lecturer_id = private.my_lecturer(), false)) then
    raise exception 'You cannot take this register'; end if;
  if s.status = 'cancelled' then raise exception 'This class was cancelled'; end if;
  if s.session_date > private.today() then raise exception 'This class has not happened yet'; end if;
  if exists (select 1 from jsonb_each_text(p_marks) m where not exists (
      select 1 from public.enrolments e where e.class_id = c.id and e.student_id = m.key::uuid)) then
    raise exception 'A student on this register is not in the class'; end if;
  insert into public.attendance(session_id, student_id, status, marked_by)
  select p_session, key::uuid, value, auth.uid() from jsonb_each_text(p_marks)
  on conflict (session_id, student_id) do update
    set status = excluded.status, marked_by = excluded.marked_by, marked_at = now();
  update public.sessions set status = 'held' where id = p_session;
  if c.lecturer_id is not null then
    insert into public.work_logs(lecturer_id, session_id, work_date, hours, kind, note)
    values (c.lecturer_id, p_session, s.session_date, round(extract(epoch from s.end_time - s.start_time) / 3600, 2), 'teaching', c.name)
    on conflict (session_id) do nothing;
  end if;
end $$;

-- Lecturers get names only: no addresses, phone numbers, dates of birth or notes.
create function public.my_class_roster() returns table (class_id uuid, student_id uuid, student_no text, full_name text, status text)
language sql stable security definer set search_path = '' as $$
  select e.class_id, s.id, s.student_no, s.full_name, e.status
  from public.enrolments e join public.students s on s.id = e.student_id
  join public.classes c on c.id = e.class_id
  where c.lecturer_id = private.my_lecturer() and e.status <> 'withdrawn' $$;

create function public.my_lecturers() returns table (id uuid, full_name text)
language sql stable security definer set search_path = '' as $$
  select distinct l.id, l.full_name from public.lecturers l join public.classes c on c.lecturer_id = l.id
  where c.id in (select private.my_classes()) and private.my_student() is not null $$;

-- Turn approved, unpaid hours into one payment.
create function public.create_lecturer_payment(p_lecturer uuid, p_from date, p_to date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r numeric; h numeric; ids uuid[]; pid uuid;
begin
  if not private.is('manager','accounts') then raise exception 'You cannot create lecturer payments'; end if;
  select hourly_rate into r from public.lecturer_rates where lecturer_id = p_lecturer;
  if r is null then raise exception 'Set an hourly rate for this lecturer first'; end if;
  select array_agg(id), sum(hours) into ids, h from (
    select id, hours from public.work_logs where lecturer_id = p_lecturer and status = 'approved'
      and payment_id is null and work_date between p_from and p_to for update) x;
  if h is null then raise exception 'There are no approved, unpaid hours in this period'; end if;
  insert into public.lecturer_payments(lecturer_id, period_start, period_end, hours, hourly_rate, amount)
  values (p_lecturer, p_from, p_to, h, r, round(h * r, 2)) returning id into pid;
  update public.work_logs set payment_id = pid where id = any(ids);
  return pid;
end $$;

-- Copy last month's repeating costs into the given month. Safe to run twice.
create function public.copy_recurring_expenses(p_month date)
returns int language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', p_month)::date; n int;
begin
  if not private.is('manager','accounts') then raise exception 'You cannot add costs'; end if;
  insert into public.expenses(category, description, supplier, amount, due_on, recurring)
  select e.category, e.description, e.supplier, e.amount, (e.due_on + interval '1 month')::date, true
  from public.expenses e
  where e.recurring and e.due_on >= (m - interval '1 month') and e.due_on < m
    and not exists (select 1 from public.expenses x where x.category = e.category and x.description = e.description
      and x.due_on >= m and x.due_on < m + interval '1 month');
  get diagnostics n = row_count; return n;
end $$;

-- For messages a member of staff sent from their own WhatsApp or email app.
create function public.mark_sent_by_hand(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is('manager','admin','receptionist','accounts') then raise exception 'You cannot update messages'; end if;
  update public.messages set status = 'sent', sent_at = now(), error = null
  where id = p_message and direction = 'out' and status in ('queued','failed');
end $$;

-- Run daily by the scheduler: 3 days before a fee is due, then 1, 7 and 14 days after.
create function public.queue_fee_reminders() returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.messages(channel, student_id, subject, body, reminder_key, created_by)
  select ch.channel, s.id, 'Fee reminder',
    format('Hello %s, %s for %s %s on %s. Please pay at reception or by bank transfer. If you have already paid, please ignore this message.',
      split_part(s.full_name, ' ', 1), '£' || to_char(b.balance, 'FM999,990.00'), b.invoice_no,
      case when b.due_on >= private.today() then 'is due' else 'was due' end, to_char(b.due_on, 'FMDD Mon YYYY')),
    b.id || ':' || (private.today() - b.due_on) || ':' || ch.channel, null
  from public.invoice_balances b join public.students s on s.id = b.student_id
  cross join (values ('email'), ('whatsapp')) ch(channel)
  where b.status = 'open' and b.balance > 0 and s.status <> 'left'
    and private.today() - b.due_on in (-3, 1, 7, 14)
    and case ch.channel when 'email' then s.email_ok and s.email is not null else s.whatsapp_ok and s.phone is not null end
  on conflict (reminder_key) do nothing;
  get diagnostics n = row_count; return n;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.enrol_student(uuid,uuid,numeric,int,date), public.save_register(uuid,jsonb),
  public.my_class_roster(), public.my_lecturers(), public.create_lecturer_payment(uuid,date,date),
  public.copy_recurring_expenses(date), public.mark_sent_by_hand(uuid) to authenticated;
grant execute on function public.queue_fee_reminders() to service_role;
