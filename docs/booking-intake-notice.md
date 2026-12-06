# Lightweight web intake notices
The booking form keeps sending the original request and customer receipt through EmailJS. The optional Netlify Forms notice posts only the service, tentative status, dog name and requested dates. It never uses the customer's email as a recipient, and does not include contact info, personal ID, free text or attachments. General enquiries are excluded. This does not observe confirmations, cancellations, replies or historical mail.

## Enable only after verifying the hosting plan and mailbox
1. Confirm this site's Netlify plan permits these form submissions without an additional charge, and that form detection is enabled. Deploy with `VITE_BOOKING_INTAKE_NOTICE` unset.
2. In **Forms > Submission notifications**, add an email notification for **clever-dog-bokningsnotis** only. Put the approved recipient (the dedicated Gmail plus address) in Netlify, not in this public repo. Have the mailbox owner confirm the recipient if prompted.
3. Set `VITE_BOOKING_INTAKE_NOTICE=true` only in the intended environment and deploy again. Send one synthetic enquiry using a company-controlled return address and verify the original and customer receipt, then verify the notice arrives with the correct Gmail label and no extra fields. Clean up the test record if appropriate.
4. To stop notices, remove the form notification immediately and unset the flag before redeploying. This does not disable the original booking email.

Netlify will store the reduced form submission in its dashboard; review its retention and access. Form data does not represent confirmed bookings.

Run locally: `node --test scripts/test-booking-intake-notice.mjs` (Node 24).
