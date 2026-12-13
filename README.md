# SmartBite — Food Delivery & Smart Fitness Platform

SmartBite is a full-stack TypeScript monorepo connecting five roles — **Customer**, **Restaurant Operator**, **Delivery Partner**, **Support**, and **Administrator** — with a personalized **Smart Fitness Monitor** module.

---

## Live Local URLs

- **Backend API**: `http://localhost:5000`
- **Frontend Vite Dev Server**: `http://localhost:5173`
- **Health Check (includes DB check)**: `GET http://localhost:5000/api/health`

---

## Local Setup

### 1. Install Dependencies

From the `smartbite/` workspace root:

```bash
npm install
```

### 2. Configure Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill in values as needed:

```bash
cp backend/.env.example backend/.env
```

#### Core Server & Database
| Variable | Purpose | Notes |
|---|---|---|
| `PORT` | HTTP port for backend server | Default `5000` |
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | Production enforces strict secret & CORS checks |
| `DATABASE_URL` | PostgreSQL connection string | Leave blank or set `USE_PGLITE=true` to use embedded PGlite |
| `DATABASE_URL_TEST` | Dedicated PostgreSQL test database URL | Required when running `npm test` without `USE_PGLITE=true`; must differ from `DATABASE_URL` |
| `USE_PGLITE` | Force embedded PGlite (`true` / `false`) | Uses local storage directory without external Postgres |
| `PGLITE_DATA_DIR` | PGlite storage path | Defaults to `data/pgdata` (`data/pgdata_test` in tests) |

#### Security, JWT & CORS
| Variable | Purpose | Notes |
|---|---|---|
| `JWT_SECRET` | HMAC signing key for access tokens, refresh hashes, and OTP hashes | Required non-default >= 32 chars in production |
| `JWT_EXPIRES_IN` | Access token TTL | Default `7d` (paired with rotating refresh tokens) |
| `CORS_ORIGIN` | Comma-separated allowed browser origins | Required non-wildcard allow-list in production |
| `ALLOW_MOCK_PAYMENTS` | Allow simulated Razorpay signatures/webhooks (`true` / `false`) | Refused at startup outside `development` / `test` |
| `ENABLE_DEV_OTP_ECHO` | Echo OTP codes in response JSON for local testing (`true` / `false`) | Refused at startup outside `development` / `test` |

#### Payments (Razorpay TEST / Live Mode)
| Variable | Purpose | Notes |
|---|---|---|
| `RAZORPAY_KEY_ID` | Razorpay key ID (`rzp_test_...`) | Real non-placeholder key enables live Razorpay order & lookup calls |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret (backend only) | Used for HMAC SHA-256 signature verification & API auth |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook HMAC secret | Required non-default secret in production |

#### Email OTP (SMTP / Nodemailer), Push (FCM) & Maps
| Variable | Purpose | Notes |
|---|---|---|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | SMTP settings for Email OTP | When blank, email OTP falls back cleanly without sending live mail |
| `FCM_SERVER_KEY`, `ENABLE_MOCK_NOTIFICATIONS` | Firebase Cloud Messaging server key & mock flag | Live FCM push activates when `ENABLE_MOCK_NOTIFICATIONS=false` and a non-mock `FCM_SERVER_KEY` is provided |
| `GOOGLE_MAPS_API_KEY` | Google Maps Distance Matrix API key | Falls back cleanly to geospatial Haversine distance & ETA when unset/mock |

#### Pricing & Payout Tuning
`BASE_DELIVERY_FEE`, `PER_KM_DELIVERY_FEE`, `FREE_DELIVERY_THRESHOLD_KM`, `PACKAGING_FEE`, `GST_PERCENT`, `PLATFORM_COMMISSION_PERCENT`, `DELIVERY_BASE_PAYOUT`, `DELIVERY_PER_KM_PAYOUT`.

---

## Database Migrations & Seed Data

```bash
# Run idempotent raw SQL migrations
npm --prefix backend run migrate

# Seed demo accounts, restaurants, menus, coupons, orders, and 14-day fitness personas
npm --prefix backend run seed
```

Schema reference and ER diagram are documented in `docs/database-schema.md`.

### Seeded Development Accounts (`NODE_ENV=development` only)

| Role | Email | Password |
|---|---|---|
| Customer | `rahul@gmail.com` | `Password@123` |
| Customer | `priya@gmail.com` | `Password@123` |
| Restaurant | `spice@smartbite.com` | `Password@123` |
| Delivery Partner | `rajesh@smartbite.com` | `Password@123` |
| Support Specialist | `support@smartbite.com` | `Password@123` |
| Administrator | `admin@smartbite.com` | `Admin@123` |

Fitness test personas (`Password@123`): `karan.gym@smartbite.com`, `pooja.moderate@smartbite.com`, `suresh.low@smartbite.com`, `vikas.intense@smartbite.com`.

---

## Running Development, Builds & Verification Checks

```bash
# Start backend and frontend dev servers
npm run dev:backend
npm run dev:frontend

# Typecheck & Lint (monorepo)
npm run typecheck
npm run lint

# Build frontend & backend
npm run build:frontend
npm run build:backend

# Run full backend test suite on PostgreSQL (uses DATABASE_URL_TEST only)
npm run test:backend

# Run full backend test suite on embedded PGlite (uses data/pgdata_test)
USE_PGLITE=true npm --prefix backend test
```

---

## Production Deployment Checklist

1. Set `NODE_ENV=production`.
2. Provide strong, unique production values for `DATABASE_URL`, `JWT_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `CORS_ORIGIN`. Startup fails fast if secrets are missing or left on defaults.
3. Ensure `ALLOW_MOCK_PAYMENTS` and `ENABLE_DEV_OTP_ECHO` are `false` (or unset). Demo role login and the frontend Demo Role Switcher are automatically disabled in production.
4. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` for Email OTP, and optionally `FCM_SERVER_KEY` (with `ENABLE_MOCK_NOTIFICATIONS=false`) and `GOOGLE_MAPS_API_KEY`.
5. Build both packages (`npm run build:frontend && npm run build:backend`), run `npm --prefix backend run migrate`, and start the backend (`npm --prefix backend start`) which serves both `/api/*` routes and the built `frontend/dist` static bundle on `PORT`.
