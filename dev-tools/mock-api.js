/**
 * ==========================================================================
 * DEV ONLY - local stand-in for the Apps Script backend. NEVER DEPLOY THIS.
 * ==========================================================================
 *
 * Lets you test the whole site (including a real Stripe test charge) before
 * the Apps Script Web App exists. It speaks the same protocol as Code.gs:
 * the same paths, the same { ok, data } envelope, the same server-side
 * re-pricing and the same duplicate-order guard.
 *
 * Data lives in dev-tools/mock-data.json (products + settings). Saved orders
 * append to dev-tools/mock-orders.jsonl. Neither is a Google Sheet - this is
 * a rehearsal, not the real thing.
 *
 * Run - either copy .env.example to .env and use:
 *   node --env-file=.env dev-tools/mock-api.js
 *
 * or set the variable inline (PowerShell):
 *   $env:STRIPE_SECRET_KEY = "sk_test_..."
 *   node dev-tools/mock-api.js
 *
 * It serves the site too, so open http://localhost:8787/index.html and set
 * API_BASE to http://localhost:8787/api in BOTH js/api.js and admin/js/api.js.
 *
 * REVERT both API_BASE values to the /exec URL before deploying.
 */

"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = 8787;
const ROOT = path.join(__dirname, "..");
const DATA_FILE = path.join(__dirname, "mock-data.json");
const ORDERS_FILE = path.join(__dirname, "mock-orders.jsonl");

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin@123";
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || "";

/** Active admin session tokens, for this process only. */
const sessions = new Set();

/* --- data ---------------------------------------------------------------- */

function readData() {
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

/**
 * Write to a temp file then rename. A plain writeFileSync can be truncated if
 * the process is killed mid-write, which loses data.
 */
function writeData(data) {
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, DATA_FILE);
}

function readOrders() {
  if (!fs.existsSync(ORDERS_FILE)) return [];
  return fs
    .readFileSync(ORDERS_FILE, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function appendOrder(order) {
  fs.appendFileSync(ORDERS_FILE, JSON.stringify(order) + "\n", "utf8");
}

/* --- helpers ------------------------------------------------------------- */

function send(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

const ok = (res, data) => send(res, 200, { ok: true, data: data ?? null });
const fail = (res, message) => send(res, 200, { ok: false, error: message });

function requireAuth(token) {
  if (!token) throw new Error("Not authorised. Please sign in again.");
  if (!sessions.has(token)) {
    throw new Error("Session expired. Please sign in again.");
  }
}

function listProducts(activeOnly) {
  return readData().products.filter((p) => !activeOnly || p.active !== false);
}

/**
 * Mirrors readSettings() in Code.gs: the dotted keys plus four legacy aliases
 * so checkout.js and ui.js keep working without changes.
 */
function withLegacyAliases(settings) {
  return Object.assign({}, settings, {
    templeName: settings["temple.name"] || "",
    templeAddress: settings["temple.address"] || "",
    contactEmail: settings["contact.email"] || "",
    contactPhone: settings["contact.phone"] || "",
  });
}

/** Mirrors priceOrder() in Code.gs - the client never sets the amount. */
function priceOrder(items) {
  if (!items || !items.length) throw new Error("Your basket is empty.");

  const catalogue = {};
  listProducts(true).forEach((p) => {
    catalogue[p.id] = p;
  });

  const lines = [];
  let total = 0;

  items.forEach((item) => {
    const product = catalogue[String(item.id)];
    if (!product) throw new Error("Unavailable item in basket: " + item.id);

    const qty = parseInt(item.qty, 10);
    if (!Number.isFinite(qty) || qty < 1 || qty > 99) {
      throw new Error("Invalid quantity for " + product.name + ".");
    }

    total += product.price * qty;
    lines.push({
      id: product.id,
      name: product.name,
      price: product.price,
      qty: qty,
    });
  });

  if (total <= 0) throw new Error("Donation amount must be greater than zero.");
  return { lines: lines, total: total };
}

function nextProductId() {
  let max = 0;
  readData().products.forEach((p) => {
    const m = /^P(\d+)$/.exec(String(p.id));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return "P" + String(max + 1).padStart(3, "0");
}

function validateProduct(product) {
  if (!product) throw new Error("Product payload is missing.");
  if (!String(product.name || "").trim()) throw new Error("Name is required.");

  const price = Number(product.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error("Price must be a positive number.");
  }

  return {
    image: String(product.image || "").trim(),
    name: String(product.name).trim(),
    tagline: String(product.tagline || "").trim(),
    description: String(product.description || "").trim(),
    price: price,
    active: product.active !== false,
  };
}

/* --- Image uploads ------------------------------------------------------- */

const UPLOAD_DIR = path.join(ROOT, "images", "uploads");

const UPLOAD_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Stands in for the Drive upload in Code.gs. Writes into images/uploads/ and
 * returns a site-relative URL, so the website renders it the same way.
 */
function saveUploadedImage(payload) {
  if (!payload || !payload.dataBase64) throw new Error("No image data received.");

  const extension = UPLOAD_TYPES[String(payload.mimeType || "").toLowerCase()];
  if (!extension) {
    throw new Error("Only JPG, PNG and WebP images can be uploaded.");
  }

  const bytes = Buffer.from(payload.dataBase64, "base64");
  if (!bytes.length) throw new Error("The image is empty.");
  if (bytes.length > 5 * 1024 * 1024) {
    throw new Error("That image is larger than 5 MB even after resizing.");
  }

  fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const base = String(payload.fileName || "image")
    .replace(/\.[^.]*$/, "")
    .replace(/[^a-zA-Z0-9 _-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);

  const stamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  const name = (base || "image") + "-" + stamp + "." + extension;

  fs.writeFileSync(path.join(UPLOAD_DIR, name), bytes);
  console.log("[mock] uploaded images/uploads/" + name + " (" + bytes.length + " bytes)");

  const url = "images/uploads/" + name;
  return { url: url, altUrl: url, fileId: name, name: name };
}

/* --- Stripe -------------------------------------------------------------- */

async function createPaymentIntent(payload) {
  if (!STRIPE_SECRET_KEY) {
    throw new Error(
      "STRIPE_SECRET_KEY is not set on the mock server. Restart it with " +
        '$env:STRIPE_SECRET_KEY = "sk_test_..."'
    );
  }

  const priced = priceOrder(payload && payload.items);
  const form = new URLSearchParams({
    amount: String(Math.round(priced.total * 100)),
    currency: "usd",
    "automatic_payment_methods[enabled]": "true",
    description: "Temple Seva Hamper donation (local test)",
    "metadata[source]": "temple-donation-mock",
  });

  const response = await fetch("https://api.stripe.com/v1/payment_intents", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + STRIPE_SECRET_KEY,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(
      "Stripe: " + ((result.error && result.error.message) || "request failed.")
    );
  }

  console.log(
    "[mock] PaymentIntent " + result.id + " for $" + priced.total.toFixed(2)
  );

  return {
    clientSecret: result.client_secret,
    paymentIntentId: result.id,
    amount: priced.total,
  };
}

/* --- orders -------------------------------------------------------------- */

function saveOrder(order) {
  if (!order) throw new Error("Order payload is missing.");
  if (!order.paymentIntentId) throw new Error("Payment reference is missing.");

  const existing = readOrders().find(
    (o) => o.stripePaymentId === order.paymentIntentId
  );
  if (existing) {
    console.log("[mock] duplicate ignored -> " + existing.orderId);
    return { orderId: existing.orderId, duplicate: true };
  }

  const priced = priceOrder(order.items);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
  const orderId = "TD-" + stamp + "-" + suffix;

  const row = {
    orderId: orderId,
    date: new Date().toISOString(),
    customerName: String(order.customerName || "").trim(),
    email: String(order.email || "").trim(),
    phone: String(order.phone || "").trim(),
    products: priced.lines.map((l) => l.name + " x" + l.qty).join(", "),
    productDetails: priced.lines, // Store detailed product info
    amount: priced.total,
    stripePaymentId: String(order.paymentIntentId),
    paymentStatus: String(order.paymentStatus || "Paid"),
  };

  appendOrder(row);
  console.log("[mock] saved " + orderId + " $" + priced.total.toFixed(2));
  return { orderId: orderId, amount: priced.total };
}

function dashboardStats() {
  const orders = readOrders();
  const today = new Date().toISOString().slice(0, 10);
  const customers = new Set();
  let revenue = 0;
  let todayOrders = 0;

  orders.forEach((o) => {
    revenue += o.amount;
    if (o.email) customers.add(o.email.toLowerCase());
    if (String(o.date).slice(0, 10) === today) todayOrders++;
  });

  return {
    todayOrders: todayOrders,
    revenue: revenue,
    products: readData().products.length,
    customers: customers.size,
    totalOrders: orders.length,
  };
}

/* --- routing ------------------------------------------------------------- */

async function handleGet(res, params) {
  const p = params.get("path");
  const token = params.get("token");

  switch (p) {
    case "products":
      return ok(res, listProducts(true));
    case "products/all":
      requireAuth(token);
      return ok(res, listProducts(false));
    case "bootstrap":
      // Same shape as Code.gs: everything the home page needs in one call.
      return ok(res, {
        products: listProducts(true),
        settings: withLegacyAliases(readData().settings),
      });

    case "settings":
      return ok(res, withLegacyAliases(readData().settings));
    case "orders":
      requireAuth(token);
      return ok(res, readOrders().reverse());
    case "order": {
      requireAuth(token);
      const orderId = params.get("orderId");
      if (!orderId) throw new Error("Order ID is required");
      const orders = readOrders();
      const order = orders.find((o) => o.orderId === orderId);
      if (!order) throw new Error("Order not found: " + orderId);
      return ok(res, order);
    }
    case "stats":
      requireAuth(token);
      return ok(res, dashboardStats());
    default:
      return fail(res, "Unknown GET path: " + p);
  }
}

async function handlePost(res, body) {
  const p = body.path;
  const payload = body.payload || {};
  const data = readData();

  switch (p) {
    case "admin/login": {
      if (String(payload.password) !== ADMIN_PASSWORD) {
        throw new Error("Incorrect password.");
      }
      const token = "mock-" + Math.random().toString(36).slice(2);
      sessions.add(token);
      return ok(res, { token: token, expiresIn: 21600 });
    }

    case "payment/intent":
      return ok(res, await createPaymentIntent(payload));

    case "order/save":
      return ok(res, saveOrder(payload));

    case "product/add": {
      requireAuth(payload.token);
      const clean = validateProduct(payload.product);
      const id = nextProductId();
      data.products.push(Object.assign({ id: id }, clean));
      writeData(data);
      return ok(res, { id: id });
    }

    case "product/update": {
      requireAuth(payload.token);
      const clean = validateProduct(payload.product);
      const index = data.products.findIndex(
        (x) => String(x.id) === String(payload.product.id)
      );
      if (index === -1) {
        throw new Error("Product not found: " + payload.product.id);
      }
      data.products[index] = Object.assign({ id: payload.product.id }, clean);
      writeData(data);
      return ok(res, { id: payload.product.id });
    }

    case "product/delete": {
      requireAuth(payload.token);
      const before = data.products.length;
      data.products = data.products.filter(
        (x) => String(x.id) !== String(payload.id)
      );
      if (data.products.length === before) {
        throw new Error("Product not found: " + payload.id);
      }
      writeData(data);
      return ok(res, { id: payload.id });
    }

    case "image/upload": {
      requireAuth(payload.token);
      return ok(res, saveUploadedImage(payload));
    }

    case "settings/update": {
      requireAuth(payload.token);
      data.settings = Object.assign({}, data.settings, payload.settings || {});
      writeData(data);
      return ok(res, withLegacyAliases(data.settings));
    }

    default:
      return fail(res, "Unknown POST path: " + p);
  }
}

/* --- static files -------------------------------------------------------- */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname).slice(1);
  if (!rel || rel.endsWith("/")) rel += "index.html";

  const target = path.join(ROOT, rel);

  // Never serve outside the project folder.
  if (!target.startsWith(ROOT)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(target, (err, buffer) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type":
        MIME[path.extname(target).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(buffer);
  });
}

/* --- server -------------------------------------------------------------- */

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost:" + PORT);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    });
    res.end();
    return;
  }

  if (url.pathname === "/api") {
    if (req.method === "GET") {
      handleGet(res, url.searchParams).catch((err) => fail(res, err.message));
      return;
    }

    if (req.method === "POST") {
      let raw = "";
      req.on("data", (chunk) => {
        raw += chunk;
      });
      req.on("end", () => {
        let body;
        try {
          body = JSON.parse(raw || "{}");
        } catch (err) {
          fail(res, "Malformed request body.");
          return;
        }
        handlePost(res, body).catch((e) => fail(res, e.message));
      });
      return;
    }

    fail(res, "Unsupported method: " + req.method);
    return;
  }

  serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  console.log("[mock] DEV backend + site on http://localhost:" + PORT);
  console.log("[mock] site   -> http://localhost:" + PORT + "/index.html");
  console.log("[mock] admin  -> http://localhost:" + PORT + "/admin/");
  console.log(
    "[mock] stripe -> " +
      (STRIPE_SECRET_KEY
        ? "key loaded (" + STRIPE_SECRET_KEY.slice(0, 8) + "...)"
        : "NOT SET - payments will fail")
  );
});
