/* ==========================================================================
   app.js - Home page: settings, product grid, cart drawer
   ========================================================================== */

(function (window, document) {
  "use strict";

  var UI = window.UI;
  var API = window.API;
  var Cart = window.Cart;

  /** Products currently rendered, keyed by id - used by Add to Cart. */
  var productIndex = {};

  /* --- Settings --------------------------------------------------------- */

  /** 1, 2 or 3 - anything else falls back to the first layout. */
  function safeStyle(value) {
    var style = String(value === undefined || value === null ? "" : value).trim();
    return /^[123]$/.test(style) ? style : "1";
  }

  // The palette itself lives in UI.applyTheme so checkout and the success page
  // get the same colours without duplicating the logic.

  /**
   * Generic binder. Every editable string on the page carries
   * data-text="<settings key>", every editable image carries
   * data-image="<settings key>", and every section carries
   * data-section="<name>" whose "<name>.style" picks one of three layouts.
   * Adding a field is an HTML attribute plus a Settings row - no JS change.
   */
  /** One URL per line, blanks dropped. */
  function splitLines(value) {
    return String(value === undefined || value === null ? "" : value)
      .split(/\r?\n/)
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean);
  }

  var HERO_SLIDE_MS = 5000;

  /**
   * Turns the single banner image into a cross-fading slideshow when the admin
   * has added "hero.gallery" images. The text sits on top of it, so it fades
   * rather than scrolls - swiping a background under the CTA would fight with
   * the button. With one image nothing changes.
   */
  /**
   * Undo a previous mount. renderSettings can run more than once - the page
   * paints from the localStorage cache first, then again after the network
   * refresh - and without this the second pass appends a second set of slides,
   * a second dot bar and a second timer.
   */
  var heroSlideshow = null;

  function teardownHeroSlideshow() {
    if (!heroSlideshow) return;

    window.clearInterval(heroSlideshow.timer);

    heroSlideshow.clones.forEach(function (img) {
      if (img.parentNode) img.parentNode.removeChild(img);
    });
    if (heroSlideshow.dotBar && heroSlideshow.dotBar.parentNode) {
      heroSlideshow.dotBar.parentNode.removeChild(heroSlideshow.dotBar);
    }
    if (heroSlideshow.base) {
      heroSlideshow.base.classList.remove("hero__bg--slide", "is-active");
    }
    if (heroSlideshow.hero) {
      heroSlideshow.hero.classList.remove("hero--slideshow");
    }

    heroSlideshow = null;
  }

  function mountHeroSlideshow(settings) {
    teardownHeroSlideshow();

    var hero = UI.qs('[data-section="hero"]');
    var base = UI.qs(".hero__bg");
    if (!hero || !base) return;

    var first = String(settings["hero.image"] || base.getAttribute("src") || "");
    var urls = (first ? [first] : []).concat(splitLines(settings["hero.gallery"]));
    if (urls.length < 2) return;

    // "anchor" walks along so the slides land in the admin's order rather
    // than reversed.
    var anchor = base;
    var slides = urls.map(function (url, index) {
      var img = index === 0 ? base : base.cloneNode(false);
      img.src = url;
      img.classList.add("hero__bg--slide");
      img.classList.toggle("is-active", index === 0);

      if (index > 0) {
        img.removeAttribute("fetchpriority");
        img.setAttribute("loading", "lazy");
        anchor.parentNode.insertBefore(img, anchor.nextSibling);
        anchor = img;
      }
      return img;
    });

    hero.classList.add("hero--slideshow");

    // Dots: an affordance on the phone, where the banner is nothing but the
    // photos. They are hidden on desktop, which still carries the copy.
    var dotBar = document.createElement("div");
    dotBar.className = "hero__dots";
    var dots = slides.map(function (slide, index) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "hero__dot" + (index === 0 ? " is-active" : "");
      dot.setAttribute("aria-label", "Image " + (index + 1));
      dotBar.appendChild(dot);
      return dot;
    });
    // A sibling, not a child: the banner clips its contents, so dots inside it
    // could never sit under the frame.
    hero.parentNode.insertBefore(dotBar, hero.nextSibling);

    var current = 0;
    var timer = null;

    function show(next) {
      slides[current].classList.remove("is-active");
      dots[current].classList.remove("is-active");
      current = (next + slides.length) % slides.length;
      slides[current].classList.add("is-active");
      dots[current].classList.add("is-active");
    }

    function start() {
      timer = window.setInterval(function () {
        show(current + 1);
      }, HERO_SLIDE_MS);
    }

    dots.forEach(function (dot, index) {
      dot.addEventListener("click", function () {
        window.clearInterval(timer);
        show(index);
        start(); // a tap re-arms the clock, so the chosen slide gets its turn
        heroSlideshow.timer = timer;
      });
    });

    start();

    // Remembered so a second render can clean all of this up.
    heroSlideshow = {
      hero: hero,
      base: base,
      dotBar: dotBar,
      clones: slides.slice(1),
      timer: timer,
    };
  }

  function renderSettings(settings) {
    if (!settings) return;

    UI.applyTheme(settings);

    // The [data-text] / [data-image] binder lives in ui.js so about.html gets
    // the same admin-edited copy without this controller.
    UI.applyContent(settings);

    mountHeroSlideshow(settings);

    UI.qsa("[data-section]").forEach(function (el) {
      var name = el.getAttribute("data-section");
      el.setAttribute("data-style", safeStyle(settings[name + ".style"]));
    });

    UI.setText("[data-temple-address]", settings["temple.address"]);

    // Temple name + every contact link on the page, header and footer included.
    UI.applyContactSettings(settings);

    // Keep the checkout page in sync without a second round trip.
    try {
      window.sessionStorage.setItem(
        "temple-settings",
        JSON.stringify(settings)
      );
    } catch (err) {
      /* private mode - checkout will fetch settings itself */
    }
  }

  function loadSettings() {
    return API.getSettings()
      .then(renderSettings)
      .catch(function (err) {
        // The page still works with the markup defaults; surface it quietly.
        console.error("Settings failed to load:", err.message);
      });
  }

  /* --- Products --------------------------------------------------------- */

  function skeletonMarkup(count) {
    var block =
      '<div class="skeleton-card">' +
      '<div class="skeleton-card__media"></div>' +
      '<div class="skeleton-card__body">' +
      '<div class="skeleton-line"></div>' +
      '<div class="skeleton-line"></div>' +
      '<div class="skeleton-line skeleton-line--short"></div>' +
      "</div></div>";
    return new Array(count + 1).join(block);
  }

  /**
   * The Description column holds the kit contents, one item per line.
   * A single-line description still renders fine as a one-item list.
   */
  function contentsMarkup(description) {
    var items = String(description || "")
      .split(/\r?\n/)
      .map(function (line) {
        return line.trim();
      })
      .filter(Boolean);

    if (!items.length) return "";

    return (
      '<p class="product-card__includes">Includes</p>' +
      '<ul class="product-card__list">' +
      items
        .map(function (item) {
          return "<li>" + UI.escapeHtml(item) + "</li>";
        })
        .join("") +
      "</ul>"
    );
  }

  /**
   * The media box. With more than one image it becomes a swipeable carousel
   * with dots; with one it stays exactly the plain image it always was.
   * Products saved before the Gallery column existed have no "images".
   */
  function mediaMarkup(product) {
    var images = (product.images && product.images.length
      ? product.images
      : product.image
      ? [product.image]
      : []
    ).filter(Boolean);

    if (!images.length) return '<div class="product-card__media"></div>';

    var slides = images
      .map(function (url, slide) {
        return (
          '<img class="carousel__slide" src="' +
          UI.escapeHtml(url) +
          '" alt="' +
          UI.escapeHtml(product.name) +
          '" ' +
          (slide === 0 ? "" : 'loading="lazy" ') +
          'decoding="async">'
        );
      })
      .join("");

    if (images.length === 1) {
      return '<div class="product-card__media">' + slides + "</div>";
    }

    var dots = images
      .map(function (url, slide) {
        return (
          '<button class="carousel__dot' +
          (slide === 0 ? " is-active" : "") +
          '" type="button" data-carousel-dot="' +
          slide +
          '" aria-label="Image ' +
          (slide + 1) +
          '"></button>'
        );
      })
      .join("");

    return (
      '<div class="product-card__media product-card__media--carousel">' +
      '<div class="carousel" data-carousel>' +
      slides +
      "</div>" +
      '<div class="carousel__dots" data-carousel-dots>' +
      dots +
      "</div></div>"
    );
  }

  function productCard(product, index) {

    var tagline = product.tagline
      ? '<p class="product-card__tagline">' +
        UI.escapeHtml(product.tagline) +
        "</p>"
      : "";

    var id = UI.escapeHtml(product.id);

    return (
      '<article class="product-card reveal">' +
      '<p class="product-card__combo">Combo ' +
      (index + 1) +
      "</p>" +
      mediaMarkup(product) +
      '<div class="product-card__body">' +
      '<h3 class="product-card__name">' +
      UI.escapeHtml(product.name) +
      "</h3>" +
      tagline +
      contentsMarkup(product.description) +
      '<p class="product-card__price">' +
      UI.money(product.price) +
      " <span>/ Combo</span></p>" +
      '<div class="product-card__buy">' +
      '<div class="qty">' +
      '<button class="qty__btn" type="button" aria-label="Decrease quantity" ' +
      'data-card-qty-down="' +
      id +
      '">&minus;</button>' +
      '<span class="qty__value" data-card-qty="' +
      id +
      '">1</span>' +
      '<button class="qty__btn" type="button" aria-label="Increase quantity" ' +
      'data-card-qty-up="' +
      id +
      '">+</button>' +
      "</div>" +
      '<button class="btn btn--primary btn--block" type="button" ' +
      'data-add-to-cart="' +
      id +
      '"><span aria-hidden="true">&#128722;</span> Add to Cart</button>' +
      "</div>" +
      "</div></article>"
    );
  }

  function renderProducts(products) {
    var grid = UI.qs("[data-product-grid]");
    if (!grid) return;

    var active = (products || []).filter(function (product) {
      return product.active !== false;
    });

    if (!active.length) {
      grid.innerHTML =
        '<div class="error-state">No Seva Hampers are available right now. ' +
        "Please check back soon.</div>";
      return;
    }

    productIndex = {};
    active.forEach(function (product) {
      productIndex[product.id] = product;
    });

    grid.innerHTML = active.map(productCard).join("");
    UI.revealOnScroll(grid);
    mountCarousels(grid);
  }

  /* --- Product carousel -------------------------------------------------- */

  /** The stepper node for a product id (ids are sheet values, so no selector
      escaping games - compare the attribute directly). */
  function qtyNode(id) {
    var nodes = UI.qsa("[data-card-qty]");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute("data-card-qty") === id) return nodes[i];
    }
    return null;
  }

  function cardQty(id) {
    var node = qtyNode(id);
    var qty = node ? parseInt(node.textContent, 10) : 1;
    return isFinite(qty) && qty > 0 ? qty : 1;
  }

  function setCardQty(id, next) {
    var node = qtyNode(id);
    if (node) node.textContent = String(Math.max(1, next));
  }

  /**
   * Scrolling is CSS (scroll-snap), so this only keeps the dots in step with
   * the swipe and lets a dot jump to its slide.
   */
  function mountCarousels(scope) {
    UI.qsa("[data-carousel]", scope).forEach(function (track) {
      var dots = UI.qsa("[data-carousel-dot]", track.parentNode);
      if (!dots.length) return;

      // Scroll events are already throttled to frames by the browser, and a
      // requestAnimationFrame wrapper would simply never fire in a background
      // tab - so toggle the dots straight away.
      track.addEventListener("scroll", function () {
        var index = Math.round(track.scrollLeft / track.clientWidth);
        dots.forEach(function (dot, position) {
          dot.classList.toggle("is-active", position === index);
        });
      });

      dots.forEach(function (dot, position) {
        dot.addEventListener("click", function () {
          track.scrollTo({
            left: position * track.clientWidth,
            behavior: "smooth",
          });
        });
      });
    });
  }

  function loadProducts() {
    var grid = UI.qs("[data-product-grid]");
    if (!grid) return Promise.resolve();

    grid.innerHTML = skeletonMarkup(3);

    return API.getProducts()
      .then(renderProducts)
      .catch(function (err) {
        grid.innerHTML =
          '<div class="error-state">We could not load the Seva Hampers. ' +
          UI.escapeHtml(err.message) +
          ' <button class="btn btn--outline" type="button" data-retry-products>' +
          "Try again</button></div>";
      });
  }

  /* --- Cache-first loading ----------------------------------------------- */

  var BOOTSTRAP_KEY = "temple-bootstrap-v1";

  function readCachedContent() {
    try {
      var parsed = JSON.parse(
        window.localStorage.getItem(BOOTSTRAP_KEY) || "null"
      );
      if (parsed && parsed.settings && parsed.products) return parsed;
    } catch (err) {
      /* corrupt or unavailable - just fetch */
    }
    return null;
  }

  function cacheContent(payload) {
    try {
      window.localStorage.setItem(BOOTSTRAP_KEY, JSON.stringify(payload));
    } catch (err) {
      /* private mode or quota - caching is an optimisation, not a requirement */
    }
  }

  function applyContent(payload) {
    if (!payload) return;
    if (payload.settings) renderSettings(payload.settings);
    if (payload.products) renderProducts(payload.products);
  }

  /**
   * Paint from the last known good payload straight away, then revalidate in
   * the background. A returning visitor sees the page at once no matter how
   * slow the backend is; only a first-ever visit waits on the network.
   *
   * If the refresh fails but we painted from cache, stay quiet - the visitor
   * has a working page and does not need to see a backend error.
   */
  function loadContent() {
    var grid = UI.qs("[data-product-grid]");
    var cached = readCachedContent();

    if (cached) {
      applyContent(cached);
    } else if (grid) {
      grid.innerHTML = skeletonMarkup(3);
    }

    return API.getBootstrap()
      .then(function (payload) {
        cacheContent(payload);
        applyContent(payload);
      })
      .catch(function (err) {
        if (cached) {
          console.error("Content refresh failed, showing cached:", err.message);
          return;
        }
        if (grid) {
          grid.innerHTML =
            '<div class="error-state">We could not load the Seva Hampers. ' +
            UI.escapeHtml(err.message) +
            ' <button class="btn btn--outline" type="button" data-retry-products>' +
            "Try again</button></div>";
        }
      });
  }

  /* --- Cart drawer ------------------------------------------------------ */

  function openDrawer() {
    UI.qs("[data-drawer]").classList.add("is-open");
    UI.qs("[data-drawer-overlay]").classList.add("is-open");
    document.body.classList.add("no-scroll");
  }

  function closeDrawer() {
    UI.qs("[data-drawer]").classList.remove("is-open");
    UI.qs("[data-drawer-overlay]").classList.remove("is-open");
    document.body.classList.remove("no-scroll");
  }

  function cartLine(item) {
    var image = item.image
      ? '<img src="' +
        UI.escapeHtml(item.image) +
        '" alt="" loading="lazy" decoding="async">'
      : "";

    return (
      '<div class="cart-line">' +
      '<div class="cart-line__media">' +
      image +
      "</div>" +
      "<div>" +
      '<p class="cart-line__name">' +
      UI.escapeHtml(item.name) +
      "</p>" +
      '<p class="cart-line__price">' +
      UI.money(item.price) +
      "</p>" +
      '<div class="cart-line__row">' +
      '<div class="qty">' +
      '<button class="qty__btn" type="button" aria-label="Decrease quantity" ' +
      'data-qty-down="' +
      UI.escapeHtml(item.id) +
      '">&minus;</button>' +
      '<span class="qty__value">' +
      item.qty +
      "</span>" +
      '<button class="qty__btn" type="button" aria-label="Increase quantity" ' +
      'data-qty-up="' +
      UI.escapeHtml(item.id) +
      '">+</button>' +
      "</div>" +
      '<button class="link-danger" type="button" data-remove="' +
      UI.escapeHtml(item.id) +
      '">Remove</button>' +
      "</div></div></div>"
    );
  }

  function renderDrawer() {
    var body = UI.qs("[data-drawer-body]");
    var foot = UI.qs("[data-drawer-foot]");
    if (!body || !foot) return;

    var items = Cart.items();

    if (!items.length) {
      body.innerHTML =
        '<div class="empty-state">' +
        '<div class="empty-state__icon" aria-hidden="true">&#128722;</div>' +
        "<p>Your Seva basket is empty.</p></div>";
      foot.hidden = true;
      return;
    }

    body.innerHTML = items.map(cartLine).join("");
    foot.hidden = false;

    var count = Cart.count();
    UI.setText(
      "[data-drawer-count]",
      "(" + count + (count === 1 ? " item)" : " items)")
    );
    UI.setText("[data-drawer-subtotal]", UI.money(Cart.subtotal()));
    // No delivery or handling fee is charged, so the total is the subtotal.
    UI.setText("[data-drawer-total]", UI.money(Cart.subtotal()));
  }

  /* --- Events ----------------------------------------------------------- */

  function onDocumentClick(event) {
    var target = event.target.closest(
      "[data-add-to-cart], [data-qty-up], [data-qty-down], [data-remove], " +
        "[data-card-qty-up], [data-card-qty-down], " +
        "[data-open-cart], [data-close-cart], [data-retry-products]"
    );
    if (!target) return;

    if (target.hasAttribute("data-card-qty-up")) {
      var upId = target.getAttribute("data-card-qty-up");
      setCardQty(upId, cardQty(upId) + 1);
      return;
    }

    if (target.hasAttribute("data-card-qty-down")) {
      var downId = target.getAttribute("data-card-qty-down");
      setCardQty(downId, cardQty(downId) - 1);
      return;
    }

    if (target.hasAttribute("data-add-to-cart")) {
      var id = target.getAttribute("data-add-to-cart");
      var product = productIndex[id];
      if (!product) return;

      var qty = cardQty(id);
      Cart.add(product, qty);
      setCardQty(id, 1);
      UI.toast(product.name + " added to your Seva basket.");
      openDrawer();
      return;
    }

    if (target.hasAttribute("data-qty-up")) {
      Cart.increase(target.getAttribute("data-qty-up"));
      return;
    }

    if (target.hasAttribute("data-qty-down")) {
      Cart.decrease(target.getAttribute("data-qty-down"));
      return;
    }

    if (target.hasAttribute("data-remove")) {
      Cart.remove(target.getAttribute("data-remove"));
      return;
    }

    if (target.hasAttribute("data-open-cart")) {
      event.preventDefault();
      openDrawer();
      return;
    }

    if (target.hasAttribute("data-close-cart")) {
      closeDrawer();
      return;
    }

    if (target.hasAttribute("data-retry-products")) {
      loadProducts();
    }
  }

  /* --- Mobile chrome ---------------------------------------------------- */

  /** Light up the matching tab in the mobile bottom bar. */
  function mountBottomNav() {
    var links = UI.qsa("[data-bottom-link]");
    if (!links.length) return;

    function sync() {
      var current = (window.location.hash || "#top").slice(1) || "top";
      links.forEach(function (link) {
        link.classList.toggle(
          "is-active",
          link.getAttribute("data-bottom-link") === current
        );
      });
    }

    window.addEventListener("hashchange", sync);
    sync();
  }

  function init() {
    UI.mountHeader();
    UI.mountFooter();
    UI.revealOnScroll();
    renderDrawer();
    mountBottomNav();

    document.addEventListener("click", onDocumentClick);
    window.addEventListener("cart:change", renderDrawer);
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeDrawer();
    });

    var checkoutBtn = UI.qs("[data-go-checkout]");
    if (checkoutBtn) {
      checkoutBtn.addEventListener("click", function () {
        if (Cart.isEmpty()) {
          UI.toast("Please choose a Seva Hamper first.", "error");
          return;
        }
        window.location.href = "checkout.html";
      });
    }

    if (!API.isConfigured()) {
      UI.toast(
        "Backend not configured yet - set API_BASE in js/api.js.",
        "error"
      );
      return;
    }

    loadContent();
  }

  document.addEventListener("DOMContentLoaded", init);
})(window, document);
