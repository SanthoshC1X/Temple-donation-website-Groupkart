# 🛕 Temple Donation Platform

A modern temple donation platform that enables devotees worldwide to sponsor **Temple Seva Hampers** online. Donations are managed through a lightweight admin panel, securely processed using Stripe, and stored in Google Sheets via Google Apps Script.

---

## ✨ Features

### 🌐 Public Website
- Beautiful responsive landing page
- Temple information and mission
- Seva Hamper catalog
- Shopping cart
- Secure Stripe Checkout
- Order confirmation page
- Mobile-first responsive design

### 🔐 Admin Panel
- Secure authentication
- Dashboard with revenue & order statistics
- Product management (CRUD)
- Order management
- Website content management
- Theme customization
- Image uploads
- Layout customization

---

# 🏗 Tech Stack

| Layer | Technology |
|--------|------------|
| Frontend | HTML5, CSS3, Vanilla JavaScript (ES6) |
| Backend | Google Apps Script |
| Database | Google Sheets |
| Payments | Stripe Payment Element |
| Hosting | Netlify / Cloudflare Pages / Firebase Hosting |

---

# 📁 Project Structure

```
temple-donation/
│
├── index.html
├── checkout.html
├── success.html
├── privacy.html
│
├── css/
│   ├── style.css
│   └── responsive.css
│
├── js/
│   ├── api.js
│   ├── app.js
│   ├── cart.js
│   ├── checkout.js
│   └── ui.js
│
├── images/
├── assets/
│
├── apps-script/
│   └── Code.gs
│
└── admin/
    ├── dashboard.html
    ├── products.html
    ├── orders.html
    ├── settings.html
    ├── css/
    └── js/
```

---

# 🚀 Getting Started

## 1. Clone Repository

```bash
git clone https://github.com/yourusername/temple-donation-platform.git

cd temple-donation-platform
```

---

## 2. Configure Google Sheets

Create a Google Spreadsheet and copy its Spreadsheet ID.

---

## 3. Deploy Google Apps Script

- Open **Extensions → Apps Script**
- Paste the backend code
- Add the required Script Properties:
  - Spreadsheet ID
  - Stripe Secret Key
  - Admin Password
- Deploy as a Web App

---

## 4. Configure Frontend

Update the configuration inside:

```
js/api.js
admin/js/api.js
```

Add:

- API URL
- Stripe Publishable Key

---

## 5. Run Locally

```bash
python -m http.server 8000
```

Open:

```
http://localhost:8000
```

Admin:

```
http://localhost:8000/admin
```

---

# 💳 Payment Flow

1. User selects Seva Hampers
2. Cart is created locally
3. Checkout requests Payment Intent
4. Stripe securely processes payment
5. Order is stored in Google Sheets
6. User receives confirmation page

---

# 📱 Responsive Design

Optimized for:

- Desktop
- Tablet
- Mobile
- Touch devices

---

# 🎨 Website Customization

The admin panel allows updating:

- Hero Section
- About Section
- Products
- Contact Information
- Theme Colors
- Layout Styles
- Images
- Website Content

No code changes required.

---

# 🔒 Security

- Stripe Secret Key stored only on the backend
- Server-side payment verification
- Secure admin authentication
- Server-side price validation
- HTML escaping for user content

---

# 📦 Future Improvements

- Email notifications
- Stripe Webhooks
- Inventory management
- Multi-language support
- Analytics Dashboard
- Donation history
- User accounts
- Multiple temples support

---

# 🤝 Contributing

Contributions are welcome.

1. Fork the repository
2. Create a feature branch

```bash
git checkout -b feature/new-feature
```

3. Commit your changes

```bash
git commit -m "Add new feature"
```

4. Push the branch

```bash
git push origin feature/new-feature
```

5. Open a Pull Request

---

# 📄 License

This project is licensed under the MIT License.

---

# ❤️ Built With

- HTML5
- CSS3
- JavaScript
- Google Apps Script
- Google Sheets
- Stripe

---

## ⭐ Support

If you find this project useful, consider giving it a **Star ⭐** on GitHub.
