/* ==========================================================================
   user-identity.js - Persistent user identity + local order history
   ==========================================================================
   Generates a stable userId from name + email + phone + device fingerprint.
   All data lives in localStorage so it survives page navigations, but is
   scoped to this browser / device.

   Exposes window.UserIdentity with:
     .getOrCreate(name, email, phone) → userId  (call at checkout)
     .get()                           → userId | null
     .getProfile()                    → profile object | null
     .saveOrderLocally(order)         → void
     .getLocalOrders()                → Array (newest first)
     .clear()                         → void
   ========================================================================== */

(function (window) {
  "use strict";

  var DEVICE_KEY   = "temple-device-id";
  var PROFILE_KEY  = "temple-user-profile";
  var ORDERS_PREFIX = "temple-orders-";

  /* --- Device fingerprint (stable across sessions) ----------------------- */

  function getDeviceId() {
    try {
      var existing = localStorage.getItem(DEVICE_KEY);
      if (existing) return existing;
      var id = generateUUID();
      localStorage.setItem(DEVICE_KEY, id);
      return id;
    } catch (err) {
      // Private mode / storage blocked - use in-memory fallback
      if (!window._templeDeviceId) {
        window._templeDeviceId = generateUUID();
      }
      return window._templeDeviceId;
    }
  }

  /* --- Simple deterministic hash (FNV-1a 32-bit, hex) -------------------- */
  // Not cryptographic - just needs to be stable and collision-resistant
  // enough to distinguish different users on the same device.

  function fnv32a(str) {
    var hash = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      // Multiply by FNV prime (32-bit safe via bitwise)
      hash = (hash * 0x01000193) >>> 0;
    }
    return hash;
  }

  function hashUserId(name, email, phone, deviceId) {
    // Normalise inputs
    var raw = [
      String(name  || "").toLowerCase().trim(),
      String(email || "").toLowerCase().trim(),
      String(phone || "").replace(/\D/g, ""),
      deviceId
    ].join("|");

    // Two passes for a 64-bit-ish space in hex
    var h1 = fnv32a(raw);
    var h2 = fnv32a(raw + ":2");

    function pad8(n) {
      return ("00000000" + n.toString(16)).slice(-8);
    }

    return "USR-" + pad8(h1) + pad8(h2);
  }

  /* --- UUID v4 ----------------------------------------------------------- */

  function generateUUID() {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return crypto.randomUUID();
    }
    // Fallback for older browsers
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  /* --- Profile storage --------------------------------------------------- */

  function readProfile() {
    try {
      return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    } catch (err) {
      return null;
    }
  }

  function writeProfile(profile) {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch (err) {
      /* storage full or blocked */
    }
  }

  /* --- Order storage ----------------------------------------------------- */

  function ordersKey(userId) {
    return ORDERS_PREFIX + userId;
  }

  function readOrders(userId) {
    try {
      return JSON.parse(localStorage.getItem(ordersKey(userId)) || "[]");
    } catch (err) {
      return [];
    }
  }

  function writeOrders(userId, orders) {
    try {
      localStorage.setItem(ordersKey(userId), JSON.stringify(orders));
    } catch (err) {
      /* storage full */
    }
  }

  /* --- Public API -------------------------------------------------------- */

  var UserIdentity = {
    /**
     * Create (or retrieve) the user identity from name / email / phone.
     * Call this at checkout when we know who the user is.
     * Returns the stable userId string.
     */
    getOrCreate: function (name, email, phone) {
      var deviceId = getDeviceId();
      var userId   = hashUserId(name, email, phone, deviceId);

      var existing = readProfile();
      // If a profile already exists with the same userId, keep it.
      // Otherwise create a fresh one (new user or details changed).
      if (!existing || existing.userId !== userId) {
        var profile = {
          userId:    userId,
          name:      String(name  || "").trim(),
          email:     String(email || "").toLowerCase().trim(),
          phone:     String(phone || "").trim(),
          deviceId:  deviceId,
          createdAt: new Date().toISOString()
        };
        writeProfile(profile);
      }

      return userId;
    },

    /** Return the stored userId, or null if not yet created. */
    get: function () {
      var profile = readProfile();
      return profile ? profile.userId : null;
    },

    /** Return the full stored profile object, or null. */
    getProfile: function () {
      return readProfile();
    },

    /**
     * Append an order to the local history for this user.
     * `order` should contain at minimum:
     *   { orderId, date, amount, paymentStatus, items, customerName, email, phone }
     */
    saveOrderLocally: function (order) {
      var profile = readProfile();
      if (!profile) return;

      var userId = profile.userId;
      var orders = readOrders(userId);

      // Deduplicate: replace existing entry with the same orderId
      var idx = -1;
      for (var i = 0; i < orders.length; i++) {
        if (orders[i].orderId === order.orderId) {
          idx = i;
          break;
        }
      }

      var record = Object.assign({}, order, {
        userId:    userId,
        savedAt:   new Date().toISOString()
      });

      if (idx >= 0) {
        orders[idx] = record;
      } else {
        orders.unshift(record); // newest first
      }

      // Cap at 200 orders to avoid filling localStorage
      if (orders.length > 200) orders = orders.slice(0, 200);

      writeOrders(userId, orders);
    },

    /**
     * Return all locally stored orders for the current user (newest first).
     */
    getLocalOrders: function () {
      var profile = readProfile();
      if (!profile) return [];
      return readOrders(profile.userId);
    },

    /**
     * Find orders locally by email (used when no userId yet, e.g. new device).
     * Scans all temple-orders-* keys in localStorage.
     */
    findOrdersByEmail: function (email) {
      var needle = String(email || "").toLowerCase().trim();
      if (!needle) return [];

      var results = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var key = localStorage.key(i);
          if (!key || key.indexOf(ORDERS_PREFIX) !== 0) continue;
          var orders = JSON.parse(localStorage.getItem(key) || "[]");
          orders.forEach(function (o) {
            if (String(o.email || "").toLowerCase() === needle) {
              results.push(o);
            }
          });
        }
      } catch (err) {
        /* ignore */
      }

      // Sort newest first
      results.sort(function (a, b) {
        return new Date(b.date || b.savedAt) - new Date(a.date || a.savedAt);
      });

      return results;
    },

    /** Wipe the stored profile (e.g. "Not you?" link). Orders remain. */
    clear: function () {
      try {
        localStorage.removeItem(PROFILE_KEY);
      } catch (err) {
        /* ignore */
      }
    }
  };

  window.UserIdentity = UserIdentity;

})(window);
