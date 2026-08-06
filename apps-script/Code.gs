/**
 * ==========================================================================
 * Temple Donation Platform - Google Apps Script REST API
 * ==========================================================================
 *
 * ONE TIME SETUP
 * 1. Create a Google Sheet. Copy its ID from the URL.
 * 2. Extensions > Apps Script, paste this file as Code.gs.
 * 3. Project Settings > Script Properties, add:
 *      SPREADSHEET_ID    = <the sheet id>
 *      STRIPE_SECRET_KEY = sk_test_... (NEVER goes in frontend code)
 *      ADMIN_PASSWORD    = <the admin panel password>
 * 4. Run setup() once from the editor to create the three tabs + headers.
 * 5. Deploy > New deployment > Web app
 *      Execute as: Me
 *      Who has access: Anyone
 *    Copy the /exec URL into js/api.js and admin/js/api.js (API_BASE).
 *
 * ROUTING
 *   GET  ?path=products | settings | orders&token=... | stats&token=...
 *   POST body {"path":"...","payload":{...}}
 *     product/add | product/update | product/delete
 *     settings/update | order/save | payment/intent | admin/login
 *
 * All responses use the envelope { ok: true, data: ... }
 *                             or { ok: false, error: "message" }
 */

/* ==========================================================================
   Constants
   ========================================================================== */

var SHEET_PRODUCTS = 'Products';
var SHEET_ORDERS = 'Orders';
var SHEET_SETTINGS = 'Settings';
var SHEET_USERS = 'Users';

/**
 * Tagline is the short line under the name ("For Daily Poojas").
 * Description holds the contents of the kit, one item per line.
 */
var PRODUCT_HEADERS = [
  'ID',
  'Image',
  'Name',
  'Tagline',
  'Description',
  'Price',
  'Active',
  // Extra carousel shots, one URL per line. Kept in a single cell so adding a
  // photo never shifts a column - Image stays the primary/first one.
  'Gallery'
];

var USER_HEADERS = [
  'User ID',
  'Name',
  'Email',
  'Phone',
  'Device ID',
  'Created Date',
  'Last Order Date',
  'Total Orders',
  'Total Spent'
];

var ORDER_HEADERS = [
  'Order ID',
  'User ID',
  'Date',
  'Customer Name',
  'Email',
  'Phone',
  'Products',
  'Product Details', // JSON string of detailed product info
  'Amount',
  'Stripe Payment ID',
  'Payment Status'
];

/**
 * Settings is a Key/Value tab - one row per field. This keeps the sheet
 * readable as the number of editable fields grows, and means adding a field
 * never shifts a column.
 */
var SETTINGS_HEADERS = ['Key', 'Value'];

/**
 * Every editable field, with its default. The admin Settings page builds its
 * form from the same key list (admin/js/admin.js > SECTION_SCHEMA).
 *
 * "<section>.style" holds 1, 2 or 3 and selects one of three layouts for that
 * section on the website.
 */
var DEFAULT_SETTINGS = [
  ['brand.name', 'SVBF South'],
  ['brand.subname', 'Sri Sharadamba Temple'],
  // Shown in the header and footer of every page.
  ['brand.logo', 'images/groupkart_icon_variant.png'],

  // Palette. Applied as CSS custom properties, so these also re-skin the cart
  // drawer and the checkout page (their layout is never changed).
  ['theme.primary', '#8B1E3F'],
  ['theme.accent', '#F59E0B'],
  ['theme.background', '#FFF8F1'],
  ['theme.text', '#333333'],

  ['hero.style', '1'],
  // Extra banner images, one URL per line. With any set, the hero fades
  // between hero.image and these.
  ['hero.gallery', ''],
  ['hero.eyebrow', 'Pooja - Culture - Community - Seva'],
  ['hero.title', 'Meaningful Donations.'],
  ['hero.titleAccent', 'Divine Impact.'],
  [
    'hero.subtitle',
    'Sponsor authentic Seva offerings sourced directly from India and ' +
      'delivered to SVBF South, Houston, TX.'
  ],
  ['hero.ctaLabel', 'Choose Your Seva'],
  ['hero.image', 'images/temple-hero.jpg'],
  ['hero.badge1', 'Sourced from India'],
  ['hero.badge2', 'Delivered to the Temple'],
  ['hero.badge3', '100% Towards Seva'],

  ['about.style', '1'],
  ['about.eyebrow', 'Our Temple'],
  ['about.title', 'About Our Temple'],
  [
    'about.text',
    'Sri Sharadamba Temple (SVBF South) serves devotees through daily poojas, ' +
      'festivals, cultural programs and community seva. Every offering you ' +
      'sponsor is sourced with the same devotion shown in the sanctum, then ' +
      'carried from India to the temple in Houston.'
  ],
  ['about.image', 'images/temple-about.jpg'],

  ['combos.style', '1'],
  ['combos.eyebrow', 'Sponsor a Seva'],
  ['combos.title', 'Choose Your Seva Hamper'],

  // Wording printed on every combo card.
  ['combos.comboPrefix', 'Combo'],
  ['combos.includesLabel', 'Includes'],
  ['combos.priceSuffix', '/ Combo'],
  ['combos.ctaLabel', 'Add to Cart'],
  [
    'combos.subtitle',
    'Your donation will be used for Daily Poojas, Festivals, Cultural ' +
      'Programs and Community Seva.'
  ],

  ['promise.style', '1'],
  ['promise.eyebrow', 'Why sponsor with us'],
  ['promise.title', 'Trusted by Devotees'],
  ['promise.item1Title', 'Sourced from India'],
  [
    'promise.item1Text',
    'Every item is sourced and packed fresh by our partners in India.'
  ],
  ['promise.item2Title', 'Delivered to the Temple'],
  [
    'promise.item2Text',
    'Your hamper is delivered directly to SVBF South, Houston, TX.'
  ],
  ['promise.item3Title', '100% Towards Seva'],
  [
    'promise.item3Text',
    'Your donation goes to Temple Poojas, Festivals and Community Seva.'
  ],

  ['steps.style', '1'],
  ['steps.eyebrow', 'How it works'],
  ['steps.title', 'From India to Your Temple'],
  ['steps.subtitle', 'In Three Simple Steps'],
  ['steps.item1Title', 'Choose Your Seva'],
  [
    'steps.item1Text',
    'Pick the hamper you wish to sponsor and complete a simple, two-minute ' +
      'donation.'
  ],
  ['steps.item2Title', 'We Prepare Fresh Offerings'],
  [
    'steps.item2Text',
    'Our partners in India source and pack your offering fresh, with complete ' +
      'care and purity.'
  ],
  ['steps.item3Title', 'Delivered To Your Temple'],
  [
    'steps.item3Text',
    'The hamper reaches the partnered temple in the USA and is offered on ' +
      'your behalf.'
  ],

  ['contact.style', '1'],
  ['contact.eyebrow', 'Contact'],
  ['contact.title', 'We Are Here To Help'],

  ['temple.name', 'SVBF South (Sri Sharadamba Temple)'],
  ['temple.address', 'Houston, TX\nUnited States'],
  ['temple.timings', 'Mon – Sun: 8:00 AM – 8:00 PM'],
  ['contact.email', ''],
  ['contact.phone', ''],

  ['footer.style', '1'],
  [
    'footer.text',
    'Meaningful Donations. Divine Impact. Sponsor authentic Seva offerings ' +
      'sourced directly from India and delivered to SVBF South, Houston, TX.'
  ]
];

var SESSION_TTL_SECONDS = 6 * 60 * 60; // 6 hours

/* ==========================================================================
   Entry points
   ========================================================================== */

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var path = params.path || '';

    switch (path) {
      case 'products':
        return ok(listProducts(true));
      case 'products/all':
        requireAuth(params.token);
        return ok(listProducts(false));
      case 'settings':
        return ok(readSettings());
      case 'orders':
        requireAuth(params.token);
        return ok(listOrders());
      case 'order':
        requireAuth(params.token);
        var orderId = params.orderId;
        if (!orderId) return fail('Order ID is required');
        return ok(getOrderById(orderId));
      case 'stats':
        requireAuth(params.token);
        return ok(dashboardStats());
      default:
        return fail('Unknown GET path: ' + path);
    }
  } catch (err) {
    return fail(err.message);
  }
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }

    var path = body.path || '';
    var payload = body.payload || {};

    switch (path) {
      case 'admin/login':
        return ok(adminLogin(payload.password));

      case 'payment/intent':
        return ok(createPaymentIntent(payload));

      case 'order/save':
        return ok(saveOrder(payload));

      case 'product/add':
        requireAuth(payload.token);
        return ok(addProduct(payload.product));

      case 'product/update':
        requireAuth(payload.token);
        return ok(updateProduct(payload.product));

      case 'product/delete':
        requireAuth(payload.token);
        return ok(deleteProduct(payload.id));

      case 'settings/update':
        requireAuth(payload.token);
        return ok(updateSettings(payload.settings));

      case 'image/upload':
        requireAuth(payload.token);
        return ok(uploadImage(payload));

      default:
        return fail('Unknown POST path: ' + path);
    }
  } catch (err) {
    return fail(err.message);
  }
}

/* ==========================================================================
   Response helpers
   ========================================================================== */

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function ok(data) {
  return json({ ok: true, data: data === undefined ? null : data });
}

function fail(message) {
  return json({ ok: false, error: String(message || 'Request failed.') });
}

/* ==========================================================================
   Spreadsheet helpers
   ========================================================================== */

function props() {
  return PropertiesService.getScriptProperties();
}

function book() {
  var id = props().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID script property is not set.');
  return SpreadsheetApp.openById(id);
}

function sheet(name) {
  var found = book().getSheetByName(name);
  if (!found) throw new Error('Sheet "' + name + '" not found. Run setup().');
  return found;
}

/** All data rows (header excluded) as a 2D array. */
function rows(name) {
  var target = sheet(name);
  var last = target.getLastRow();
  if (last < 2) return [];
  return target.getRange(2, 1, last - 1, target.getLastColumn()).getValues();
}

/** Creates the three tabs with headers and a starter settings row. */
function setup() {
  var ss = book();

  [
    [SHEET_PRODUCTS, PRODUCT_HEADERS],
    [SHEET_ORDERS, ORDER_HEADERS],
    [SHEET_SETTINGS, SETTINGS_HEADERS]
  ].forEach(function (pair) {
    var name = pair[0];
    var headers = pair[1];
    var target = ss.getSheetByName(name) || ss.insertSheet(name);

    target
      .getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setFontWeight('bold');
    target.setFrozenRows(1);
  });

  // Seed any Settings key that is not in the sheet yet. Existing values are
  // left alone, so setup() is safe to re-run after adding new fields.
  var settings = ss.getSheetByName(SHEET_SETTINGS);
  var present = {};
  rows(SHEET_SETTINGS).forEach(function (row) {
    var key = String(row[0] || '').trim();
    if (key) present[key] = true;
  });

  var added = 0;
  DEFAULT_SETTINGS.forEach(function (pair) {
    if (present[pair[0]]) return;
    settings.appendRow([pair[0], pair[1]]);
    added++;
  });

  return 'Setup complete. Added ' + added + ' setting(s).';
}

/**
 * Loads the four Seva combos from the SVBF South donation poster.
 * Safe to re-run: it only adds combos whose name is not already present.
 */
function seedProducts() {
  var combos = [
    {
      name: 'Nitya Pooja Essentials',
      tagline: 'For Daily Poojas',
      description: [
        'Brass Deepam (Nilavilakku)',
        'Camphor, Incense, Dhoop',
        'Kumkum, Turmeric, Vibhuti',
        'Cotton Wicks, Pooja Oil',
        'Pooja Samagri Essentials'
      ].join('\n'),
      price: 101
    },
    {
      name: 'Naivedyam & Prasadam Kit',
      tagline: 'For Offering & Distribution',
      description: [
        'Laddu Mix, Puliyodarai Mix',
        'Chakkara Pongal Mix',
        'Ghee, Jaggery, Dry Fruits',
        'Appalam, Vadam, Pickle',
        'Naivedyam & Prasadam Items'
      ].join('\n'),
      price: 151
    },
    {
      name: 'Festival Alankaram Kit',
      tagline: 'For Deity Decoration',
      description: [
        'Silk Vastram (Saree/Angavastram)',
        'Deity Ornaments',
        'Garland & Flowers (Artificial)',
        'Kumkum, Chandanam, Kasturi',
        'Alankaram Accessories'
      ].join('\n'),
      price: 251
    },
    {
      name: 'Veda & Vidya Support Kit',
      tagline: 'For Education & Culture',
      description: [
        'Spiritual Books & Scriptures',
        'Veda Learning Support Materials',
        'Slates, Notebooks, Pens',
        'Kids Activity & Culture Books',
        'Support for Cultural Education'
      ].join('\n'),
      price: 101
    }
  ];

  var existing = {};
  listProducts(false).forEach(function (product) {
    existing[product.name.toLowerCase()] = true;
  });

  var added = 0;
  combos.forEach(function (combo) {
    if (existing[combo.name.toLowerCase()]) return;
    addProduct(combo);
    added++;
  });

  return 'Seeded ' + added + ' combo(s). Add the image URLs in the sheet.';
}

/* ==========================================================================
   Auth
   ========================================================================== */

function adminLogin(password) {
  var expected = props().getProperty('ADMIN_PASSWORD');
  if (!expected) throw new Error('ADMIN_PASSWORD script property is not set.');
  if (!password || String(password) !== expected) {
    throw new Error('Incorrect password.');
  }

  var token = Utilities.getUuid();
  CacheService.getScriptCache().put(
    'session:' + token,
    'active',
    SESSION_TTL_SECONDS
  );

  return { token: token, expiresIn: SESSION_TTL_SECONDS };
}

function requireAuth(token) {
  if (!token) throw new Error('Not authorised. Please sign in again.');
  var hit = CacheService.getScriptCache().get('session:' + token);
  if (hit !== 'active') {
    throw new Error('Session expired. Please sign in again.');
  }
}

/* ==========================================================================
   Products
   ========================================================================== */

/** One URL (or item) per line, blanks dropped. */
function splitLines(value) {
  return String(value === undefined || value === null ? '' : value)
    .split(/\r?\n/)
    .map(function (line) {
      return line.trim();
    })
    .filter(function (line) {
      return line !== '';
    });
}

function rowToProduct(row) {
  var image = String(row[1] || '').trim();

  // "images" is what the website's carousel reads: the primary image first,
  // then the gallery. Sheets written before the Gallery column existed simply
  // return a one-image array.
  var images = (image ? [image] : []).concat(splitLines(row[7]));

  return {
    id: String(row[0]),
    image: image,
    images: images,
    name: String(row[2] || ''),
    tagline: String(row[3] || ''),
    description: String(row[4] || ''),
    price: Number(row[5]) || 0,
    active: row[6] === true || String(row[6]).toLowerCase() === 'true'
  };
}

/**
 * @param {boolean} activeOnly - true for the public site, false for admin.
 */
function listProducts(activeOnly) {
  return rows(SHEET_PRODUCTS)
    .filter(function (row) {
      return row[0] !== '' && row[0] !== null;
    })
    .map(rowToProduct)
    .filter(function (product) {
      return !activeOnly || product.active;
    });
}

/** 1-based sheet row number for a product id, or -1. */
function findProductRow(id) {
  var data = rows(SHEET_PRODUCTS);
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function nextProductId() {
  var max = 0;
  rows(SHEET_PRODUCTS).forEach(function (row) {
    var match = /^P(\d+)$/.exec(String(row[0]));
    if (match) max = Math.max(max, parseInt(match[1], 10));
  });
  return 'P' + ('000' + (max + 1)).slice(-3);
}

function validateProduct(product) {
  if (!product) throw new Error('Product payload is missing.');
  if (!String(product.name || '').trim()) throw new Error('Name is required.');

  var price = Number(product.price);
  if (!isFinite(price) || price <= 0) {
    throw new Error('Price must be a positive number.');
  }

  // The admin sends the full ordered list; older callers that only send
  // "image" still work.
  var images = (Array.isArray(product.images) ? product.images : [])
    .map(function (url) {
      return String(url || '').trim();
    })
    .filter(function (url) {
      return url !== '';
    });

  if (!images.length && String(product.image || '').trim()) {
    images = [String(product.image).trim()];
  }

  return {
    image: images.length ? images[0] : '',
    gallery: images.slice(1).join('\n'),
    name: String(product.name).trim(),
    tagline: String(product.tagline || '').trim(),
    description: String(product.description || '').trim(),
    price: price,
    active: product.active !== false
  };
}

function addProduct(product) {
  var clean = validateProduct(product);
  var id = nextProductId();

  sheet(SHEET_PRODUCTS).appendRow([
    id,
    clean.image,
    clean.name,
    clean.tagline,
    clean.description,
    clean.price,
    clean.active,
    clean.gallery
  ]);

  return { id: id };
}

function updateProduct(product) {
  if (!product || !product.id) throw new Error('Product id is required.');
  var clean = validateProduct(product);

  var rowNumber = findProductRow(product.id);
  if (rowNumber === -1) throw new Error('Product not found: ' + product.id);

  sheet(SHEET_PRODUCTS)
    .getRange(rowNumber, 1, 1, PRODUCT_HEADERS.length)
    .setValues([
      [
        product.id,
        clean.image,
        clean.name,
        clean.tagline,
        clean.description,
        clean.price,
        clean.active,
        clean.gallery
      ]
    ]);

  return { id: product.id };
}

function deleteProduct(id) {
  var rowNumber = findProductRow(id);
  if (rowNumber === -1) throw new Error('Product not found: ' + id);
  sheet(SHEET_PRODUCTS).deleteRow(rowNumber);
  return { id: id };
}

/* ==========================================================================
   Settings
   ========================================================================== */

/**
 * Reads the Key/Value tab into a flat object. Any key missing from the sheet
 * falls back to its default, so a half-filled sheet never blanks the website.
 *
 * Four legacy aliases are added on the way out (templeName, templeAddress,
 * contactEmail, contactPhone) so checkout.js keeps working unchanged.
 */
function readSettings() {
  var settings = {};

  DEFAULT_SETTINGS.forEach(function (pair) {
    settings[pair[0]] = pair[1];
  });

  rows(SHEET_SETTINGS).forEach(function (row) {
    var key = String(row[0] || '').trim();
    if (!key) return;
    settings[key] = String(row[1] === undefined || row[1] === null ? '' : row[1]);
  });

  settings.templeName = settings['temple.name'];
  settings.templeAddress = settings['temple.address'];
  settings.contactEmail = settings['contact.email'];
  settings.contactPhone = settings['contact.phone'];

  return settings;
}

/**
 * Writes only the keys present in the payload. Unknown keys are ignored so a
 * stale browser tab cannot inject junk rows.
 */
function updateSettings(settings) {
  if (!settings) throw new Error('Settings payload is missing.');

  var allowed = {};
  DEFAULT_SETTINGS.forEach(function (pair) {
    allowed[pair[0]] = true;
  });

  var target = sheet(SHEET_SETTINGS);
  var existing = rows(SHEET_SETTINGS);

  // key -> 1-based sheet row
  var rowForKey = {};
  existing.forEach(function (row, index) {
    var key = String(row[0] || '').trim();
    if (key) rowForKey[key] = index + 2;
  });

  Object.keys(settings).forEach(function (key) {
    if (!allowed[key]) return;

    var value = String(settings[key] === undefined ? '' : settings[key]);
    if (rowForKey[key]) {
      target.getRange(rowForKey[key], 2).setValue(value);
    } else {
      target.appendRow([key, value]);
    }
  });

  return readSettings();
}

/* ==========================================================================
   Image uploads (Google Drive)
   ==========================================================================
   The admin panel downscales the picture in the browser, then sends it here as
   base64. We drop it in a Drive folder, make it viewable by link, and hand
   back a URL the website can use in an <img> tag.

   Drive is not a CDN. If images ever stop loading, swap the returned "url" for
   the "altUrl" also returned below - both point at the same file.
   ========================================================================== */

var IMAGE_FOLDER_NAME = 'Temple Donation Images';
var MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB after the browser downscale

var ALLOWED_IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

/**
 * The folder uploads land in. Set a DRIVE_FOLDER_ID script property to choose
 * one explicitly; otherwise we find or create it by name in My Drive.
 */
function imageFolder() {
  var configured = props().getProperty('DRIVE_FOLDER_ID');
  if (configured) {
    return DriveApp.getFolderById(configured);
  }

  var existing = DriveApp.getFoldersByName(IMAGE_FOLDER_NAME);
  if (existing.hasNext()) return existing.next();

  return DriveApp.createFolder(IMAGE_FOLDER_NAME);
}

/** Strip anything that would make an awkward Drive filename. */
function safeFileName(name, extension) {
  // Spaces would end up inside an <img src>, so collapse them to dashes.
  var base = String(name || 'image')
    .replace(/\.[^.]*$/, '')
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);

  if (!base) base = 'image';
  var stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss');
  return base + '-' + stamp + '.' + extension;
}

/**
 * @param {{dataBase64:string, mimeType:string, fileName:string}} payload
 * @returns {{url:string, altUrl:string, fileId:string, name:string}}
 */
function uploadImage(payload) {
  if (!payload || !payload.dataBase64) throw new Error('No image data received.');

  var mimeType = String(payload.mimeType || '').toLowerCase();
  var extension = ALLOWED_IMAGE_TYPES[mimeType];
  if (!extension) {
    throw new Error('Only JPG, PNG and WebP images can be uploaded.');
  }

  var bytes;
  try {
    bytes = Utilities.base64Decode(payload.dataBase64);
  } catch (err) {
    throw new Error('The image could not be read. Please try another file.');
  }

  if (!bytes.length) throw new Error('The image is empty.');
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error(
      'That image is larger than 5 MB even after resizing. Please pick a ' +
        'smaller one.'
    );
  }

  var name = safeFileName(payload.fileName, extension);
  var blob = Utilities.newBlob(bytes, mimeType, name);
  var file = imageFolder().createFile(blob);

  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {
    // Some Workspace accounts forbid link sharing. The file exists but the
    // website could not load it, so say so plainly instead of half-failing.
    file.setTrashed(true);
    throw new Error(
      'This Google account does not allow "anyone with the link" sharing, so ' +
        'the image would not be visible on the website. Ask your Workspace ' +
        'admin to allow link sharing, or paste an image URL instead.'
    );
  }

  var id = file.getId();

  return {
    url: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1600',
    altUrl: 'https://lh3.googleusercontent.com/d/' + id + '=w1600',
    fileId: id,
    name: name
  };
}

/* ==========================================================================
   Stripe
   ========================================================================== */

function stripeKey() {
  var key = props().getProperty('STRIPE_SECRET_KEY');
  if (!key) throw new Error('STRIPE_SECRET_KEY script property is not set.');
  return key;
}

/**
 * Recompute the order total from the Products sheet. The browser only sends
 * ids and quantities, so a tampered client cannot change the price.
 * @returns {{lines: Array, total: number}}
 */
function priceOrder(items) {
  if (!items || !items.length) throw new Error('Your basket is empty.');

  var catalogue = {};
  listProducts(true).forEach(function (product) {
    catalogue[product.id] = product;
  });

  var lines = [];
  var total = 0;

  items.forEach(function (item) {
    var product = catalogue[String(item.id)];
    if (!product) throw new Error('Unavailable item in basket: ' + item.id);

    var qty = parseInt(item.qty, 10);
    if (!isFinite(qty) || qty < 1 || qty > 99) {
      throw new Error('Invalid quantity for ' + product.name + '.');
    }

    total += product.price * qty;
    lines.push({
      id: product.id,
      name: product.name,
      price: product.price,
      qty: qty
    });
  });

  if (total <= 0) throw new Error('Donation amount must be greater than zero.');
  return { lines: lines, total: total };
}

function createPaymentIntent(payload) {
  var priced = priceOrder(payload && payload.items);
  var amountInCents = Math.round(priced.total * 100);

  var form = {
    amount: String(amountInCents),
    currency: 'usd',
    'automatic_payment_methods[enabled]': 'true',
    description: 'Temple Seva Hamper donation',
    'metadata[source]': 'temple-donation-mvp'
  };

  var response = UrlFetchApp.fetch(
    'https://api.stripe.com/v1/payment_intents',
    {
      method: 'post',
      payload: form,
      headers: { Authorization: 'Bearer ' + stripeKey() },
      muteHttpExceptions: true
    }
  );

  var result = JSON.parse(response.getContentText());
  if (response.getResponseCode() >= 400) {
    throw new Error(
      'Stripe: ' + ((result.error && result.error.message) || 'request failed.')
    );
  }

  return {
    clientSecret: result.client_secret,
    paymentIntentId: result.id,
    amount: priced.total
  };
}

/* ==========================================================================
   Orders
   ========================================================================== */

function nextOrderId() {
  var stamp = Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd');
  var suffix = ('0000' + Math.floor(Math.random() * 10000)).slice(-4);
  return 'TD-' + stamp + '-' + suffix;
}

function describeItems(items) {
  return (items || [])
    .map(function (item) {
      return item.name + ' x' + item.qty;
    })
    .join(', ');
}

/** Returns the existing order id when this payment was already recorded. */
function findOrderByPaymentId(paymentIntentId) {
  if (!paymentIntentId) return null;
  var data = rows(SHEET_ORDERS);
  for (var i = 0; i < data.length; i++) {
    if (String(data[i][7]) === String(paymentIntentId)) {
      return String(data[i][0]);
    }
  }
  return null;
}

function saveOrder(order) {
  if (!order) throw new Error('Order payload is missing.');
  if (!order.paymentIntentId) throw new Error('Payment reference is missing.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    // A retried request must not create a second row.
    var existing = findOrderByPaymentId(order.paymentIntentId);
    if (existing) return { orderId: existing, duplicate: true };

    var priced = priceOrder(order.items);
    var orderId = nextOrderId();

    sheet(SHEET_ORDERS).appendRow([
      orderId,
      new Date().toISOString(),
      String(order.customerName || '').trim(),
      String(order.email || '').trim(),
      String(order.phone || '').trim(),
      describeItems(priced.lines),
      JSON.stringify(priced.lines), // Store detailed product info as JSON
      priced.total,
      String(order.paymentIntentId),
      String(order.paymentStatus || 'Paid')
    ]);

    return { orderId: orderId, amount: priced.total };
  } finally {
    lock.releaseLock();
  }
}

function listOrders() {
  return rows(SHEET_ORDERS)
    .filter(function (row) {
      return row[0] !== '' && row[0] !== null;
    })
    .map(function (row) {
      var productDetails = [];
      try {
        productDetails = JSON.parse(String(row[6] || '[]'));
      } catch (err) {
        productDetails = [];
      }
      
      return {
        orderId: String(row[0]),
        date: row[1] instanceof Date ? row[1].toISOString() : String(row[1]),
        customerName: String(row[2] || ''),
        email: String(row[3] || ''),
        phone: String(row[4] || ''),
        products: String(row[5] || ''),
        productDetails: productDetails, // Detailed product info
        amount: Number(row[7]) || 0, // Updated column index
        stripePaymentId: String(row[8] || ''), // Updated column index
        paymentStatus: String(row[9] || '') // Updated column index
      };
    })
    .reverse(); // newest first
}

function getOrderById(orderId) {
  var orders = listOrders();
  var order = orders.find(function(o) {
    return o.orderId === orderId;
  });
  
  if (!order) {
    throw new Error('Order not found: ' + orderId);
  }
  
  return order;
}

/* ==========================================================================
   Dashboard
   ========================================================================== */

function dashboardStats() {
  var orders = listOrders();
  var today = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');

  var todayOrders = 0;
  var revenue = 0;
  var customers = {};

  orders.forEach(function (order) {
    revenue += order.amount;
    if (order.email) customers[order.email.toLowerCase()] = true;
    if (String(order.date).slice(0, 10) === today) todayOrders++;
  });

  return {
    todayOrders: todayOrders,
    revenue: revenue,
    products: listProducts(false).length,
    customers: Object.keys(customers).length,
    totalOrders: orders.length
  };
}
