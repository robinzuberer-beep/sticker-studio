# Migas sticker studio

Customer pays on Etsy, opens your sticker page, enters the order number and ZIP, adds a photo, sees a watermarked proof, asks for up to 2 changes and approves. You download the 300 dpi print file from `/admin.html`.

## Put it online at stickers.migasgifts.com
Bluehost shared hosting cannot run this kind of app (Bluehost's own limits page says Node.js is not supported there). Keep your main site on Bluehost and run only the sticker site on Render. Nothing on Bluehost changes.

1. Put this folder in a private GitHub repository.
2. At render.com choose New, then Web Service, and pick the repository. Build: `npm install`. Start: `npm start`. Plan: Starter (the free plan cannot keep files).
3. Under Advanced add a persistent disk: mount path `/data`, 1 to 5 GB. Without it, orders disappear on every restart.
4. Add the settings from `.env.example` as environment variables. Never put keys in the code.
5. In the service's Settings, Custom Domains, add `stickers.migasgifts.com`.
6. At Namecheap: Domain List, Manage next to migasgifts.com, Advanced DNS, Add New Record. Type `CNAME Record`, Host `stickers`, Value your Render address (looks like `migas-sticker-studio.onrender.com`). Do not touch the other records; they run your main site and email.
7. Back in Render press Verify. The secure padlock is set up for you. Then open `https://stickers.migasgifts.com/admin.html` and sign in.

## Connect OpenAI
Create an API key at platform.openai.com, add billing and set a monthly spending limit. This is billed separately from a ChatGPT subscription. Some accounts must verify their organization first. Until the key is set, the site runs in test mode and repeats the photo.

## Connect Etsy
1. At developer.etsy.com choose "Create a seller app". Copy the keystring and shared secret into the settings.
2. Add this callback address to the Etsy app: `https://stickers.migasgifts.com/admin/etsy/done`
3. On the admin page press "Connect Etsy". It asks only to read orders.

Until then, use "Add an order by hand" on the admin page.

## Paid extras
A buyer who types in the "Additional Sheet", "Ornament" or "Primary Position Add-On" box on Etsy gets that step on the site, after they approve the main sheet. "No" or "none" is ignored. The match is on the box title, so keep those words in the titles. If one is missed, tick it on the order in the admin page.
- Second sheet: an exact copy (you print two) or the other style, which gets its own proof.
- Ornament: the customer taps a picture. You download it by itself, sized by `ORNAMENT_INCHES`.
- Position stickers: 2 large stickers with their own proof.

## Email alerts
Sign up at resend.com with the email address that should get alerts, create an API key with sending access, and set `RESEND_API_KEY` and `ALERT_EMAIL` (that same address). Then press "Send me a test email" on the admin page. You get one email when an order is fully ready to print, and at most one an hour if sheets are failing. No customer details are in the emails.

## Before you launch
- Your six prompts (standard, sports, holiday, each in cartoon and realistic) are loaded. Change them any time on the admin page under "Your prompts"; no restart needed. Car, memorial and chibi prompts draw one sticker at a time and the site lays them out. 3 Different Looks makes 3 images and memorial makes 2, so those cost more per version.
- Print files are 3.5 x 6.75 inches at 300 dpi with a transparent background, to sit on a 4 x 7 sheet. Import them at 100% size. Keep `IMAGE_MODEL` on a gpt-image-2.5 model; gpt-image-2 no longer makes transparent backgrounds.
- Chibi: the 13 character images are in `assets/characters`, named after the Etsy choices. To swap one, replace the file and keep its name.
- Packages and choices live in `public/packages.js`. Names must match the Etsy variations.
- Under-18 photos are always 3D Cartoon with choices picked from lists. Keep that rule.
- Photos and art are deleted 60 days after the order is opened (`KEEP_DAYS`). Say so in a privacy policy.

## Try it on your computer
`npm install`, then `ADMIN_PASSWORD=test-password-1 npm start`, then open http://localhost:3000
