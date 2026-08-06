/* ==========================================================================
   checkout.js - One page checkout: summary, temple address, Stripe payment
   ========================================================================== */

(function (window, document) {
  "use strict";

  var UI = window.UI;
  var API = window.API;
  var Cart = window.Cart;
  var CONFIG = window.CONFIG;

  var stripe = null;
  var elements = null;
  var paymentIntentId = null;

  /* --- Order summary ---------------------------------------------------- */

  function renderSummary() {
    var list = UI.qs("[data-order-lines]");
    if (!list) return;

    var items = Cart.items();
    list.innerHTML = items
      .map(function (item) {
        var image = item.image
          ? '<img src="' +
            UI.escapeHtml(item.image) +
            '" alt="" loading="lazy" decoding="async">'
          : "";

        return (
          '<div class="order-line">' +
          '<div class="order-line__media">' +
          image +
          "</div>" +
          "<div>" +
          '<p class="order-line__name">' +
          UI.escapeHtml(item.name) +
          "</p>" +
          '<p class="order-line__qty">Qty: ' +
          item.qty +
          "</p>" +
          "</div>" +
          '<div class="order-line__amount">' +
          UI.money(item.price * item.qty) +
          "</div></div>"
        );
      })
      .join("");

    // Apps Script re-prices the order and charges the item total, so no fee
    // line exists here - the subtotal and the total are the same number.
    UI.setText("[data-summary-subtotal]", UI.money(Cart.subtotal()));
    UI.setText("[data-summary-total]", UI.money(Cart.subtotal()));
  }

  /* --- Temple address --------------------------------------------------- */

  function renderTempleAddress(settings) {
    if (!settings) return;

    // Colours and the brand name/logo follow the admin; the checkout layout
    // never changes.
    UI.applyTheme(settings);
    UI.applyContent(settings);
    UI.setText("[data-temple-name]", settings.templeName);

    var box = UI.qs("[data-temple-address]");
    if (box && settings.templeAddress) {
      // The sheet stores the address as free text; keep its line breaks.
      box.textContent = settings.templeAddress;
    }
  }

  function loadSettings() {
    var cached = null;
    try {
      cached = JSON.parse(
        window.sessionStorage.getItem("temple-settings") || "null"
      );
    } catch (err) {
      cached = null;
    }

    if (cached) {
      renderTempleAddress(cached);
      return Promise.resolve(cached);
    }

    return API.getSettings()
      .then(function (settings) {
        renderTempleAddress(settings);
        return settings;
      })
      .catch(function (err) {
        console.error("Settings failed to load:", err.message);
        return null;
      });
  }

  /* --- Validation ------------------------------------------------------- */

  var FIELDS = ["customer-name", "customer-email", "customer-phone"];

  function fieldValue(id) {
    var input = document.getElementById(id);
    return input ? input.value.trim() : "";
  }

  function setFieldError(id, hasError) {
    var input = document.getElementById(id);
    var error = UI.qs('[data-error-for="' + id + '"]');
    if (input) input.classList.toggle("is-invalid", hasError);
    if (error) error.classList.toggle("is-visible", hasError);
  }

  function validate() {
    var valid = true;

    FIELDS.forEach(function (id) {
      var value = fieldValue(id);
      var bad = !value;

      if (id === "customer-email") {
        bad = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
      }
      if (id === "customer-phone") {
        bad = value.replace(/\D/g, "").length < 7;
      }

      setFieldError(id, bad);
      if (bad) valid = false;
    });

    return valid;
  }

  function customer() {
    return {
      name: fieldValue("customer-name"),
      email: fieldValue("customer-email"),
      phone: fieldValue("customer-phone"),
    };
  }

  /* --- Stripe ----------------------------------------------------------- */

  function showAlert(message) {
    var alert = UI.qs("[data-form-alert]");
    if (!alert) return;
    alert.textContent = message;
    alert.classList.toggle("is-visible", Boolean(message));
  }

  function setupStripe() {
    if (!window.Stripe) {
      showAlert("Stripe.js failed to load. Please refresh the page.");
      return Promise.resolve(false);
    }
    if (
      !CONFIG.STRIPE_PUBLISHABLE_KEY ||
      CONFIG.STRIPE_PUBLISHABLE_KEY.indexOf("pk_") !== 0
    ) {
      showAlert("Stripe publishable key is not configured in js/api.js.");
      return Promise.resolve(false);
    }

    stripe = window.Stripe(CONFIG.STRIPE_PUBLISHABLE_KEY);

    // The server recomputes the amount from the sheet - never trust the client.
    return API.createPaymentIntent({
      items: Cart.items().map(function (item) {
        return { id: item.id, qty: item.qty };
      }),
    })
      .then(function (intent) {
        paymentIntentId = intent.paymentIntentId;

        elements = stripe.elements({
          clientSecret: intent.clientSecret,
          appearance: {
            theme: "flat",
            variables: {
              colorPrimary: "#8B1E3F",
              colorBackground: "#ffffff",
              colorText: "#333333",
              borderRadius: "10px",
              fontFamily: "Inter, system-ui, sans-serif",
            },
          },
        });

        elements
          .create("payment", { layout: "tabs" })
          .mount("[data-stripe-payment]");
        return true;
      })
      .catch(function (err) {
        showAlert("Payment could not be initialised: " + err.message);
        return false;
      });
  }

  /* --- Submit ----------------------------------------------------------- */

  function persistAndRedirect(orderId, amount, person, items) {
    try {
      window.sessionStorage.setItem(
        "temple-last-order",
        JSON.stringify({
          orderId: orderId,
          amount: amount,
          email: person.email,
        })
      );

      // Store full order details for contributions page
      window.sessionStorage.setItem(
        "temple-order-" + orderId,
        JSON.stringify({
          orderId: orderId,
          date: new Date().toISOString(),
          amount: amount,
          paymentStatus: "Paid",
          items: items,
          customerName: person.name,
          customerEmail: person.email,
          customerPhone: person.phone,
        })
      );
    } catch (err) {
      /* success page falls back to the query string */
    }

    Cart.clear();
    window.location.href =
      CONFIG.SUCCESS_PATH +
      "?order=" +
      encodeURIComponent(orderId) +
      "&amount=" +
      encodeURIComponent(amount.toFixed(2));
  }

  function onSubmit(event) {
    event.preventDefault();
    showAlert("");

    if (!validate()) {
      UI.toast("Please complete the highlighted fields.", "error");
      return;
    }
    if (!stripe || !elements) {
      showAlert("Payment is not ready yet. Please wait a moment.");
      return;
    }

    var button = UI.qs("[data-pay-button]");
    UI.setBusy(button, true, "Processing...");

    var person = customer();
    var items = Cart.items();

    stripe
      .confirmPayment({
        elements: elements,
        redirect: "if_required",
        confirmParams: {
          return_url: window.location.href,
          receipt_email: person.email,
        },
      })
      .then(function (result) {
        if (result.error) throw new Error(result.error.message);

        var intent = result.paymentIntent;
        if (!intent || intent.status !== "succeeded") {
          throw new Error(
            "Payment was not completed (status: " +
              (intent ? intent.status : "unknown") +
              ")."
          );
        }

        var amount = intent.amount / 100;

        return API.saveOrder({
          customerName: person.name,
          email: person.email,
          phone: person.phone,
          items: items.map(function (item) {
            return {
              id: item.id,
              name: item.name,
              price: item.price,
              qty: item.qty,
            };
          }),
          amount: amount,
          paymentIntentId: intent.id || paymentIntentId,
          paymentStatus: "Paid",
        }).then(function (saved) {
          persistAndRedirect(saved.orderId, amount, person, items);
        });
      })
      .catch(function (err) {
        UI.setBusy(button, false);
        showAlert(err.message);
        UI.toast("Payment could not be completed.", "error");
      });
  }

  /* --- Init ------------------------------------------------------------- */

  function showEmptyState() {
    var main = UI.qs("[data-checkout-main]");
    if (!main) return;
    main.innerHTML =
      '<div class="panel"><div class="empty-state">' +
      '<div class="empty-state__icon" aria-hidden="true">&#128722;</div>' +
      "<p>Your Seva basket is empty.</p>" +
      '<p><a class="btn btn--primary" href="index.html">Choose Your Seva</a></p>' +
      "</div></div>";
  }

  function init() {
    UI.mountHeader();
    UI.mountFooter();

    if (Cart.isEmpty()) {
      showEmptyState();
      return;
    }

    renderSummary();
    loadSettings();

    var form = UI.qs("[data-checkout-form]");
    if (form) form.addEventListener("submit", onSubmit);

    FIELDS.forEach(function (id) {
      var input = document.getElementById(id);
      if (input) input.addEventListener("blur", validate);
    });

    if (!API.isConfigured()) {
      showAlert("Backend not configured yet - set API_BASE in js/api.js.");
      return;
    }

    setupStripe();
  }

  document.addEventListener("DOMContentLoaded", init);
})(window, document);
