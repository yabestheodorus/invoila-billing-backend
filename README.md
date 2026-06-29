# Invoila — Backend

NestJS API for **Invoila**, a real-time invoice & payment platform for Indonesian SMEs.
Owns the data model, auth enforcement, invoice lifecycle, and payment processing, and
returns ready-to-render view models to the Next.js frontend.

> Pairs with the Invoila frontend (Next.js). Each merchant connects their **own**
> Midtrans account; payments settle directly to them, not through a shared escrow.

## Tech stack

| Layer        | Choice                                       |
| ------------ | -------------------------------------------- |
| Framework    | NestJS 11                                    |
| Language     | TypeScript (strict)                          |
| Database     | PostgreSQL via Prisma 7 (`@prisma/adapter-pg`) |
| Auth         | Supabase JWT (validated per request)         |
| Payments     | Midtrans Snap (per-merchant credentials)     |
| Email        | Resend (send + delivery/open webhooks)       |
| Validation   | Zod                                          |
| Package mgr  | npm                                          |

## Getting started

```bash
npm install                 # runs `prisma generate` on postinstall
# create .env with the variables below
npx prisma db push          # sync schema to the database
npm run start:dev           # http://localhost:3001
```

### Environment variables (`.env`)

| Variable                 | Purpose                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `PORT`                   | API port (default 3001)                                    |
| `FRONTEND_URL`           | Allowed CORS origin (the Next.js app)                      |
| `PUBLIC_APP_URL`         | Public base URL for customer-facing pay/finish links       |
| `SUPABASE_URL`           | Supabase project URL (JWT validation)                      |
| `SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key                                 |
| `DATABASE_URL`           | Postgres connection (pooled)                               |
| `DIRECT_URL`             | Direct Postgres connection (migrations / `db push`)        |
| `ENCRYPTION_KEY`         | 32-byte base64 key for AES-256-GCM (encrypts Midtrans keys); boot fails if missing/wrong length |
| `RESEND_API_KEY`         | Resend API key (outbound email)                            |
| `MAIL_FROM`              | Default From address                                       |
| `RESEND_WEBHOOK_SECRET`  | Svix secret to verify Resend webhook signatures            |

Generate an encryption key with `openssl rand -base64 32`.

## Scripts

| Command               | Description                  |
| --------------------- | ---------------------------- |
| `npm run start:dev`   | Watch mode                   |
| `npm run build`       | Compile to `dist/`           |
| `npm run start:prod`  | Run the compiled build       |
| `npm run lint`        | ESLint (auto-fix)            |
| `npm test`            | Unit tests (Jest)            |

## Modules

| Module             | Responsibility                                                   |
| ------------------ | --------------------------------------------------------------- |
| `invoice`          | Create/list/detail, server-generated invoice numbers, pay links |
| `payment`          | Midtrans notification webhook → record payment, mark paid       |
| `midtrans-account` | Per-user Midtrans credentials (server key encrypted at rest)    |
| `billing-schedule` | Recurring / installment / deposit-balance schedules             |
| `customer`         | Customer master data                                            |
| `business-profile` | Business profile + invoice numbering config                     |
| `activity`         | Invoice activity feed                                           |
| `dashboard`        | Aggregated dashboard metrics                                    |
| `email`            | Resend delivery/open webhook → activity                         |
| `common`           | `PrismaService`, `MidtransService`, `CryptoService`, guards     |

## API surface (representative)

Auth'd routes require a Supabase JWT (`Authorization: Bearer …`); `@Public()` routes
bypass the global guard.

```
POST   /invoices                       create invoice
GET    /invoices                       list (view models)
GET    /invoices/:id                   detail (view model)
POST   /invoices/:id/send-email        email the invoice to the customer
GET    /invoices/pay/:token            public — invoice behind a pay link
POST   /invoices/pay/:token/payment-link   public — create a Snap payment link
POST   /payments/notification          public — Midtrans webhook
POST   /payments/email-notification    public — Resend webhook (raw body)
GET    /midtrans-account               masked credential status
POST   /midtrans-account               upsert (validated against Midtrans)
GET    /dashboard                      dashboard metrics
GET    /activities                     activity feed
GET    /customers, POST /customers     customer master
GET    /business-profile, POST /business-profile
```

## Notes

- **View models, not raw rows.** Each module maps Prisma rows to a view shape the
  frontend renders directly (BigInt/Decimal → numbers, dates → ISO, derived `status`).
- **Payments are per-merchant.** The server key is encrypted with `CryptoService`
  (AES-256-GCM); credentials are validated against Midtrans on save. The notification
  webhook resolves the invoice owner first, then verifies the signature with that
  owner's key. See `../context/architecture.md` → Payments — Midtrans.
- **Webhooks use the raw request body** (`rawBody: true` in `main.ts`) so Svix/Midtrans
  signatures verify over the exact received bytes.
- **Money** is stored as integer minor units (BigInt) and serialized as strings.
