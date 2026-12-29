// The only file you need to edit to go live. Both Supabase values are safe to publish:
// the database rules decide what each person can see. Never put a "secret" key here.
export const config = {
  centreName: 'Tuition Centre',
  supabaseUrl: 'https://rdhyowqqcucrmwlpwoxi.supabase.co', // empty = demo with made-up people
  supabasePublishableKey: 'sb_publishable_UpODTXbmmXjkGI4HrQgeSA_eyCuMJU0',
  currency: 'GBP',
  timeZone: 'Europe/London',
  countryCode: '+44',         // added to phone numbers typed without one
  howToPay: 'Pay at reception by card or cash, or by bank transfer using your invoice number as the reference.',
};
