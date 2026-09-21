# 🍽️ SmartBite — Food Delivery Marketplace

SmartBite is a food-delivery marketplace connecting four primary roles: **Customer**, **Restaurant Operator**, **Delivery Partner**, and **Administrator**. Built with server-side authority over pricing and state, transactional integrity in PostgreSQL, and an India-first market focus (₹ currency, UPI/cards/COD, GST).

---

## 🚀 Live Local Endpoints

- **Full-Stack Application**: [http://localhost:5000](http://localhost:5000)
- **Vite Development Server (HMR)**: [http://localhost:5173](http://localhost:5173)
- **API Health Check**: [http://localhost:5000/api/health](http://localhost:5000/api/health)

---

## 👥 Demo Accounts (1-Click Switcher Available in App)

| Role | Email | Password | Description |
|---|---|---|---|
| **Customer** | `rahul@gmail.com` | `Password@123` | Discover restaurants, single-restaurant cart, checkout, live telemetry, reviews |
| **Restaurant** | `spice@smartbite.com` | `Password@123` | Spice Junction owner, live kitchen queue, menu management, toggle online/offline |
| **Delivery Rider** | `rajesh@smartbite.com` | `Password@123` | Verified partner, available order feed, GPS navigation, earnings |
| **Administrator** | `admin@smartbite.com` | `Admin@123` | Marketplace KPIs, storefront approval, rider verification, dispute refunds, audit trail |

---

## 🏗️ Architecture & Non-Negotiable Business Rules

1. **Server-Side Pricing Authority**: The backend is the sole source of truth for line items, packaging fees (₹20), distance-based delivery fees (₹30 base + ₹10/km after 3km), GST (5%), coupon discounts, and order totals. The frontend never computes prices.
2. **Single-Restaurant Cart**: Adding items from a second restaurant prompts a replace-or-keep modal (`409 Conflict`), never a silent merge.
3. **Orderability Enforcement**: Verified in query layer (`is_approved = true`, `is_online = true`, `is_open = true`, and distance $\le$ delivery radius).
4. **Order Immutability**: Line items store immutable price, name, and veg/non-veg snapshots. Later menu edits never alter past orders.
5. **State Machine Transitions**: `PLACED` $\rightarrow$ `CONFIRMED` $\rightarrow$ `PREPARING` $\rightarrow$ `READY_FOR_PICKUP` $\rightarrow$ `PICKED_UP` $\rightarrow$ `OUT_FOR_DELIVERY` $\rightarrow$ `DELIVERED`, with exception states `CANCELLED`, `REFUND_INITIATED`, `REFUNDED`.
6. **Payment & Webhook Idempotency**: Signature-verified Razorpay integration with idempotent order confirmation and automated refund lifecycle.
7. **Role-Based Server Authorization**: Strict JWT role guards block unauthorized access across customer, restaurant, rider, and admin routes.
8. **Atomic Coupon Redemption**: Concurrency-safe coupon validation and increment preventing over-redemption.
9. **Compliance Audit Trail (Rule 9)**: Every admin approval, moderation action, and refund is recorded in immutable `audit_events`.

---

## 🧪 Running Automated Tests

Run the backend unit, state machine, and integration test suite:

```bash
npm --prefix backend test
```

Test coverage includes:
- Pricing engine & fee calculations (GST, discounts, distance)
- Order status state machine allowed & prohibited transitions
- Role-based security guards (Customer blocked from Admin/Partner endpoints)
- Single-restaurant cart conflict handling
- Order creation & atomic coupon consumption
- Razorpay payment verification
- Admin governance & marketplace analytics

---

## 📦 Tech Stack

- **Frontend**: React 18, TypeScript, Tailwind CSS, Lucide Icons, Vite
- **Backend**: Node.js, Express.js, TypeScript, Zod, JWT, bcryptjs
- **Database**: PostgreSQL (with Dual Support: standard `pg.Pool` or embedded `PGlite` zero-config engine)
- **Payments**: Razorpay (Webhooks, HMAC signatures, COD)
- **Telemetry**: Geospatial Haversine distance, serviceability checks, simulated live vehicle tracking
