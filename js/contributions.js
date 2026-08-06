/* ==========================================================================
   contributions.js - My Contributions page: view donation history
   ========================================================================== */

(function (window, document) {
  "use strict";

  var UI = window.UI;
  var API = window.API;

  /* --- Retrieve user email ---------------------------------------------- */

  function getUserEmail() {
    // Try to get email from session storage (last order)
    try {
      var lastOrder = JSON.parse(
        window.sessionStorage.getItem("temple-last-order") || "null"
      );
      if (lastOrder && lastOrder.email) {
        return lastOrder.email;
      }
    } catch (err) {
      console.warn("Could not retrieve email from session:", err);
    }

    // Try to get email from URL parameter
    var params = new URLSearchParams(window.location.search);
    return params.get("email") || null;
  }

  /* --- Render contributions --------------------------------------------- */

  function renderContribution(order) {
    var date = new Date(order.date || order.timestamp);
    var formattedDate = date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

    var itemsHtml = (order.items || [])
      .map(function (item) {
        var image = item.image
          ? '<img src="' +
            UI.escapeHtml(item.image) +
            '" alt="" loading="lazy" decoding="async">'
          : "";

        return (
          '<div class="contribution-item">' +
          '<div class="contribution-item__media">' +
          image +
          "</div>" +
          '<div class="contribution-item__details">' +
          '<p class="contribution-item__name">' +
          UI.escapeHtml(item.name) +
          "</p>" +
          '<p class="contribution-item__qty">Quantity: ' +
          item.qty +
          " × " +
          UI.money(item.price) +
          "</p>" +
          "</div>" +
          '<div class="contribution-item__amount">' +
          UI.money(item.price * item.qty) +
          "</div>" +
          "</div>"
        );
      })
      .join("");

    return (
      '<div class="contribution-card panel">' +
      '<div class="contribution-card__header">' +
      '<div>' +
      '<h3 class="contribution-card__title">Order #' +
      UI.escapeHtml(order.orderId || "N/A") +
      "</h3>" +
      '<p class="contribution-card__date">' +
      '<span aria-hidden="true">&#128197;</span> ' +
      formattedDate +
      "</p>" +
      "</div>" +
      '<div class="contribution-card__status">' +
      '<span class="status-badge status-badge--' +
      (order.paymentStatus === "Paid" ? "success" : "pending") +
      '">' +
      UI.escapeHtml(order.paymentStatus || "Pending") +
      "</span>" +
      "</div>" +
      "</div>" +
      '<div class="contribution-card__items">' +
      itemsHtml +
      "</div>" +
      '<div class="contribution-card__footer">' +
      '<div class="contribution-total">' +
      "<span>Total Amount:</span>" +
      '<span class="contribution-total__amount">' +
      UI.money(order.amount || 0) +
      "</span>" +
      "</div>" +
      "</div>" +
      "</div>"
    );
  }

  function renderContributions(orders) {
    var list = UI.qs("[data-contributions-list]");
    var emptyState = UI.qs("[data-empty-state]");
    var summaryCard = UI.qs("[data-summary-card]");

    if (!list) return;

    if (!orders || orders.length === 0) {
      list.innerHTML = "";
      if (emptyState) emptyState.hidden = false;
      if (summaryCard) summaryCard.hidden = true;
      return;
    }

    // Sort by date descending (newest first)
    orders.sort(function (a, b) {
      var dateA = new Date(a.date || a.timestamp);
      var dateB = new Date(b.date || b.timestamp);
      return dateB - dateA;
    });

    list.innerHTML = orders.map(renderContribution).join("");
    if (emptyState) emptyState.hidden = true;
    if (summaryCard) summaryCard.hidden = false;

    // Calculate summary stats
    var totalDonations = orders.length;
    var totalAmount = orders.reduce(function (sum, order) {
      return sum + (order.amount || 0);
    }, 0);

    UI.setText("[data-total-donations]", totalDonations);
    UI.setText("[data-total-amount]", UI.money(totalAmount));
  }

  /* --- Load contributions ----------------------------------------------- */

  function loadContributions(email) {
    var loadingState = UI.qs("[data-loading-state]");
    var errorState = UI.qs("[data-error-state]");

    if (loadingState) loadingState.hidden = false;
    if (errorState) errorState.hidden = true;

    // Since API doesn't have a getOrders endpoint yet, we'll show the most
    // recent order from session storage as a demonstration
    try {
      var lastOrder = JSON.parse(
        window.sessionStorage.getItem("temple-last-order") || "null"
      );

      // For demo purposes, create a mock order from last order
      if (lastOrder && lastOrder.orderId) {
        // Try to retrieve order details from session storage
        var orderDetails = JSON.parse(
          window.sessionStorage.getItem("temple-order-" + lastOrder.orderId) ||
            "null"
        );

        var mockOrders = [];
        if (orderDetails) {
          mockOrders.push(orderDetails);
        } else {
          // Create basic order from available data
          mockOrders.push({
            orderId: lastOrder.orderId,
            date: new Date().toISOString(),
            amount: lastOrder.amount || 0,
            paymentStatus: "Paid",
            items: [],
            customerEmail: lastOrder.email,
          });
        }

        setTimeout(function () {
          if (loadingState) loadingState.hidden = true;
          renderContributions(mockOrders);
        }, 500);
        return;
      }
    } catch (err) {
      console.warn("Error loading orders from session:", err);
    }

    // If no session data, show empty state
    setTimeout(function () {
      if (loadingState) loadingState.hidden = true;
      renderContributions([]);
    }, 500);

    // TODO: When backend API is ready, replace above with:
    // API.get('orders', { email: email })
    //   .then(function(orders) {
    //     if (loadingState) loadingState.hidden = true;
    //     renderContributions(orders);
    //   })
    //   .catch(function(err) {
    //     if (loadingState) loadingState.hidden = true;
    //     if (errorState) errorState.hidden = false;
    //     console.error('Failed to load contributions:', err);
    //   });
  }

  /* --- Load by email input ---------------------------------------------- */

  window.loadContributionsByEmail = function () {
    var input = document.getElementById("user-email");
    if (!input) return;

    var email = input.value.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      UI.toast("Please enter a valid email address.", "error");
      return;
    }

    // Update URL with email parameter
    var url = new URL(window.location);
    url.searchParams.set("email", email);
    window.history.pushState({}, "", url);

    loadContributions(email);
  };

  /* --- Init ------------------------------------------------------------- */

  function init() {
    UI.mountHeader();
    UI.mountFooter();

    var email = getUserEmail();

    if (!email) {
      var loadingState = UI.qs("[data-loading-state]");
      var errorState = UI.qs("[data-error-state]");
      if (loadingState) loadingState.hidden = true;
      if (errorState) errorState.hidden = false;
      return;
    }

    loadContributions(email);

    // Add enter key support for email input
    var emailInput = document.getElementById("user-email");
    if (emailInput) {
      emailInput.addEventListener("keypress", function (e) {
        if (e.key === "Enter") {
          window.loadContributionsByEmail();
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})(window, document);
