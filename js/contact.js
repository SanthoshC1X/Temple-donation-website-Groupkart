/* ==========================================================================
   contact.js - Contact page: load settings and handle form submission
   ========================================================================== */

(function (window, document) {
  "use strict";

  var UI = window.UI;
  var API = window.API;

  /* --- Load contact information ----------------------------------------- */

  function renderContactInfo(settings) {
    if (!settings) return;

    // Apply theme and branding
    UI.applyTheme(settings);
    UI.applyContent(settings);

    // Update contact details
    var emailLink = UI.qs("[data-contact-email]");
    if (emailLink && settings["contact.email"]) {
      emailLink.textContent = settings["contact.email"];
      emailLink.href = "mailto:" + settings["contact.email"];
    }

    var phoneLink = UI.qs("[data-contact-phone]");
    if (phoneLink && settings["contact.phone"]) {
      phoneLink.textContent = settings["contact.phone"];
      // Clean phone number for tel: link
      var cleanPhone = settings["contact.phone"].replace(/[^\d+]/g, "");
      phoneLink.href = "tel:" + cleanPhone;
    }

    UI.setText("[data-temple-address]", settings["temple.address"] || "");
    UI.setText("[data-temple-timings]", settings["temple.timings"] || "Mon – Sun: 8:00 AM – 8:00 PM");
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
      renderContactInfo(cached);
      return Promise.resolve(cached);
    }

    return API.getSettings()
      .then(function (settings) {
        renderContactInfo(settings);
        try {
          window.sessionStorage.setItem(
            "temple-settings",
            JSON.stringify(settings)
          );
        } catch (err) {
          /* storage failed, not critical */
        }
        return settings;
      })
      .catch(function (err) {
        console.error("Settings failed to load:", err.message);
        return null;
      });
  }

  /* --- Form validation -------------------------------------------------- */

  var FIELDS = ["contact-name", "contact-email", "contact-message"];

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

      if (id === "contact-email") {
        bad = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
      }

      setFieldError(id, bad);
      if (bad) valid = false;
    });

    return valid;
  }

  /* --- Form submission -------------------------------------------------- */

  function showAlert(message, isError) {
    var alert = UI.qs("[data-form-alert]");
    if (!alert) return;
    alert.textContent = message;
    alert.classList.toggle("is-visible", Boolean(message));
    alert.classList.toggle("form-alert--error", isError);
    alert.classList.toggle("form-alert--success", !isError);
  }

  function onSubmit(event) {
    event.preventDefault();
    showAlert("", false);

    if (!validate()) {
      UI.toast("Please complete all required fields.", "error");
      return;
    }

    var button = event.target.querySelector('button[type="submit"]');
    UI.setBusy(button, true, "Sending...");

    var formData = {
      name: fieldValue("contact-name"),
      email: fieldValue("contact-email"),
      message: fieldValue("contact-message"),
    };

    // Simulate form submission (replace with actual API call when backend is ready)
    setTimeout(function () {
      UI.setBusy(button, false);

      // For now, show success message
      // TODO: Implement actual form submission to backend
      // API.post('contact/send', formData)
      //   .then(function(response) {
      //     showAlert('Thank you! Your message has been sent successfully.', false);
      //     document.getElementById('contact-form').reset();
      //     UI.toast('Message sent successfully!', 'success');
      //   })
      //   .catch(function(err) {
      //     showAlert('Failed to send message: ' + err.message, true);
      //   });

      showAlert(
        "Thank you for reaching out! We'll get back to you soon.",
        false
      );
      UI.toast("Message sent successfully!", "success");

      // Reset form
      var form = UI.qs("[data-contact-form]");
      if (form) form.reset();

      // Clear any validation errors
      FIELDS.forEach(function (id) {
        setFieldError(id, false);
      });
    }, 1000);
  }

  /* --- Init ------------------------------------------------------------- */

  function init() {
    UI.mountHeader();
    UI.mountFooter();
    loadSettings();

    var form = UI.qs("[data-contact-form]");
    if (form) form.addEventListener("submit", onSubmit);

    FIELDS.forEach(function (id) {
      var input = document.getElementById(id);
      if (input) input.addEventListener("blur", validate);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})(window, document);
