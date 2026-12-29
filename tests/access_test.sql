-- Signs in as each role in turn and checks what it can and cannot do.
create schema t; grant usage on schema t to authenticated, anon;
create function t.ok(cond boolean, what text) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FAILED: %', what; end if; raise notice 'ok  %', what; end $$;
create function t.denied(q text, what text) returns void language plpgsql as $$
declare n int;
begin
  begin execute q; get diagnostics n = row_count;
  exception when others then
    if sqlerrm ~ 'does not exist|syntax error|ambiguous' then raise exception 'BROKEN TEST %: %', what, sqlerrm; end if;
    raise notice 'ok  % (%)', what, sqlerrm; return; end;
  if n = 0 then raise notice 'ok  % (no rows changed)', what; return; end if;
  raise exception 'FAILED: % was allowed', what;
end $$;
grant execute on all functions in schema t to authenticated, anon;
create function t.uid(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || n)::uuid $$;
grant execute on function t.uid(int) to authenticated, anon;
\set as_user 'set role authenticated; select set_config(''request.jwt.sub'', t.uid(:who)::text, false)'

insert into auth.users select t.uid(n), 'u'||n||'@example.com' from generate_series(1,9) n;
insert into profiles(id, role, full_name, email, active) values
 (t.uid(1),'manager','Mo','u1@example.com',true),(t.uid(2),'admin','Ada','u2@example.com',true),
 (t.uid(3),'receptionist','Rae','u3@example.com',true),(t.uid(4),'accounts','Ann','u4@example.com',true),
 (t.uid(5),'student','Sam One','u5@example.com',true),(t.uid(6),'lecturer','Lee One','u6@example.com',true),
 (t.uid(7),'manager','Gone','u7@example.com',false),(t.uid(9),'student','Sue Two','u9@example.com',true);

-- ADMIN sets up teaching
\set who 2
:as_user;
insert into courses(id, code, title, fee) values (t.uid(1),'MA','Maths',300);
insert into lecturers(id, full_name, email, phone, whatsapp_ok) values (t.uid(1),'Lee One','lee@example.com','+447700900001',true),(t.uid(2),'Liz Two','liz@example.com',null,false);
insert into classes(id, course_id, lecturer_id, name, weekdays, start_time, end_time, start_date, end_date, capacity)
 values (t.uid(1),t.uid(1),t.uid(1),'Maths A','{1,2,3,4,5,6,7}','18:00','20:00',private.today()-10,private.today()+10,2),
        (t.uid(2),t.uid(1),t.uid(2),'Maths B','{1}','10:00','11:30',private.today()-10,private.today()+10,5);
select t.ok((select count(*)=21 from sessions where class_id=t.uid(1)),'a class creates its own sessions');
select t.denied('select 1/count(*) from lecturer_rates','admin cannot see pay rates');
select t.ok((select count(*)=0 from expenses),'admin sees no running costs');
select t.denied($$update profiles set role='manager' where id=t.uid(2)$$,'admin cannot promote themselves');

-- RECEPTION registers, enrols and takes payments
\set who 3
:as_user;
insert into students(id, full_name, date_of_birth, email, phone, whatsapp_ok) values
 (t.uid(1),'Sam One','1990-05-01','sam@example.com','+447700900002',true),(t.uid(2),'Sue Two','1970-05-01','sue@example.com',null,false),
 (t.uid(3),'Sid Three','1980-05-01',null,null,false);
select t.denied($$insert into students(full_name,date_of_birth) values('Too Young',private.today()-interval '15 years')$$,'under 16 refused');
select t.denied($$insert into students(full_name,date_of_birth) values('No Guardian',private.today()-interval '17 years')$$,'under 18 without a guardian refused');
select enrol_student(t.uid(1),t.uid(1),300,3,private.today()-7) \g /dev/null
select enrol_student(t.uid(2),t.uid(1),300,1,private.today()+30) \g /dev/null
select t.ok((select sum(amount)=300 and count(*)=3 from invoices where student_id=t.uid(1)),'instalments add up to the fee');
select t.denied('select enrol_student(t.uid(3),t.uid(1),300,1,private.today())','full class refused');
select t.denied('select enrol_student(t.uid(3),t.uid(2),50,1,private.today())','reception cannot discount');
select t.denied('select enrol_student(t.uid(3),t.uid(2),300,null,private.today())','missing instalments refused');
insert into payments(invoice_id, amount, method) select id, 40, 'cash' from invoices where student_id=t.uid(1) order by due_on limit 1;
select t.ok((select balance=60 from invoice_balances where student_id=t.uid(1) order by due_on limit 1),'balance goes down after a payment');
select t.denied($$insert into payments(invoice_id, amount, method) select id, 100, 'cash' from invoices where student_id=t.uid(1) order by due_on limit 1$$,'overpayment refused');
select t.denied($$insert into payments(invoice_id, amount, method) select id, -10, 'cash' from invoices where student_id=t.uid(1) order by due_on limit 1$$,'reception cannot refund');
select t.denied('update payments set amount=1','payments cannot be edited');
select t.denied('delete from payments','payments cannot be deleted');
insert into fee_followups(invoice_id, channel, outcome) select id,'phone','Will pay Friday' from invoices limit 1;
select t.ok((select count(*)=0 from work_logs),'reception sees no lecturer hours');
insert into messages(channel, student_id, subject, body) values ('whatsapp',t.uid(1),'Hi','Hello');
select t.ok((select address='+447700900002' and status='queued' from messages limit 1),'message picks up the phone number');
select t.denied($$insert into messages(channel, student_id, body) values ('whatsapp',t.uid(2),'Hello')$$,'WhatsApp needs a number and consent');
select t.denied($$insert into messages(channel, body) values ('email','Hello')$$,'message needs a recipient');
select t.denied($$insert into messages(channel, student_id, body, status) values ('email',t.uid(1),'x','sent')$$,'cannot fake a sent message');
select mark_sent_by_hand(id) from messages \g /dev/null
select t.ok((select status='sent' from messages limit 1),'message can be marked as sent by hand');

reset role; select set_config('request.jwt.sub','',false) \g /dev/null
update students set profile_id=t.uid(5) where id=t.uid(1); update students set profile_id=t.uid(9) where id=t.uid(2);
update lecturers set profile_id=t.uid(6) where id=t.uid(1);
select t.ok(queue_fee_reminders()=2,'reminders queued by email and WhatsApp at 7 days late');
select t.ok(queue_fee_reminders()=0,'the same reminder is not queued twice');

-- LECTURER
\set who 6
:as_user;
select t.ok((select count(*)=1 from classes),'lecturer sees only their own class');
select t.ok((select count(*)=0 from students),'lecturer cannot read student records');
select t.ok((select count(*)=2 from my_class_roster()),'lecturer gets names for their class');
select t.ok((select count(*)=0 from invoices),'lecturer sees no fees');
select save_register(id, jsonb_build_object(t.uid(1),'present',t.uid(2),'absent')) from sessions where session_date=private.today()-1 \g /dev/null
select save_register(id, jsonb_build_object(t.uid(1),'late',t.uid(2),'absent')) from sessions where session_date=private.today()-1 \g /dev/null
select t.ok((select count(*)=1 and sum(hours)=2 from work_logs),'register logs 2 teaching hours once');
select t.denied($$select save_register(id,'{}') from sessions where session_date=private.today()+1$$,'future register refused');
select t.denied(format('select save_register((select id from sessions where session_date=private.today()-2), %L)', jsonb_build_object(t.uid(3),'present')),'student outside the class refused');
insert into work_logs(lecturer_id, work_date, hours, kind) values (t.uid(1),private.today()-1,1.5,'marking');
select t.denied($$insert into work_logs(lecturer_id, work_date, hours, status) values (t.uid(1),private.today(),5,'approved')$$,'lecturer cannot approve own hours');
select t.denied($$update work_logs set status='approved'$$,'lecturer cannot change status');
select t.denied($$insert into work_logs(lecturer_id, work_date, hours) values (t.uid(2),private.today(),5)$$,'lecturer cannot log for others');
select t.denied('update lecturer_rates set hourly_rate=99','lecturer cannot set a rate');

-- ACCOUNTS
\set who 4
:as_user;
select t.denied('select create_lecturer_payment(t.uid(1),private.today()-30,private.today())','no rate, no payment');
insert into lecturer_rates values (t.uid(1),30);
update work_logs set status='approved';
select create_lecturer_payment(t.uid(1),private.today()-30,private.today()) \g /dev/null
select t.ok((select amount=105 and hours=3.5 from lecturer_payments),'3.5 hours at 30 is 105');
select t.denied('select create_lecturer_payment(t.uid(1),private.today()-30,private.today())','hours are paid once only');
select t.denied('update work_logs set hours=9','paid hours are locked');
update lecturer_payments set status='paid', paid_on=private.today(), reference='BACS';
select t.denied($$update lecturer_payments set status='to pay', paid_on=null$$,'paid payments are locked');
insert into expenses(category, description, amount, due_on, recurring) values ('rent','Rent',1000,(date_trunc('month',private.today())-interval '1 month')::date,true);
select t.ok(copy_recurring_expenses(private.today())=1 and copy_recurring_expenses(private.today())=0,'repeating costs copy once');
insert into payments(invoice_id, amount, method) select id, -10, 'cash' from invoices where student_id=t.uid(1) order by due_on limit 1;
select t.ok(true,'accounts can refund');
select t.denied($$update invoices set status='void' where id=(select id from invoice_balances where paid>0 limit 1)$$,'paid invoice cannot be cancelled');
select t.ok((select count(*)=0 from attendance),'accounts sees no attendance');
select t.ok((select count(*)=0 from audit_log),'accounts cannot read the audit log');

-- STUDENT
\set who 5
:as_user;
select t.ok((select count(*)=1 from students),'student sees only themselves');
select t.ok((select count(*)=3 from invoices),'student sees only their own fees');
select t.ok((select count(*)=2 from payments),'student sees only their own payments');
select t.ok((select count(*)=1 from attendance),'student sees only their own attendance');
select t.ok((select count(*)=0 from lecturers),'student cannot read lecturer records');
select t.ok((select count(*)=1 from my_lecturers()),'student sees their lecturer''s name');
select t.ok((select count(*)=0 from lecturer_payments) and (select count(*)=0 from expenses) and (select count(*)=0 from fee_followups),'student sees no pay, costs or follow-up notes');
select t.denied($$update students set full_name='X'$$,'student cannot edit records');
insert into messages(direction, channel, student_id, body) values ('in','portal',t.uid(1),'I will be late');
select t.ok((select status='received' from messages where direction='in'),'message to the centre shows as new');
select t.denied($$insert into messages(direction, channel, student_id, body) values ('in','portal',t.uid(2),'x')$$,'student cannot write as someone else');
select t.denied($$insert into messages(channel, student_id, body) values ('email',t.uid(1),'x')$$,'student cannot send email from the centre');
select t.denied('select queue_fee_reminders()','student cannot trigger reminders');

-- MANAGER, disabled staff, no profile, signed out
\set who 1
:as_user;
select t.ok((select count(*)>5 from audit_log),'manager can read the audit log');
select t.denied($$update profiles set role='admin' where id=t.uid(1)$$,'manager cannot lock themselves out');
update messages set status='handled' where direction='in';
\set who 7
:as_user;
select t.ok((select count(*)=0 from students) and (select count(*)=0 from courses),'disabled staff see nothing');
\set who 8
:as_user;
select t.ok((select count(*)=0 from students) and (select count(*)=0 from courses),'login without a profile sees nothing');
set role anon; select set_config('request.jwt.sub','',false) \g /dev/null
select t.denied('select 1/count(*) from students','signed-out visitors are refused');
select t.denied('select enrol_student(t.uid(1),t.uid(2),1,1,current_date)','signed-out visitors cannot call actions');
