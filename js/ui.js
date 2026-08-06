/* ==========================================================================
   ui.js - Shared DOM helpers: formatting, toasts, header/nav, scroll reveal
   Exposes window.UI. Loaded on every public page.
   ========================================================================== */

(function (window, document) {
  "use strict";

  function qs(selector, scope) {
    return (scope || document).querySelector(selector);
  }

  function qsa(selector, scope) {
    return Array.prototype.slice.call(
      (scope || document).querySelectorAll(selector)
    );
  }

  /** 101 -> "$101", 101.5 -> "$101.50" (the combo prices are whole dollars) */
  function money(value) {
    var amount = Number(value) || 0;
    var symbol =
      window.CONFIG && window.CONFIG.CURRENCY_SYMBOL
        ? window.CONFIG.CURRENCY_SYMBOL
        : "$";
    var whole = amount % 1 === 0;
    return symbol + (whole ? String(amount) : amount.toFixed(2));
  }

  /** Escape any value that came from the sheet before it touches innerHTML. */
  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setText(selector, value) {
    var el = qs(selector);
    if (el && value) el.textContent = value;
  }

  /* --- Theme ------------------------------------------------------------ */

  /** "#8B1E3F" or "8b1e3f" -> [139, 30, 63], or null if not a hex colour. */
  function parseHex(value) {
    var hex = String(value || "")
      .trim()
      .replace(/^#/, "");

    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;

    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }

  /** Blend two rgb triples into a hex string. amount 0 = a, 1 = b. */
  function mixColor(a, b, amount) {
    return (
      "#" +
      a
        .map(function (channel, index) {
          var value = Math.round(channel + (b[index] - channel) * amount);
          return ("0" + Math.max(0, Math.min(255, value)).toString(16)).slice(-2);
        })
        .join("")
    );
  }

  var WHITE = [255, 255, 255];
  var BLACK = [0, 0, 0];

  /**
   * Push the admin's four brand colours into the CSS custom properties, and
   * derive the hover / soft / muted shades from them so the palette stays
   * coherent. A blank or invalid value is skipped, keeping the stylesheet
   * default.
   *
   * This re-skins the cart drawer and checkout too - by design: only their
   * colours follow the theme, never their layout.
   */
  function applyTheme(settings) {
    if (!settings) return;
    var root = document.documentElement;

    // Elements that transition background-color can hold on to the stylesheet
    // default if a custom property changes mid-transition (Blink). Turning
    // transitions off for the swap and back on next frame avoids that.
    root.classList.add("theme-switching");

    function set(name, value) {
      root.style.setProperty(name, value);
    }

    var primary = parseHex(settings["theme.primary"]);
    if (primary) {
      set("--color-primary", mixColor(primary, primary, 0));
      set("--color-primary-dark", mixColor(primary, BLACK, 0.2));
      set("--color-primary-soft", mixColor(primary, WHITE, 0.92));
    }

    var accent = parseHex(settings["theme.accent"]);
    if (accent) {
      set("--color-accent", mixColor(accent, accent, 0));
      set("--color-accent-soft", mixColor(accent, WHITE, 0.88));
    }

    var background = parseHex(settings["theme.background"]);
    if (background) {
      set("--color-bg", mixColor(background, background, 0));
      set("--color-border", mixColor(background, BLACK, 0.09));
    }

    var text = parseHex(settings["theme.text"]);
    if (text) {
      set("--color-text", mixColor(text, text, 0));
      set("--color-muted", mixColor(text, WHITE, 0.38));
    }

    // Force one synchronous style pass while transitions are still off, so the
    // new colours become the resting values, then hand transitions back. Doing
    // this on a timer or a frame callback is unreliable: the recalc can be
    // batched with the class removal, and rAF never fires in a hidden tab.
    void root.offsetHeight;
    root.classList.remove("theme-switching");
  }

  /* --- Toasts ----------------------------------------------------------- */
  function toastStack() {
    var stack = qs(".toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "toast-stack";
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(message, type) {
    var el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " toast--error" : "");
    el.setAttribute("role", "status");
    el.textContent = message;
    toastStack().appendChild(el);

    window.setTimeout(function () {
      el.classList.add("is-leaving");
      window.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 240);
    }, 2600);
  }

  /* --- Scroll reveal ---------------------------------------------------- */
  function revealOnScroll(scope) {
    var targets = qsa(".reveal", scope);
    if (!targets.length) return;

    if (!("IntersectionObserver" in window)) {
      targets.forEach(function (el) {
        el.classList.add("is-visible");
      });
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );

    targets.forEach(function (el) {
      observer.observe(el);
    });
  }

  /* --- Header ----------------------------------------------------------- */
  function updateCartBadge() {
    if (!window.Cart) return;
    var count = window.Cart.count();
    qsa("[data-cart-count]").forEach(function (el) {
      el.textContent = String(count);
      el.hidden = count === 0;
    });
  }

  function mountHeader() {
    var toggle = qs("[data-nav-toggle]");
    var nav = qs("[data-nav]");

    if (toggle && nav) {
      toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("is-open");
        toggle.setAttribute("aria-expanded", String(open));
      });

      qsa("a", nav).forEach(function (link) {
        link.addEventListener("click", function () {
          nav.classList.remove("is-open");
          toggle.setAttribute("aria-expanded", "false");
        });
      });
    }

    updateCartBadge();
    window.addEventListener("cart:change", updateCartBadge);
  }

  /** Stamp the current year into every [data-year] node. */
  function mountFooter() {
    qsa("[data-year]").forEach(function (el) {
      el.textContent = String(new Date().getFullYear());
    });
  }

  /** Toggle a button between its label and a spinner. */
  function setBusy(button, busy, busyLabel) {
    if (!button) return;
    if (busy) {
      button.dataset.label = button.innerHTML;
      button.disabled = true;
      button.innerHTML =
        '<span class="spinner" aria-hidden="true"></span>' +
        escapeHtml(busyLabel || "Please wait...");
    } else {
      button.disabled = false;
      if (button.dataset.label) button.innerHTML = button.dataset.label;
    }
  }

  /* --- Success page ----------------------------------------------------- */

  /**
   * Fill the order id / amount on success.html. Prefers the sessionStorage
   * record written by checkout.js and falls back to the query string so the
   * page still reads correctly after a refresh or a Stripe redirect.
   */
  function mountSuccess() {
    var card = qs("[data-success-card]");
    if (!card) return;

    var params = new URLSearchParams(window.location.search);
    var stored = null;
    try {
      stored = JSON.parse(
        window.sessionStorage.getItem("temple-last-order") || "null"
      );
    } catch (err) {
      stored = null;
    }

    var orderId = (stored && stored.orderId) || params.get("order") || "";
    var amount =
      stored && isFinite(stored.amount)
        ? Number(stored.amount)
        : parseFloat(params.get("amount"));

    setText("[data-success-order]", orderId || "Not available");
    setText(
      "[data-success-amount]",
      isFinite(amount) ? money(amount) : "Not available"
    );

    // The order was placed moments ago, so "now" is the order date.
    setText(
      "[data-success-date]",
      new Date().toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    );

    // A donation is confirmed only once - drop the record so a back/refresh
    // cannot replay it.
    try {
      window.sessionStorage.removeItem("temple-last-order");
    } catch (err) {
      /* nothing to clean up */
    }
  }

  /* --- Editable content ------------------------------------------------- */

  /**
   * Generic binder. Every editable string carries data-text="<settings key>"
   * and every editable image data-image="<settings key>". A blank setting
   * keeps the markup default rather than emptying the page.
   *
   * Lives here rather than in app.js so the pages without their own
   * controller - about.html - render the same admin-edited copy.
   */
  function applyContent(settings) {
    if (!settings) return;

    qsa("[data-text]").forEach(function (el) {
      var value = settings[el.getAttribute("data-text")];
      if (value !== undefined && value !== null && String(value).trim() !== "") {
        el.textContent = value;
      }
    });

    qsa("[data-image]").forEach(function (el) {
      var value = settings[el.getAttribute("data-image")];
      if (value && String(value).trim() !== "") el.src = value;
    });
  }

  /* --- Auto-init -------------------------------------------------------- */

  /**
   * Fill the temple name and contact details from Settings. Shared by the
   * home page controller and the controller-less pages below.
   */
  function applyContactSettings(settings) {
    if (!settings) return;

    qsa("[data-temple-name]").forEach(function (el) {
      if (settings.templeName) el.textContent = settings.templeName;
    });

    // The sheet stores the address as free text; keep its line breaks (the
    // CSS sets white-space: pre-line).
    var address = settings.templeAddress || settings["temple.address"];
    qsa("[data-temple-address]").forEach(function (el) {
      if (address) el.textContent = address;
    });

    qsa("[data-contact-email]").forEach(function (el) {
      if (!settings.contactEmail) return;
      el.textContent = settings.contactEmail;
      if (el.tagName === "A") el.href = "mailto:" + settings.contactEmail;
    });

    qsa("[data-contact-phone]").forEach(function (el) {
      if (!settings.contactPhone) return;
      el.textContent = settings.contactPhone;
      if (el.tagName === "A") {
        el.href = "tel:" + String(settings.contactPhone).replace(/\s/g, "");
      }
    });
  }

  // Pages without their own controller (success.html, privacy.html) still
  // need the header, the footer year and - on success - the order details.
  document.addEventListener("DOMContentLoaded", function () {
    var isSuccess = Boolean(qs("[data-success-card]"));
    var isStatic = Boolean(qs("body[data-static-page]"));
    if (!isSuccess && !isStatic) return;

    mountHeader();
    mountFooter();
    if (isSuccess) mountSuccess();

    if (window.API && window.API.isConfigured()) {
      window.API.getSettings()
        .then(function (settings) {
          applyTheme(settings);
          applyContent(settings);
          applyContactSettings(settings);
        })
        .catch(function () {
          /* the markup defaults stay in place */
        });
    }
  });

  window.UI = {
    qs: qs,
    qsa: qsa,
    money: money,
    escapeHtml: escapeHtml,
    setText: setText,
    toast: toast,
    revealOnScroll: revealOnScroll,
    mountHeader: mountHeader,
    mountFooter: mountFooter,
    updateCartBadge: updateCartBadge,
    setBusy: setBusy,
    mountSuccess: mountSuccess,
    applyContactSettings: applyContactSettings,
    applyContent: applyContent,
    applyTheme: applyTheme,
  };
})(window, document);
