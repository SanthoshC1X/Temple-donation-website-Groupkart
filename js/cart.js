/* ==========================================================================
   cart.js - Local-storage shopping cart
   Exposes window.Cart. Emits a "cart:change" event on window after every
   mutation so the header badge and drawer can re-render.
   ========================================================================== */

(function (window) {
  "use strict";

  var STORAGE_KEY = "temple-cart-v1";

  /** @typedef {{id:string,name:string,image:string,price:number,qty:number}} CartItem */

  /** @returns {CartItem[]} */
  function read() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      // Drop anything that lost its shape between releases.
      return parsed.filter(function (item) {
        return item && item.id && isFinite(item.price) && item.qty > 0;
      });
    } catch (err) {
      return [];
    }
  }

  function write(items) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (err) {
      /* storage full or blocked - the in-memory list still works */
    }
    window.dispatchEvent(
      new CustomEvent("cart:change", { detail: { items: items } })
    );
  }

  function findIndex(items, id) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) return i;
    }
    return -1;
  }

  var Cart = {
    STORAGE_KEY: STORAGE_KEY,

    /** @returns {CartItem[]} */
    items: function () {
      return read();
    },

    count: function () {
      return read().reduce(function (sum, item) {
        return sum + item.qty;
      }, 0);
    },

    subtotal: function () {
      return read().reduce(function (sum, item) {
        return sum + item.price * item.qty;
      }, 0);
    },

    isEmpty: function () {
      return read().length === 0;
    },

    /**
     * @param {{id:string,name:string,image:string,price:number}} product
     * @param {number} [qty=1]
     */
    add: function (product, qty) {
      var items = read();
      var amount = Math.max(1, parseInt(qty, 10) || 1);
      var index = findIndex(items, product.id);

      if (index > -1) {
        items[index].qty += amount;
      } else {
        items.push({
          id: product.id,
          name: product.name,
          image: product.image || "",
          price: Number(product.price) || 0,
          qty: amount,
        });
      }
      write(items);
      return items;
    },

    remove: function (id) {
      var items = read().filter(function (item) {
        return item.id !== id;
      });
      write(items);
      return items;
    },

    setQty: function (id, qty) {
      var amount = parseInt(qty, 10) || 0;
      if (amount < 1) return Cart.remove(id);

      var items = read();
      var index = findIndex(items, id);
      if (index === -1) return items;

      items[index].qty = amount;
      write(items);
      return items;
    },

    increase: function (id) {
      var items = read();
      var index = findIndex(items, id);
      if (index === -1) return items;
      return Cart.setQty(id, items[index].qty + 1);
    },

    decrease: function (id) {
      var items = read();
      var index = findIndex(items, id);
      if (index === -1) return items;
      return Cart.setQty(id, items[index].qty - 1);
    },

    clear: function () {
      write([]);
    },
  };

  window.Cart = Cart;
})(window);
