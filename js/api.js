/* ==========================================================================
   api.js - Configuration + Google Apps Script REST client (public site)
   Loaded first on every page. Exposes window.CONFIG and window.API.
   ========================================================================== */

/**
 * Deployment configuration.
 * Only public values live here. The Stripe SECRET key must never appear in
 * frontend code - it belongs in Apps Script > Project Settings > Script
 * Properties (see apps-script/Code.gs).
 */
window.CONFIG = {
  // Apps Script Web App URL, e.g.
  // https://script.google.com/macros/s/AKfycb.../exec
  // Demo mode: local mock. Deployed Apps Script URL (swap back when needed):
  // DEPLOYED APPS SCRIPT URL:
  // https://script.google.com/macros/s/AKfycbw2e845jlRJ8i6Xr-LUpVgwhNGThbiGFhzuCB4OL5i2WtchBX5g-HAJtOkpR6lr2aSb/exec
  API_BASE: "http://localhost:8787/api",

  // Stripe publishable key (safe to expose), e.g. pk_live_... / pk_test_...
  // Test mode key - swap for the pk_live_... key before going live.
  STRIPE_PUBLISHABLE_KEY:
    "pk_test_51RqqR7RQL67fhoCl8IsLxtTNd27FQlpPo2574wveW3S2CTOibPT116Vr2F5SdPpOdARK0scXuM6uk6HUvxLMBMh200fVqnqmgk",

  CURRENCY: "usd",
  CURRENCY_SYMBOL: "$",

  // Where the browser lands after a successful payment.
  SUCCESS_PATH: "success.html",
};

(function (window) {
  "use strict";

  var CONFIG = window.CONFIG;

  function isConfigured() {
    return (
      typeof CONFIG.API_BASE === "string" &&
      CONFIG.API_BASE.indexOf("http") === 0
    );
  }

  /**
   * Build a GET url with query params.
   */
  function buildUrl(path, params) {
    var url = CONFIG.API_BASE + "?path=" + encodeURIComponent(path);
    Object.keys(params || {}).forEach(function (key) {
      var value = params[key];
      if (value === undefined || value === null || value === "") return;
      url += "&" + encodeURIComponent(key) + "=" + encodeURIComponent(value);
    });
    return url;
  }

  /**
   * Unwrap the { ok, data, error } envelope returned by Code.gs.
   */
  function unwrap(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Malformed response from the server.");
    }
    if (payload.ok === false) {
      throw new Error(payload.error || "Request failed.");
    }
    return payload.data;
  }

  function get(path, params) {
    if (!isConfigured()) {
      return Promise.reject(
        new Error("API_BASE is not configured in js/api.js.")
      );
    }
    return fetch(buildUrl(path, params), {
      method: "GET",
      redirect: "follow",
    })
      .then(function (res) {
        if (!res.ok) throw new Error("Server returned " + res.status + ".");
        return res.json();
      })
      .then(unwrap);
  }

  /**
   * POST as text/plain so the browser skips the CORS preflight that Apps
   * Script cannot answer. Code.gs parses the raw body as JSON.
   */
  function post(path, body) {
    if (!isConfigured()) {
      return Promise.reject(
        new Error("API_BASE is not configured in js/api.js.")
      );
    }
    return fetch(CONFIG.API_BASE, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ path: path, payload: body || {} }),
    })
      .then(function (res) {
        if (!res.ok) throw new Error("Server returned " + res.status + ".");
        return res.json();
      })
      .then(unwrap);
  }

  window.API = {
    isConfigured: isConfigured,
    get: get,
    post: post,

    /**
     * GET /bootstrap -> { products, settings }
     * Everything the home page needs in one request. Apps Script serialises
     * requests from the same visitor, so two calls cost two full script
     * executions - this halves the wait. Server-side cached for 5 minutes.
     */
    getBootstrap: function () {
      return get("bootstrap");
    },

    /** GET /products -> [{ id, image, name, description, price, active }] */
    getProducts: function () {
      return get("products");
    },

    /** GET /settings -> { heroTitle, heroSubtitle, aboutText, ... } */
    getSettings: function () {
      return get("settings");
    },

    /**
     * POST /payment/intent
     * @param {{items:Array, customer:Object}} body
     * @returns {Promise<{clientSecret:string, paymentIntentId:string, amount:number}>}
     */
    createPaymentIntent: function (body) {
      return post("payment/intent", body);
    },

    /**
     * POST /order/save
     * @returns {Promise<{orderId:string}>}
     */
    saveOrder: function (order) {
      return post("order/save", order);
    },

    /**
     * GET /orders -> [{ orderId, date, amount, items, paymentStatus }]
     * @param {string} email - Customer email to fetch orders
     * @returns {Promise<Array>}
     */
    getOrders: function (email) {
      return get("orders", { email: email });
    },
  };
})(window);
