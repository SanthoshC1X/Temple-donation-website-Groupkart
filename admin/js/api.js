/* ==========================================================================
   admin/js/api.js - Apps Script client + session handling for the admin panel
   Exposes window.ADMIN_CONFIG, window.AdminSession and window.AdminAPI.
   ========================================================================== */

window.ADMIN_CONFIG = {
  // Same Apps Script Web App /exec URL used by the public site (js/api.js).
  // Demo mode: local mock. Deployed Apps Script URL (swap back when needed):
  // DEPLOYED APPS SCRIPT URL:
  // https://script.google.com/macros/s/AKfycbw2e845jlRJ8i6Xr-LUpVgwhNGThbiGFhzuCB4OL5i2WtchBX5g-HAJtOkpR6lr2aSb/exec
  API_BASE: "http://localhost:8787/api",
  CURRENCY_SYMBOL: "$",
};

(function (window) {
  "use strict";

  var CONFIG = window.ADMIN_CONFIG;
  var TOKEN_KEY = "temple-admin-token";

  /* --- Session ---------------------------------------------------------- */

  var AdminSession = {
    token: function () {
      try {
        return window.sessionStorage.getItem(TOKEN_KEY) || "";
      } catch (err) {
        return "";
      }
    },

    save: function (token) {
      try {
        window.sessionStorage.setItem(TOKEN_KEY, token);
      } catch (err) {
        /* private mode - the session lasts for this page only */
      }
    },

    clear: function () {
      try {
        window.sessionStorage.removeItem(TOKEN_KEY);
      } catch (err) {
        /* nothing to clear */
      }
    },

    /** Send an unauthenticated visitor back to the login screen. */
    guard: function () {
      if (AdminSession.token()) return true;
      window.location.replace("index.html");
      return false;
    },

    logout: function () {
      AdminSession.clear();
      window.location.replace("index.html");
    },
  };

  /* --- Transport -------------------------------------------------------- */

  function isConfigured() {
    return (
      typeof CONFIG.API_BASE === "string" &&
      CONFIG.API_BASE.indexOf("http") === 0
    );
  }

  function unwrap(payload) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Malformed response from the server.");
    }
    if (payload.ok === false) {
      var error = new Error(payload.error || "Request failed.");
      // Expired sessions must bounce the admin back to the login screen.
      if (/not authorised|session expired/i.test(error.message)) {
        error.isAuthError = true;
      }
      throw error;
    }
    return payload.data;
  }

  function handleAuthError(err) {
    if (err && err.isAuthError) {
      AdminSession.clear();
      window.location.replace("index.html?expired=1");
    }
    throw err;
  }

  function get(path, params) {
    if (!isConfigured()) {
      return Promise.reject(
        new Error("API_BASE is not configured in admin/js/api.js.")
      );
    }

    var url = CONFIG.API_BASE + "?path=" + encodeURIComponent(path);
    Object.keys(params || {}).forEach(function (key) {
      var value = params[key];
      if (value === undefined || value === null || value === "") return;
      url += "&" + encodeURIComponent(key) + "=" + encodeURIComponent(value);
    });

    return fetch(url, { method: "GET", redirect: "follow" })
      .then(function (res) {
        if (!res.ok) throw new Error("Server returned " + res.status + ".");
        return res.json();
      })
      .then(unwrap)
      .catch(handleAuthError);
  }

  /** text/plain keeps the request "simple" so Apps Script needs no preflight. */
  function post(path, payload) {
    if (!isConfigured()) {
      return Promise.reject(
        new Error("API_BASE is not configured in admin/js/api.js.")
      );
    }

    return fetch(CONFIG.API_BASE, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ path: path, payload: payload || {} }),
    })
      .then(function (res) {
        if (!res.ok) throw new Error("Server returned " + res.status + ".");
        return res.json();
      })
      .then(unwrap)
      .catch(handleAuthError);
  }

  /** Attach the session token to a POST payload. */
  function authed(payload) {
    var body = payload || {};
    body.token = AdminSession.token();
    return body;
  }

  /* --- Endpoints -------------------------------------------------------- */

  window.AdminSession = AdminSession;

  window.AdminAPI = {
    isConfigured: isConfigured,

    login: function (password) {
      return post("admin/login", { password: password });
    },

    getStats: function () {
      return get("stats", { token: AdminSession.token() });
    },

    /** Admin view includes inactive products. */
    getProducts: function () {
      return get("products/all", { token: AdminSession.token() });
    },

    addProduct: function (product) {
      return post("product/add", authed({ product: product }));
    },

    updateProduct: function (product) {
      return post("product/update", authed({ product: product }));
    },

    deleteProduct: function (id) {
      return post("product/delete", authed({ id: id }));
    },

    getOrders: function () {
      return get("orders", { token: AdminSession.token() });
    },

    getOrder: function (orderId) {
      return get("order", { token: AdminSession.token(), orderId: orderId });
    },

    getSettings: function () {
      return get("settings");
    },

    updateSettings: function (settings) {
      return post("settings/update", authed({ settings: settings }));
    },

    /**
     * @param {{dataBase64:string, mimeType:string, fileName:string}} image
     * @returns {Promise<{url:string, altUrl:string, fileId:string, name:string}>}
     */
    uploadImage: function (image) {
      return post("image/upload", authed(image));
    },
  };
})(window);
