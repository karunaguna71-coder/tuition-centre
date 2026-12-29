# Setting up email and WhatsApp

Messages go only to people who have agreed to that channel on their record. Secrets below are saved in Supabase, never in the website.

## Email (Resend)

1. Create an account at resend.com, add your domain, and create an API key.
2. Save the settings:

       supabase secrets set CENTRE_NAME="Your Centre" SITE_URL="https://your-site.example" \
         RESEND_API_KEY="..." EMAIL_FROM="Your Centre <hello@your-domain.example>" EMAIL_REPLY_TO="office@your-domain.example"

Replies to emails arrive in your normal inbox, not on the website.

Invitations and password resets are sent by Supabase itself. Its built-in sender is limited, so add your own SMTP details (Resend provides them) under Authentication in the dashboard before you invite everyone.

## WhatsApp (Meta Cloud API)

You need a Meta Business account and a phone number for the centre. Use a number that is not on WhatsApp. To use one that is, you must first delete its WhatsApp account: the chat history is lost, and the number stops working in the phone app. The only way to keep both is through a Meta partner, which this project does not support yet.

1. At developers.facebook.com, create a Business app and add WhatsApp. Note the phone number ID, and create a permanent system-user token.
2. In WhatsApp Manager, create a template named `centre_message`, category Utility, language English (UK), with this text:

       Message from {{1}}: {{2}} You can reply here if you have a question.

   Meta must approve it. It is needed because free text is allowed only within 24 hours of a person's last WhatsApp to you. Meta may reject or recategorise a template this general; if so, submit narrower ones, such as a fee reminder, and ask Claude to connect them.
3. Save the settings:

       supabase secrets set WHATSAPP_TOKEN="..." WHATSAPP_PHONE_ID="..." WHATSAPP_APP_SECRET="..." WHATSAPP_VERIFY_TOKEN="a-long-random-word"

4. To receive replies, set the app's webhook address to `https://YOUR-PROJECT-REF.supabase.co/functions/v1/whatsapp-webhook`, use the same verify token, and subscribe to `messages`.

Meta charges for some messages. Check current prices before sending to everyone.

## Automatic fee reminders

Reminders go out 3 days before a fee is due, then 1, 7 and 14 days after, and stop when it is paid. Turn on the `pg_cron` and `pg_net` extensions in the dashboard, choose a long random word, save it with `supabase secrets set CRON_SECRET="..."`, then run this in the SQL editor:

    select vault.create_secret('THE-SAME-RANDOM-WORD', 'cron_secret');
    select cron.schedule('fee-reminders', '0 9 * * *', $$
      select net.http_post(
        url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/send-messages',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
        body := '{}'::jsonb, timeout_milliseconds := 60000)
    $$);

Send yourself a test message on both channels before turning this on.
