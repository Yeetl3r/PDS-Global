# PDS-Global

[![CI](https://github.com/Yeetl3r/PDS-Global/actions/workflows/ci.yml/badge.svg)](https://github.com/Yeetl3r/PDS-Global/actions/workflows/ci.yml)

Backend and database layer of a loan-aggregator website for PDS Global Financial Services Pvt. Ltd. (Chennai). Visitors fill one of five enquiry forms; the server validates, persists the lead with consent provenance, and hands the visitor to a human advisor over WhatsApp. Built by a three-person team during a full-stack internship.

It is a lead-capture system. It does not approve loans, route to banks, pull bureau data, verify KYC or take payments.

![Home page](docs/screenshots/home-hero.png)

## Lead pipeline

```mermaid
flowchart TB
    F["Form (react-hook-form + Zod)"] -->|"POST /api/leads/[type]"| R["Route handler"]
    R --> H{"Honeypot filled?"}
    H -- yes --> X["Fake success, nothing stored"]
    H -- no --> T["Turnstile check (only if secret set)"]
    T --> L1["Rate limit per hashed IP: 8 per 10 min"]
    L1 --> V["Zod re-validation (same schemas as client)"]
    V --> L2["Rate limit per hashed mobile: 5 per hour"]
    L2 --> P[("PostgreSQL via Prisma: Lead row, refCode, consent version and timestamp")]
    P --> W["Response: refCode + WhatsApp URL"]
    P -.->|"after response"| N["Email (Resend or SMTP) and optional webhook"]
```

## Data model (`prisma/schema.prisma`)

- `Lead`: `refCode` (unique), `type` enum (`quick_apply`, `personal_loan`, `credit_score`, `partner`, `contact`), `payload` JSONB holding the validated form, `status` enum (`new`, `contacted`, `in_progress`, `closed`, `spam`), UTM attribution columns, `ipHash`, `userAgent`, `consentGiven`, `consentTextVersion`, `consentTimestamp`. Indexed on `(type, createdAt)`, `(ipHash, createdAt)` and `(status, createdAt)`.
- `GrievanceTicket`: separate table for grievance and consent-revocation intake (`GR-` codes), served by `POST /api/grievance`.
- One migration, `prisma/migrations/0001_init`. The client uses the `pg` driver adapter and is cached on `globalThis` across all environments (production and development) to reuse a single connection pool.

## Validation and form handling (`lib/schemas.ts`)

The same Zod schemas run in the browser and in the route handler.

| Field | Rule |
|---|---|
| Mobile | `^[6-9]\d{9}$` |
| PAN | `^[A-Z]{5}[0-9]{4}[A-Z]$`, upper-cased |
| Pincode | `^[1-9][0-9]{5}$` |
| Date of birth | `DD/MM/YYYY`, must be a real calendar date, age 21 to 55 |
| Loan amount / tenure / income | 50,000 to 5,000,000; 12 to 72 months; at least 20,000 per month |
| Consent | `z.literal(true)` on the personal-loan and credit-score forms |

Reference codes (`ML-`, `CS-`, `PT-`, `CT-`, `GR-` plus six digits from `crypto.randomInt`) and the WhatsApp URL are generated on the server; client-supplied values are ignored.

## EMI calculation (`components/EmiCalculator.tsx`)

`EMI = P * r * (1+r)^n / ((1+r)^n - 1)` with `r = annual rate / 1200`. Inputs are clamped (amount 50,000 to 10,00,000; rate 1 to 30%; 3 to 60 months), zero interest falls back to `P / n`, and a non-finite result falls back to `P / n`. The page shows estimates only.

## Privacy and abuse controls

- Client IPs are stored only as a truncated salted SHA-256 (`lib/hash.ts`). In production, `IP_HASH_SALT` is required (unset or placeholder values fail closed); non-production falls back to a development salt.
- Client IP extraction (`lib/request.ts`) prefers platform/proxy headers (`cf-connecting-ip`, `x-real-ip`) and falls back to the rightmost `x-forwarded-for` entry rather than a client-spoofable leftmost value. Both `/api/leads/[type]` and `/api/grievance` enforce per-IP and per-mobile rate limits and Turnstile verification when `TURNSTILE_SECRET_KEY` is configured.
- PAN and mobile numbers are masked in server logs.
- Rate limiting uses Upstash Redis REST when configured and an in-memory window otherwise. Both paths fail open, so a limiter outage does not block borrowers.
- Notification delivery runs after the response, so a mail outage cannot break the success state.
- Known gaps: PAN and date of birth are stored in the JSONB `payload` without field-level encryption, lead emails contain the full submitted fields, and Turnstile verification fails open on network errors.
- `.env*` is git-ignored except `.env.example`; the repository history contains only a placeholder local `DATABASE_URL`.

## Stack

Next.js 15 (App Router, React 19), TypeScript, Tailwind CSS 4, React Hook Form with Zod 4, PostgreSQL with Prisma 7, Resend or Nodemailer for mail.

## Run locally

Requires Node 20+ and PostgreSQL.

```bash
npm install                        # also runs prisma generate
cp .env.example .env               # set DATABASE_URL and IP_HASH_SALT
npx prisma migrate deploy
npm run db:seed                    # optional: five sample leads with fake data
npm run dev                        # http://localhost:3000
```

Configure at least one of `RESEND_API_KEY`, `SMTP_*` or `NOTIFY_WEBHOOK_URL` so leads reach a person. Company contact constants live in `lib/config.ts` and can be overridden with `NEXT_PUBLIC_*` variables.

## Layout

```
app/api/leads/[type]/route.ts   lead intake
app/api/grievance/route.ts      grievance and consent revocation
lib/                            schemas, db, hash, request, rate-limit, refcode, notify, whatsapp, config
prisma/                         schema, migration, seed
app/(site)/, app/apply/         17 pages: calculators, forms, partner onboarding, blog, legal
```

MIT licensed, see [LICENSE](LICENSE).
