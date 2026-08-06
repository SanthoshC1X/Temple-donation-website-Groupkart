# Temple Donation Platform (MVP)

A lightweight donation platform that lets devotees in the USA sponsor **Temple
Seva Hampers** sourced in India and delivered to partnered temples in the USA.

- Frontend: HTML5 + CSS3 + vanilla ES6 (no frameworks, no build step)
- Backend: Google Apps Script Web App (REST)
- Database: Google Sheets
- Payments: Stripe Payment Element
- Hosting: any static host (Cloudflare Pages / Netlify / Firebase Hosting)

---

## Folder structure

```
temple_dotation/
├── index.html          Home (hero, about, hampers, steps, contact, cart drawer)
├── checkout.html       One page checkout + Stripe Payment Element
├── success.html        Thank you page (order id + amount)
├── privacy.html        Privacy policy
│
├── css/style.css       Tokens, components, layout
├── css/responsive.css  1024 / 768 / 560 breakpoints
│
├── js/api.js           CONFIG + Apps Script client (public)
├── js/ui.js            DOM helpers, toasts, header, success page
├── js/cart.js          localStorage cart ("temple-cart-v1")
├── js/app.js           Home page controller
├── js/checkout.js      Checkout + Stripe controller
│
├── images/             temple-hero.jpg, temple-about.jpg
├── assets/             (spare folder for fonts / icons)
│
├── apps-script/Code.gs The whole backend - paste into Apps Script
│
└── admin/
    ├── index.html      Password login
    ├── dashboard.html  Today's orders, revenue, products, customers
    ├── products.html   Product CRUD (table + modal + FAB)
    ├── orders.html     Orders, read only, with search
    ├── settings.html   Editable site content
    ├── css/admin.css
    └── js/api.js, js/admin.js
```

---

## Setup

### 1. Google Sheet

Create a new Google Sheet and copy its ID from the URL:

```
https://docs.google.com/spreadsheets/d/<THIS_IS_THE_ID>/edit
```

### 2. Apps Script backend

1. In the sheet: **Extensions → Apps Script**.
2. Replace `Code.gs` with the contents of `apps-script/Code.gs`.
3. **Project Settings → Script Properties**, add three properties:

   | Property            | Value                            |
   | ------------------- | -------------------------------- |
   | `SPREADSHEET_ID`    | the sheet id from step 1         |
   | `STRIPE_SECRET_KEY` | `sk_test_...` / `sk_live_...`    |
   | `ADMIN_PASSWORD`    | the password for the admin panel |

   The **secret key lives only here**. It is never sent to the browser.

4. Run `setup()` once from the editor. It creates the three tabs with headers
   and one starter settings row. Accept the authorisation prompt.
5. Run `seedProducts()` once. It loads the four SVBF South combos
   (Nitya Pooja Essentials $101, Naivedyam & Prasadam Kit $151,
   Festival Alankaram Kit $251, Veda & Vidya Support Kit $101). Then paste the
   combo image URLs into the `Image` column, or add them from the admin panel.
6. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
7. Copy the `/exec` URL.

### 3. Frontend

Paste the `/exec` URL and your Stripe **publishable** key:

- `js/api.js` → `CONFIG.API_BASE`, `CONFIG.STRIPE_PUBLISHABLE_KEY`
- `admin/js/api.js` → `ADMIN_CONFIG.API_BASE`

Then deploy the folder to any static host, or run it locally:

```bash
python -m http.server 8000
```

Public site: `http://localhost:8000/`
Admin panel: `http://localhost:8000/admin/`

---

## Sheets schema

**Products**

| ID   | Image | Name                   | Tagline          | Description                          | Price | Active |
| ---- | ----- | ---------------------- | ---------------- | ------------------------------------ | ----- | ------ |
| P001 | url   | Nitya Pooja Essentials | For Daily Poojas | Brass Deepam (Nilavilakku)<br>Camphor, Incense, Dhoop | 101 | TRUE |

`Tagline` is the small line under the combo name. `Description` holds the kit
contents **one item per line** — each line renders as one bullet on the website
card and in the admin "Includes" count.

**Orders** (written by the backend, read-only in the admin panel)

| Order ID         | Date                     | Customer Name | Email | Phone | Products                  | Amount | Stripe Payment ID | Payment Status |
| ---------------- | ------------------------ | ------------- | ----- | ----- | ------------------------- | ------ | ----------------- | -------------- |
| TD-20260805-4821 | 2026-08-05T14:03:11.000Z | Devotee Name  | ...   | ...   | Temple Flower Offering x2 | 50     | pi_3Xxxxx         | Paid           |

**Settings** — a `Key | Value` tab, one row per field

| Key | Value |
| --- | --- |
| hero.style | 1 |
| hero.title | Meaningful Donations. |
| about.image | images/temple-about.jpg |
| … | … |

`setup()` seeds every key with a default and is safe to re-run — it only adds
keys that are missing, so existing values survive.

Edit these from **Admin → Website**, not by hand. That page is one card per
website section, in the order a visitor scrolls them, each with its text
fields, its image field (with a live thumbnail) and a **Layout** picker.

Every `<section>.style` key holds `1`, `2` or `3`. **Style 1 is the recommended
default for every section.**

| Section | Style 1 (default) | Style 2 | Style 3 |
| --- | --- | --- | --- |
| `hero` | Centre overlay | Left overlay | Split banner |
| `about` | Image first | Text first | Image background |
| `combos` | One card per row | Horizontal scroll | Compact list |
| `promise` | Stacked cards | Horizontal icons | Dark strip |
| `steps` | Vertical timeline | Numbered cards | Icon steps |
| `contact` | Centre card | Dark card | Simple list |
| `footer` | Three columns | Centred | Two columns |

An unrecognised style falls back to 1, and a blank text value keeps the
built-in default rather than emptying the page.

### Mobile

Below 768px **every style collapses to one thumb-friendly column**, whatever the
admin picked. On a phone consistency beats variety - the goal is completing the
donation, not exploring layouts. A phone always gets:

- Hero - full-width image, centred text overlay
- About - image on top, text below
- Seva Hampers - one full-width card per row
- Trust - three stacked cards
- How it works - vertical timeline
- Contact - single centred card
- Footer - centred

The only two styles that keep sideways motion on mobile are the ones chosen for
it: `combos` style 2 and `promise` style 2 become snap-scrolling carousels.

Because a desktop `[data-section][data-style="n"]` rule is more specific than a
plain `[data-section]` one, the mobile overrides in `css/responsive.css` are
written as `[data-section="x"][data-style]` so they win. Drop the `[data-style]`
and a style-3 desktop rule leaks onto phones.

### Colours

**Admin → Website → Colours** sets four values; the hover, soft and muted shades
are derived from them in `UI.applyTheme()` (`js/ui.js`), which writes CSS custom
properties on `:root`:

| Setting | Drives |
| --- | --- |
| `theme.primary` | headings, buttons, links (+ `--color-primary-dark`, `--color-primary-soft`) |
| `theme.accent` | hero button, eyebrow labels, badges (+ `--color-accent-soft`) |
| `theme.background` | page background (+ `--color-border`) |
| `theme.text` | body text (+ `--color-muted`) |

Each field is a swatch picker paired with a hex box. The hex box is what gets
saved, and an invalid hex is ignored rather than written.

The palette applies site-wide **including the cart drawer and checkout** - their
colours follow the theme, their layout never changes.

Two implementation notes, both learned the hard way:

- Colour declarations use the `background-color` longhand, not the `background`
  shorthand. Blink can hold a stale value for a shorthand containing `var()` on
  an element that also transitions `background-color`.
- `applyTheme()` adds a `.theme-switching` class that kills transitions, sets the
  properties, forces one synchronous reflow, then removes the class. Deferring
  that removal to `requestAnimationFrame` or a timer is unreliable - the recalc
  gets batched with the removal, and rAF never fires in a hidden tab.

`temple.address` is multi-line (Alt+Enter in Sheets) and renders as-is at
checkout. `readSettings()` also returns `templeName`, `templeAddress`,
`contactEmail` and `contactPhone` as aliases, so the checkout page needed no
changes.

### Image uploads

Image fields (Website → Hero/About, and the Products modal) take a file from
the device: **Choose file** or drag-and-drop. What happens:

1. The browser draws the picture into a canvas capped at **1600px** on its
   longest side and re-encodes it — JPEG at 0.85 quality, or PNG if the source
   was PNG so logos keep transparency. A 6 MB phone photo lands around 250 KB.
2. It is sent to Apps Script as base64 (`image/upload`, admin token required).
3. Apps Script writes it to a Drive folder named **Temple Donation Images**
   (or the folder in the `DRIVE_FOLDER_ID` script property), sets it to
   *anyone with the link → view*, and returns a URL.
4. The URL drops into the field's text box, so saving works exactly as it did
   when URLs were typed by hand. You can still paste a URL instead.

Limits: JPG / PNG / WebP only, 10 MB before resizing, 5 MB after.

Two things to know:

- **Drive is not a CDN.** The returned URL is
  `https://drive.google.com/thumbnail?id=<id>&sz=w1600`. Google has changed
  these endpoints before, so the response also carries `altUrl`
  (`https://lh3.googleusercontent.com/d/<id>=w1600`) pointing at the same file.
  If images ever stop loading, swap to that form. For a real CDN, move uploads
  to Cloudinary later — only `uploadImage()` in `Code.gs` would change.
- **Link sharing must be permitted.** If the Google account forbids
  "anyone with the link", the upload is rejected with a clear message and the
  file is trashed rather than leaving an image the website cannot load.

### How the binding works

`index.html` declares what is editable — adding a field needs no JS change:

- `data-text="hero.title"` → element text comes from that key
- `data-image="about.image"` → element `src` comes from that key
- `data-section="hero"` → element gets `data-style` from `hero.style`, and
  `css/style.css` styles `[data-section="hero"][data-style="2"]` and so on

To make one more thing editable: add the attribute in `index.html`, a default
in `DEFAULT_SETTINGS` (`Code.gs`), and the field in `SECTION_SCHEMA`
(`admin/js/admin.js`).

The cart drawer and checkout are deliberately **not** themeable — they stay
identical in every style.

---

## API

All responses are JSON: `{ ok: true, data }` or `{ ok: false, error }`.

| Method | Path                  | Auth  | Purpose                             |
| ------ | --------------------- | ----- | ----------------------------------- |
| GET    | `?path=products`      | -     | Active products for the website     |
| GET    | `?path=products/all`  | token | All products for the admin panel    |
| GET    | `?path=settings`      | -     | Site content                        |
| GET    | `?path=orders&token=` | token | All orders, newest first            |
| GET    | `?path=stats&token=`  | token | Dashboard counters                  |
| POST   | `admin/login`         | -     | `{password}` → `{token, expiresIn}` |
| POST   | `payment/intent`      | -     | `{items:[{id,qty}]}` → clientSecret |
| POST   | `order/save`          | -     | Records the paid order              |
| POST   | `product/add`         | token | Create a product                    |
| POST   | `product/update`      | token | Update a product                    |
| POST   | `product/delete`      | token | Delete a product                    |
| POST   | `settings/update`     | token | Save site content                   |

POSTs send `{"path":"...","payload":{...}}` as `text/plain` so the browser makes
a _simple_ request — Apps Script cannot answer a CORS preflight.

---

## Payment flow

1. Checkout loads and calls `payment/intent` with cart **ids and quantities only**.
2. The backend re-prices the order from the Products sheet and creates the Stripe
   PaymentIntent. A tampered client cannot change the amount.
3. Stripe Payment Element confirms the payment in the browser
   (`redirect: "if_required"`).
4. On `succeeded`, the browser calls `order/save`. The backend takes a script
   lock and refuses to write a second row for the same PaymentIntent, so a retry
   or refresh cannot duplicate an order.
5. The cart is cleared and the browser lands on `success.html`.

## Security notes

- The Stripe secret key and the admin password only exist in Apps Script
  Script Properties.
- Admin sessions are opaque UUID tokens held in `CacheService` for 6 hours and
  in the browser's `sessionStorage`. An expired token bounces the admin back to
  the login screen.
- Prices and totals are always recomputed server-side.
- Every value coming out of the sheet is HTML-escaped before it is rendered.

## Known MVP limits

- Admin sessions live in `CacheService`; a cache eviction ends the session early
  and the admin signs in again.
- `order/save` is called by the browser. If the tab dies between a successful
  charge and the save, the payment exists in Stripe but not in the sheet. A
  Stripe webhook would close that gap — out of scope for the MVP.
- Order IDs use a random 4-digit suffix per day, so a collision is possible at
  very high volume.
#   T e m p l e - d o n a t i o n - w e b s i t e - G r o u p k a r t  
 