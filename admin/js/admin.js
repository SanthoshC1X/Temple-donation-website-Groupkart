/* ==========================================================================
   admin/js/admin.js - Page controllers for the admin panel
   Dispatches on <body data-page="login|dashboard|products|orders|settings">.
   ========================================================================== */

(function (window, document) {
  "use strict";

  var API = window.AdminAPI;
  var Session = window.AdminSession;
  var SYMBOL = window.ADMIN_CONFIG.CURRENCY_SYMBOL || "$";

  /* --- Helpers ---------------------------------------------------------- */

  function qs(selector, scope) {
    return (scope || document).querySelector(selector);
  }

  function qsa(selector, scope) {
    return Array.prototype.slice.call(
      (scope || document).querySelectorAll(selector)
    );
  }

  /** Matches UI.money() on the public site: no ".00" on whole dollars. */
  function money(value) {
    var amount = Number(value) || 0;
    return SYMBOL + (amount % 1 === 0 ? String(amount) : amount.toFixed(2));
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Number of bullet lines held in the Description column. */
  function itemCount(description) {
    return String(description || "")
      .split("\n")
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean).length;
  }

  function formatDate(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value || "");
    return date.toLocaleString();
  }

  function toast(message, type) {
    var stack = qs(".toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.className = "toast-stack";
      document.body.appendChild(stack);
    }

    var el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " toast--error" : "");
    el.setAttribute("role", "status");
    el.textContent = message;
    stack.appendChild(el);

    window.setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2800);
  }

  function showAlert(selector, message, type) {
    var el = qs(selector);
    if (!el) return;
    el.textContent = message || "";
    el.className =
      "alert alert--" + (type || "error") + (message ? " is-visible" : "");
  }

  function setBusy(button, busy, busyLabel) {
    if (!button) return;
    if (busy) {
      button.dataset.label = button.innerHTML;
      button.disabled = true;
      button.innerHTML =
        '<span class="spinner" aria-hidden="true"></span>' +
        escapeHtml(busyLabel || "Saving...");
    } else {
      button.disabled = false;
      if (button.dataset.label) button.innerHTML = button.dataset.label;
    }
  }

  /* --- Image upload ------------------------------------------------------ */

  var MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // before resizing
  var MAX_EDGE = 1600; // longest side after resizing
  var JPEG_QUALITY = 0.85;

  /**
   * Draw the picked file into a canvas no larger than MAX_EDGE and re-encode
   * it. A 6 MB phone photo comes out around 250 KB, which keeps Drive tidy and
   * the website fast. PNGs stay PNG so logos keep their transparency.
   * @returns {Promise<{dataBase64:string, mimeType:string, fileName:string}>}
   */
  function prepareImage(file) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
        reject(new Error("Please choose a JPG, PNG or WebP image."));
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        reject(new Error("That image is larger than 10 MB. Please pick a smaller one."));
        return;
      }

      var url = URL.createObjectURL(file);
      var img = new Image();

      img.onload = function () {
        URL.revokeObjectURL(url);

        var scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);

        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        // Keep PNG for transparency; everything else becomes JPEG.
        var keepPng = /png$/i.test(file.type);
        var mimeType = keepPng ? "image/png" : "image/jpeg";
        var dataUrl = keepPng
          ? canvas.toDataURL("image/png")
          : canvas.toDataURL("image/jpeg", JPEG_QUALITY);

        resolve({
          dataBase64: dataUrl.slice(dataUrl.indexOf(",") + 1),
          mimeType: mimeType,
          fileName: file.name,
        });
      };

      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("That file could not be read as an image."));
      };

      img.src = url;
    });
  }

  /**
   * Wire one image field: a URL box, a thumbnail, a Choose File button and a
   * drop zone. On success the returned Drive URL is written into the URL box,
   * so saving works exactly as it did when URLs were typed by hand.
   *
   * @param {HTMLElement} scope container holding [data-image-input]
   * @param {Function} onDone optional callback(url)
   */
  function mountImageUploads(scope, onDone) {
    qsa("[data-upload-for]", scope).forEach(function (zone) {
      var key = zone.getAttribute("data-upload-for");
      var input = qs('[data-image-input][data-key="' + key + '"]', scope) ||
        qs('[data-image-input][data-field="' + key + '"]', scope);
      var picker = qs("[data-file-input]", zone);
      var status = qs("[data-upload-status]", zone);
      if (!input || !picker) return;

      function setStatus(message, isError) {
        if (!status) return;
        status.textContent = message || "";
        status.classList.toggle("is-error", Boolean(isError));
      }

      function send(file) {
        if (!file) return;

        zone.classList.add("is-busy");
        setStatus("Resizing...");

        prepareImage(file)
          .then(function (image) {
            var kb = Math.round((image.dataBase64.length * 3) / 4 / 1024);
            setStatus("Uploading " + kb + " KB...");
            return API.uploadImage(image);
          })
          .then(function (result) {
            zone.classList.remove("is-busy");
            setStatus("Uploaded.");

            // A gallery zone collects URLs, one per line; a single-image zone
            // replaces whatever was there.
            if (zone.hasAttribute("data-upload-append")) {
              var existing = input.value.trim();
              input.value = existing ? existing + "\n" + result.url : result.url;
            } else {
              input.value = result.url;
            }

            input.dispatchEvent(new Event("input", { bubbles: true }));
            if (onDone) onDone(result.url);
            toast("Image uploaded.");
          })
          .catch(function (err) {
            zone.classList.remove("is-busy");
            setStatus(err.message, true);
            toast(err.message, "error");
          });
      }

      picker.addEventListener("change", function () {
        send(picker.files && picker.files[0]);
        picker.value = ""; // allow re-picking the same file
      });

      ["dragenter", "dragover"].forEach(function (name) {
        zone.addEventListener(name, function (event) {
          event.preventDefault();
          zone.classList.add("is-dragover");
        });
      });

      ["dragleave", "drop"].forEach(function (name) {
        zone.addEventListener(name, function (event) {
          event.preventDefault();
          zone.classList.remove("is-dragover");
        });
      });

      zone.addEventListener("drop", function (event) {
        var files = event.dataTransfer && event.dataTransfer.files;
        send(files && files[0]);
      });
    });
  }

  function mountLogout() {
    qsa("[data-logout]").forEach(function (button) {
      button.addEventListener("click", function () {
        Session.logout();
      });
    });
  }

  /* --- Login page ------------------------------------------------------- */

  function initLogin() {
    // Already signed in? Go straight to the dashboard.
    if (Session.token()) {
      window.location.replace("dashboard.html");
      return;
    }

    if (new URLSearchParams(window.location.search).get("expired")) {
      showAlert("[data-alert]", "Your session expired. Please sign in again.");
    }

    var form = qs("[data-login-form]");
    if (!form) return;

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      showAlert("[data-alert]", "");

      var input = qs("#admin-password");
      var password = input ? input.value : "";
      if (!password) {
        showAlert("[data-alert]", "Please enter the admin password.");
        return;
      }

      var button = qs("[data-login-button]");
      setBusy(button, true, "Signing in...");

      API.login(password)
        .then(function (session) {
          Session.save(session.token);
          window.location.replace("dashboard.html");
        })
        .catch(function (err) {
          setBusy(button, false);
          showAlert("[data-alert]", err.message);
          if (input) input.value = "";
        });
    });
  }

  /* --- Dashboard -------------------------------------------------------- */

  function initDashboard() {
    mountLogout();

    API.getStats()
      .then(function (stats) {
        qs("[data-stat-today]").textContent = String(stats.todayOrders);
        qs("[data-stat-revenue]").textContent = money(stats.revenue);
        qs("[data-stat-products]").textContent = String(stats.products);
        qs("[data-stat-customers]").textContent = String(stats.customers);
        qs("[data-stat-total]").textContent =
          stats.totalOrders +
          (stats.totalOrders === 1 ? " order" : " orders") +
          " all time";
      })
      .catch(function (err) {
        showAlert("[data-alert]", err.message);
      });
  }

  /* --- Products --------------------------------------------------------- */

  function initProducts() {
    mountLogout();

    var tbody = qs("[data-products-body]");
    var modal = qs("[data-modal]");
    var form = qs("[data-product-form]");
    var cache = {};

    function render(products) {
      cache = {};
      if (!products.length) {
        tbody.innerHTML =
          '<tr><td colspan="7"><div class="state">No products yet. ' +
          'Use "+ Add Product" to create the first Seva Hamper.</div></td></tr>';
        return;
      }

      tbody.innerHTML = products
        .map(function (product) {
          cache[product.id] = product;
          var thumb = product.image
            ? '<img class="table-thumb" src="' +
              escapeHtml(product.image) +
              '" alt="" loading="lazy">'
            : '<div class="table-thumb"></div>';

          return (
            "<tr>" +
            "<td>" +
            thumb +
            "</td>" +
            "<td><strong>" +
            escapeHtml(product.name) +
            '</strong><div class="cell-muted">' +
            escapeHtml(product.id) +
            "</div></td>" +
            '<td class="cell-muted">' +
            escapeHtml(product.tagline || "") +
            "</td>" +
            '<td class="cell-muted">' +
            escapeHtml(itemCount(product.description) + " item(s)") +
            "</td>" +
            "</td>" +
            "<td>" +
            money(product.price) +
            "</td>" +
            '<td><span class="badge ' +
            (product.active ? "badge--on" : "badge--off") +
            '">' +
            (product.active ? "Active" : "Hidden") +
            "</span></td>" +
            '<td><div class="cell-actions">' +
            '<button class="btn btn--outline btn--sm" type="button" data-edit="' +
            escapeHtml(product.id) +
            '">Edit</button>' +
            '<button class="btn btn--danger btn--sm" type="button" data-delete="' +
            escapeHtml(product.id) +
            '">Delete</button>' +
            "</div></td></tr>"
          );
        })
        .join("");
    }

    function load() {
      tbody.innerHTML =
        '<tr><td colspan="7"><div class="state">Loading products...</div></td></tr>';

      return API.getProducts()
        .then(render)
        .catch(function (err) {
          tbody.innerHTML =
            '<tr><td colspan="7"><div class="state">' +
            escapeHtml(err.message) +
            "</div></td></tr>";
        });
    }

    function openModal(product) {
      qs("[data-modal-title]").textContent = product
        ? "Edit Product"
        : "Add Product";
      qs("#product-id").value = product ? product.id : "";
      qs("#product-image").value = product ? product.image : "";
      // Slide 1 is the main image, so the gallery box holds the rest.
      qs("#product-gallery").value =
        product && product.images ? product.images.slice(1).join("\n") : "";
      qs("#product-name").value = product ? product.name : "";
      qs("#product-tagline").value = product ? product.tagline || "" : "";
      qs("#product-description").value = product ? product.description : "";
      qs("#product-price").value = product ? product.price : "";
      qs("#product-active").checked = product ? product.active : true;

      syncProductPreview();
      qs("[data-upload-status]", modal).textContent = "";
      showAlert("[data-modal-alert]", "");
      modal.classList.add("is-open");
      qs("#product-name").focus();
    }

    function syncProductPreview() {
      var preview = qs('[data-preview-for="product-image"]', modal);
      if (preview) preview.src = qs("#product-image").value.trim();
    }

    function closeModal() {
      modal.classList.remove("is-open");
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      showAlert("[data-modal-alert]", "");

      var mainImage = qs("#product-image").value.trim();
      var gallery = qs("#product-gallery")
        .value.split(/\r?\n/)
        .map(function (url) {
          return url.trim();
        })
        .filter(Boolean);

      var payload = {
        id: qs("#product-id").value.trim(),
        image: mainImage,
        // Ordered slide list; the backend splits it back into Image + Gallery.
        images: (mainImage ? [mainImage] : []).concat(gallery),
        name: qs("#product-name").value.trim(),
        tagline: qs("#product-tagline").value.trim(),
        description: qs("#product-description").value.trim(),
        price: parseFloat(qs("#product-price").value),
        active: qs("#product-active").checked,
      };

      if (!payload.name) {
        showAlert("[data-modal-alert]", "Name is required.");
        return;
      }
      if (!isFinite(payload.price) || payload.price <= 0) {
        showAlert("[data-modal-alert]", "Enter a price greater than zero.");
        return;
      }

      var button = qs("[data-save-product]");
      setBusy(button, true);

      var request = payload.id
        ? API.updateProduct(payload)
        : API.addProduct(payload);

      request
        .then(function () {
          setBusy(button, false);
          closeModal();
          toast(payload.id ? "Product updated." : "Product added.");
          return load();
        })
        .catch(function (err) {
          setBusy(button, false);
          showAlert("[data-modal-alert]", err.message);
        });
    });

    document.addEventListener("click", function (event) {
      var target = event.target.closest(
        "[data-edit], [data-delete], [data-add-product], [data-close-modal]"
      );
      if (!target) return;

      if (target.hasAttribute("data-add-product")) {
        openModal(null);
        return;
      }

      if (target.hasAttribute("data-close-modal")) {
        closeModal();
        return;
      }

      if (target.hasAttribute("data-edit")) {
        openModal(cache[target.getAttribute("data-edit")]);
        return;
      }

      if (target.hasAttribute("data-delete")) {
        var id = target.getAttribute("data-delete");
        var product = cache[id];
        var name = product ? product.name : id;
        if (!window.confirm('Delete "' + name + '"? This cannot be undone.')) {
          return;
        }

        API.deleteProduct(id)
          .then(function () {
            toast("Product deleted.");
            return load();
          })
          .catch(function (err) {
            toast(err.message, "error");
          });
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeModal();
    });

    // Upload button / drop zone, plus keep the thumbnail in step with the box.
    mountImageUploads(modal, syncProductPreview);
    qs("#product-image").addEventListener("input", syncProductPreview);

    load();
  }

  /* --- Orders ----------------------------------------------------------- */

  function initOrders() {
    mountLogout();

    var tbody = qs("[data-orders-body]");
    var search = qs("[data-order-search]");
    var all = [];

    function render(orders) {
      if (!orders.length) {
        tbody.innerHTML =
          '<tr><td colspan="6"><div class="state">No orders found.</div></td></tr>';
        return;
      }

      tbody.innerHTML = orders
        .map(function (order) {
          return (
            "<tr>" +
            "<td><strong>" +
            escapeHtml(order.orderId) +
            "</strong></td>" +
            "<td>" +
            escapeHtml(order.customerName) +
            "</td>" +
            '<td class="cell-muted">' +
            escapeHtml(order.email) +
            "</td>" +
            '<td class="cell-muted">' +
            escapeHtml(order.phone) +
            "</td>" +
            "<td>" +
            money(order.amount) +
            "</td>" +
            '<td>' +
            '<button class="btn btn--sm btn--ghost view-order-btn" ' +
            'data-order-id="' + escapeHtml(order.orderId) + '" ' +
            'title="View order details">' +
            '<span class="eye-icon">👁</span>' +
            "</button>" +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      // Add click handlers for view buttons
      qsa('.view-order-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var orderId = btn.getAttribute('data-order-id');
          window.location.href = 'order-detail.html?id=' + encodeURIComponent(orderId);
        });
      });
    }

    function filter(term) {
      var needle = term.trim().toLowerCase();
      if (!needle) {
        render(all);
        return;
      }

      render(
        all.filter(function (order) {
          return (
            [
              order.orderId,
              order.customerName,
              order.email,
              order.phone,
              order.products,
              order.stripePaymentId,
              order.paymentStatus,
            ]
              .join(" ")
              .toLowerCase()
              .indexOf(needle) > -1
          );
        })
      );
    }

    if (search) {
      search.addEventListener("input", function () {
        filter(search.value);
      });
    }

    tbody.innerHTML =
      '<tr><td colspan="6"><div class="state">Loading orders...</div></td></tr>';

    API.getOrders()
      .then(function (orders) {
        all = orders;
        render(all);
      })
      .catch(function (err) {
        tbody.innerHTML =
          '<tr><td colspan="6"><div class="state">' +
          escapeHtml(err.message) +
          "</div></td></tr>";
      });
  }

  /* --- Settings --------------------------------------------------------- */

  /**
   * The home page, section by section, in the order a visitor scrolls them.
   * Each entry mirrors a data-section="<id>" block in index.html; "styles"
   * are the three layouts CSS provides for that section.
   *
   * Adding a field here + a data-text/data-image attribute in index.html +
   * a default in Code.gs > DEFAULT_SETTINGS is all it takes to make more of
   * the page editable.
   */
  var SECTION_SCHEMA = [
    {
      id: "brand",
      title: "Brand",
      hint: "Shown in the header and footer of every page.",
      fields: [
        { key: "brand.name", label: "Name", type: "text" },
        { key: "brand.subname", label: "Sub-name", type: "text" },
        {
          key: "brand.logo",
          label: "Logo",
          type: "image",
          hint: "Shown in the header and footer of every page. A square image with a transparent background works best.",
        },
      ],
    },
    {
      id: "theme",
      title: "Colours",
      hint:
        "Applies across the whole site, including the cart and checkout. " +
        "Hover, soft and muted shades are derived automatically.",
      fields: [
        {
          key: "theme.primary",
          label: "Primary",
          type: "color",
          hint: "Headings, buttons, links.",
        },
        {
          key: "theme.accent",
          label: "Accent",
          type: "color",
          hint: "Hero button, small labels, highlights.",
        },
        { key: "theme.background", label: "Page background", type: "color" },
        { key: "theme.text", label: "Body text", type: "color" },
      ],
    },
    {
      id: "hero",
      title: "1. Hero",
      hint: "The first thing a visitor sees.",
      styles: ["Centre overlay", "Left overlay", "Split banner"],
      fields: [
        { key: "hero.eyebrow", label: "Small line above the title", type: "text" },
        { key: "hero.title", label: "Title", type: "text" },
        {
          key: "hero.titleAccent",
          label: "Title - highlighted second line",
          type: "text",
        },
        { key: "hero.subtitle", label: "Subtitle", type: "textarea" },
        { key: "hero.ctaLabel", label: "Button label", type: "text" },
        {
          key: "hero.image",
          label: "Background image",
          type: "image",
          hint: "Public image URL, or a path inside the site such as images/temple-hero.jpg",
        },
        {
          key: "hero.gallery",
          label: "More hero images (carousel)",
          type: "gallery",
          hint:
            "One URL per line. With at least one, the banner fades between " +
            "the main image and these, every few seconds.",
        },
        { key: "hero.badge1", label: "Trust badge 1", type: "text" },
        { key: "hero.badge2", label: "Trust badge 2", type: "text" },
        { key: "hero.badge3", label: "Trust badge 3", type: "text" },
      ],
    },
    {
      id: "about",
      title: "2. About the temple",
      styles: ["Image first", "Text first", "Image background"],
      fields: [
        { key: "about.eyebrow", label: "Small line above the title", type: "text" },
        { key: "about.title", label: "Title", type: "text" },
        { key: "about.text", label: "Body text", type: "textarea" },
        { key: "about.image", label: "Image", type: "image" },
      ],
    },
    {
      id: "combos",
      title: "3. Seva Hampers",
      hint: "The combos themselves live on the Products page.",
      styles: ["One card per row", "Horizontal scroll", "Compact list"],
      fields: [
        { key: "combos.eyebrow", label: "Small line above the title", type: "text" },
        { key: "combos.title", label: "Title", type: "text" },
        { key: "combos.subtitle", label: "Subtitle", type: "textarea" },
      ],
    },
    {
      id: "promise",
      title: "4. Trust",
      styles: ["Stacked cards", "Horizontal icons", "Dark strip"],
      fields: [
        { key: "promise.eyebrow", label: "Small line above the title", type: "text" },
        { key: "promise.title", label: "Title", type: "text" },
        { key: "promise.item1Title", label: "Card 1 - title", type: "text" },
        { key: "promise.item1Text", label: "Card 1 - text", type: "textarea" },
        { key: "promise.item2Title", label: "Card 2 - title", type: "text" },
        { key: "promise.item2Text", label: "Card 2 - text", type: "textarea" },
        { key: "promise.item3Title", label: "Card 3 - title", type: "text" },
        { key: "promise.item3Text", label: "Card 3 - text", type: "textarea" },
      ],
    },
    {
      id: "steps",
      title: "5. How it works",
      styles: ["Vertical timeline", "Numbered cards", "Icon steps"],
      fields: [
        { key: "steps.eyebrow", label: "Small line above the title", type: "text" },
        { key: "steps.title", label: "Title", type: "text" },
        { key: "steps.subtitle", label: "Subtitle", type: "text" },
        { key: "steps.item1Title", label: "Step 1 - title", type: "text" },
        { key: "steps.item1Text", label: "Step 1 - text", type: "textarea" },
        { key: "steps.item2Title", label: "Step 2 - title", type: "text" },
        { key: "steps.item2Text", label: "Step 2 - text", type: "textarea" },
        { key: "steps.item3Title", label: "Step 3 - title", type: "text" },
        { key: "steps.item3Text", label: "Step 3 - text", type: "textarea" },
      ],
    },
    {
      id: "contact",
      title: "6. Contact",
      styles: ["Centre card", "Dark card", "Simple list"],
      fields: [
        { key: "contact.eyebrow", label: "Small line above the title", type: "text" },
        { key: "contact.title", label: "Title", type: "text" },
      ],
    },
    {
      id: "temple",
      title: "Temple details",
      hint: "Also used on the checkout page as the delivery address.",
      fields: [
        { key: "temple.name", label: "Temple name", type: "text" },
        {
          key: "temple.address",
          label: "Temple address",
          type: "textarea",
          hint: "One line each for street, city / state / ZIP and country.",
        },
        {
          key: "temple.timings",
          label: "Temple timings",
          type: "text",
          hint: "E.g., Mon – Sun: 8:00 AM – 8:00 PM",
        },
        { key: "contact.email", label: "Contact email", type: "text" },
        { key: "contact.phone", label: "Contact phone", type: "text" },
      ],
    },
    {
      id: "footer",
      title: "Footer",
      styles: ["Three columns", "Centred", "Two columns"],
      fields: [
        { key: "footer.text", label: "Footer description", type: "textarea" },
      ],
    },
  ];

  /** Choose-file button + drag-and-drop target for one image field. */
  /** @param {boolean} append - true adds each upload on a new line. */
  function uploadZoneMarkup(key, append) {
    return (
      '<div class="upload-zone" data-upload-for="' +
      escapeHtml(key) +
      '"' +
      (append ? " data-upload-append" : "") +
      ">" +
      '<label class="upload-zone__btn">' +
      (append ? "Add image" : "Choose file") +
      '<input type="file" accept="image/jpeg,image/png,image/webp" data-file-input>' +
      "</label>" +
      '<span class="upload-zone__text">' +
      (append ? "or drag more images here" : "or drag an image here") +
      "</span>" +
      '<span class="upload-zone__status" data-upload-status></span>' +
      "</div>"
    );
  }

  function fieldMarkup(field, value) {
    var hint = field.hint
      ? '<p class="field__hint">' + escapeHtml(field.hint) + "</p>"
      : "";

    if (field.type === "textarea") {
      return (
        '<div class="field">' +
        '<label class="field__label">' +
        escapeHtml(field.label) +
        "</label>" +
        '<textarea class="field__textarea" data-key="' +
        escapeHtml(field.key) +
        '">' +
        escapeHtml(value) +
        "</textarea>" +
        hint +
        "</div>"
      );
    }

    // A gallery is an append-mode upload zone over a one-URL-per-line box.
    if (field.type === "gallery") {
      return (
        '<div class="field">' +
        '<label class="field__label">' +
        escapeHtml(field.label) +
        "</label>" +
        uploadZoneMarkup(field.key, true) +
        '<textarea class="field__textarea" rows="3" data-image-input data-key="' +
        escapeHtml(field.key) +
        '" placeholder="One image URL per line">' +
        escapeHtml(value) +
        "</textarea>" +
        hint +
        "</div>"
      );
    }

    // A colour field pairs a native swatch picker with an editable hex box.
    // The hex box is the one carrying data-key, so it is what gets saved.
    if (field.type === "color") {
      var hex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000";

      return (
        '<div class="field">' +
        '<label class="field__label">' +
        escapeHtml(field.label) +
        "</label>" +
        '<div class="color-field">' +
        '<input class="color-field__swatch" type="color" data-color-swatch="' +
        escapeHtml(field.key) +
        '" value="' +
        escapeHtml(hex) +
        '" aria-label="' +
        escapeHtml(field.label) +
        ' colour picker">' +
        '<input class="field__input" type="text" data-color-input data-key="' +
        escapeHtml(field.key) +
        '" placeholder="#8B1E3F" value="' +
        escapeHtml(value) +
        '">' +
        "</div>" +
        hint +
        "</div>"
      );
    }

    // An image field pairs the URL box with a thumbnail and an upload zone.
    if (field.type === "image") {
      return (
        '<div class="field">' +
        '<label class="field__label">' +
        escapeHtml(field.label) +
        "</label>" +
        '<div class="image-field">' +
        '<img class="image-field__preview" alt="" data-preview-for="' +
        escapeHtml(field.key) +
        '" src="' +
        escapeHtml(value) +
        '">' +
        '<div class="image-field__body">' +
        uploadZoneMarkup(field.key) +
        '<input class="field__input" type="text" data-image-input data-key="' +
        escapeHtml(field.key) +
        '" placeholder="or paste an image URL" value="' +
        escapeHtml(value) +
        '">' +
        "</div></div>" +
        hint +
        "</div>"
      );
    }

    return (
      '<div class="field">' +
      '<label class="field__label">' +
      escapeHtml(field.label) +
      "</label>" +
      '<input class="field__input" type="text" data-key="' +
      escapeHtml(field.key) +
      '" value="' +
      escapeHtml(value) +
      '">' +
      hint +
      "</div>"
    );
  }

  function stylePickerMarkup(section, current) {
    var chosen = /^[123]$/.test(String(current)) ? String(current) : "1";

    return (
      '<div class="style-picker">' +
      '<p class="style-picker__label">Layout</p>' +
      '<div class="style-picker__options">' +
      section.styles
        .map(function (label, index) {
          var value = String(index + 1);
          return (
            '<label class="style-option' +
            (value === chosen ? " is-active" : "") +
            '">' +
            '<input type="radio" name="style-' +
            escapeHtml(section.id) +
            '" value="' +
            value +
            '" data-style-key="' +
            escapeHtml(section.id) +
            '.style"' +
            (value === chosen ? " checked" : "") +
            ">" +
            '<span class="style-option__num">Style ' +
            value +
            "</span>" +
            '<span class="style-option__name">' +
            escapeHtml(label) +
            "</span>" +
            "</label>"
          );
        })
        .join("") +
      "</div></div>"
    );
  }

  function sectionMarkup(section, settings) {
    return (
      '<section class="section-card" id="sec-' +
      escapeHtml(section.id) +
      '">' +
      '<div class="section-card__head">' +
      '<h2 class="section-card__title">' +
      escapeHtml(section.title) +
      "</h2>" +
      (section.hint
        ? '<p class="section-card__hint">' + escapeHtml(section.hint) + "</p>"
        : "") +
      "</div>" +
      (section.styles
        ? stylePickerMarkup(section, settings[section.id + ".style"])
        : "") +
      '<div class="section-card__fields">' +
      section.fields
        .map(function (field) {
          return fieldMarkup(field, settings[field.key] || "");
        })
        .join("") +
      "</div></section>"
    );
  }

  function initSettings() {
    mountLogout();

    var form = qs("[data-settings-form]");
    var host = qs("[data-settings-sections]");
    var jump = qs("[data-section-jump]");
    if (!form || !host) return;

    function build(settings) {
      host.innerHTML = SECTION_SCHEMA.map(function (section) {
        return sectionMarkup(section, settings);
      }).join("");

      if (jump) {
        jump.innerHTML = SECTION_SCHEMA.map(function (section) {
          return (
            '<a class="section-jump__link" href="#sec-' +
            escapeHtml(section.id) +
            '">' +
            escapeHtml(section.title) +
            "</a>"
          );
        }).join("");
      }

      mountImageUploads(host);
    }

    function collect() {
      var payload = {};

      qsa("[data-key]").forEach(function (input) {
        payload[input.getAttribute("data-key")] = input.value.trim();
      });

      qsa("[data-style-key]").forEach(function (radio) {
        if (radio.checked) {
          payload[radio.getAttribute("data-style-key")] = radio.value;
        }
      });

      return payload;
    }

    API.getSettings()
      .then(build)
      .catch(function (err) {
        host.innerHTML =
          '<div class="state">' + escapeHtml(err.message) + "</div>";
      });

    // Keep the image thumbnail, and the colour swatch/hex pair, in step.
    host.addEventListener("input", function (event) {
      var input = event.target;
      if (!input.hasAttribute) return;

      if (input.hasAttribute("data-image-input")) {
        var preview = qs(
          '[data-preview-for="' + input.getAttribute("data-key") + '"]'
        );
        if (preview) preview.src = input.value.trim();
        return;
      }

      // Swatch moved -> write the hex into the saved text box.
      var swatchKey = input.getAttribute("data-color-swatch");
      if (swatchKey) {
        var box = qs('[data-color-input][data-key="' + swatchKey + '"]', host);
        if (box) box.value = input.value.toUpperCase();
        return;
      }

      // Hex typed -> move the swatch, but only once it is a valid colour.
      if (input.hasAttribute("data-color-input")) {
        var swatch = qs(
          '[data-color-swatch="' + input.getAttribute("data-key") + '"]',
          host
        );
        if (swatch && /^#[0-9a-fA-F]{6}$/.test(input.value.trim())) {
          swatch.value = input.value.trim();
        }
      }
    });

    // Highlight whichever layout card is selected.
    host.addEventListener("change", function (event) {
      var radio = event.target;
      if (!radio.hasAttribute || !radio.hasAttribute("data-style-key")) return;

      qsa('input[name="' + radio.name + '"]').forEach(function (other) {
        var option = other.closest(".style-option");
        if (option) option.classList.toggle("is-active", other.checked);
      });
    });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      showAlert("[data-alert]", "");

      var button = qs("[data-save-settings]");
      setBusy(button, true);

      API.updateSettings(collect())
        .then(function () {
          setBusy(button, false);
          showAlert(
            "[data-alert]",
            "Saved. Reload the website to see the changes.",
            "success"
          );
          toast("Website content saved.");
        })
        .catch(function (err) {
          setBusy(button, false);
          showAlert("[data-alert]", err.message);
        });
    });
  }

  /* --- Order Detail ----------------------------------------------------- */

  function initOrderDetail() {
    mountLogout();

    // Get order ID from URL parameter
    var params = new URLSearchParams(window.location.search);
    var orderId = params.get('id');

    if (!orderId) {
      showAlert("[data-alert]", "Order ID is required.");
      return;
    }

    var loadingState = qs("[data-loading-state]");
    var orderContent = qs("[data-order-content]");

    function renderOrderDetail(order) {
      // Customer Information
      qs("[data-order-id]").textContent = order.orderId;
      qs("[data-customer-name]").textContent = order.customerName;
      qs("[data-customer-email]").textContent = order.email;
      qs("[data-customer-phone]").textContent = order.phone;
      qs("[data-order-date]").textContent = formatDate(order.date);

      // Payment Status
      var statusEl = qs("[data-payment-status]");
      var paid = /paid|succeeded/i.test(order.paymentStatus);
      statusEl.innerHTML = '<span class="badge ' +
        (paid ? "badge--on" : "badge--off") +
        '">' +
        escapeHtml(order.paymentStatus || "Unknown") +
        "</span>";

      // Payment Information
      qs("[data-order-amount]").textContent = money(order.amount);
      qs("[data-stripe-id]").textContent = order.stripePaymentId;

      // Products
      var productsList = qs("[data-products-list]");
      if (order.productDetails && order.productDetails.length > 0) {
        productsList.innerHTML = order.productDetails.map(function(product) {
          return (
            '<div class="product-detail-item">' +
            '<div class="product-info">' +
            '<h4>' + escapeHtml(product.name) + '</h4>' +
            '<p>Quantity: ' + escapeHtml(product.qty) + '</p>' +
            '<p>Unit Price: ' + money(product.price) + '</p>' +
            '</div>' +
            '<div class="product-total">' +
            money(product.price * product.qty) +
            '</div>' +
            '</div>'
          );
        }).join('');
      } else {
        productsList.innerHTML = '<p class="state">No product details available.</p>';
      }

      // Show content, hide loading
      if (loadingState) loadingState.style.display = 'none';
      if (orderContent) orderContent.style.display = 'block';
    }

    // Load order details
    API.getOrder(orderId)
      .then(renderOrderDetail)
      .catch(function(err) {
        if (loadingState) loadingState.style.display = 'none';
        showAlert("[data-alert]", err.message);
      });
  }

  /* --- Dispatch --------------------------------------------------------- */

  var PAGES = {
    login: initLogin,
    dashboard: initDashboard,
    products: initProducts,
    orders: initOrders,
    "order-detail": initOrderDetail,
    settings: initSettings,
  };

  document.addEventListener("DOMContentLoaded", function () {
    var page = document.body.getAttribute("data-page");
    var init = PAGES[page];
    if (!init) return;

    // The auth gate runs first: it must never depend on configuration.
    if (page !== "login" && !Session.guard()) return;

    if (!API.isConfigured()) {
      mountLogout();
      showAlert(
        "[data-alert]",
        "API_BASE is not configured in admin/js/api.js."
      );
      return;
    }

    init();
  });
})(window, document);
