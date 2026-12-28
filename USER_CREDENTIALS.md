# Dharix Retail ERP & POS — Production-Clean Active Credentials

> **Security Notice (Local Development & Testing Only):**  
> Reflects the production-cleaned PostgreSQL database (`dharix_dev`). All legacy dev fixtures, orphaned QA test users, and placeholder demo stores have been permanently removed. **Do NOT commit this file to a public repository** — keep `USER_CREDENTIALS.md` in `.gitignore` and use strong unique passwords via environment secrets in production.

---

## 1. Active User Accounts (Verified Against Local PostgreSQL)

| Role | Login Mode | Store / Business Name * | Email | Phone | Store Staff ID | Plaintext Password | 4-Digit Manager PIN | DB Status | 2FA Policy | Home Panel URL |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` *(Sole Master Root)* | `Platform Admin` | `—` | `talhakhaliddhariwal@gmail.com` | `—` | `—` | `DharixRoot#2026!` *(fallback when `SUPER_ADMIN_INITIAL_PASSWORD` unset)* | `—` | `ACTIVE` | `Yes - Email (Mandatory, cannot disable)` | `/super-admin` |
| `DHARIX_MANAGER` | `Platform Admin` | `—` | `talhadhariwal4@gmail.com` | `—` | `—` | `DharixMgr@123` | `—` | `ACTIVE` | `Yes - Email (Mandatory, cannot disable)` | `/manager-admin` |
| `COMPANY_OWNER` *(Multi-Branch `PRO`)* | `Store Account` | `Dharix Demo Retail Pvt Ltd` *(or `Super Mart - Islamabad`, `Super Mart`, `Tech Hub - Lahore`, `Prince Store`)* | `talhadhariwal04@gmail.com` | `+923007766554` | `OWN-001` | `Owner@123` | `1111` | `ACTIVE` | `Off by default (Optional Email 2FA in /settings)` | `/dashboard` |
| `STORE_MANAGER` *(Branch: Islamabad)* | `Store Account` | `Dharix Demo Retail Pvt Ltd` *(or `Super Mart - Islamabad` / `Super Mart`)* | `2022ag7770@gmail.com` | `—` | `MGR-001` | `Manager@123` | `2222` | `ACTIVE` | `Off by default (Optional Email 2FA in /settings)` | `/dashboard` |
| `SALESPERSON` *(POS Cashier · Branch: Islamabad)* | `Store Account` | `Dharix Demo Retail Pvt Ltd` *(or `Super Mart - Islamabad` / `Super Mart`)* | `—` *(Staff-ID-only until real Gmail assigned; internal `sls-001@staff.local`)* | `—` | `SLS-001` | `Sales@123` | `3333` *(staff login PIN only; not a manager override PIN)* | `ACTIVE` | `Off by default` | `/pos` |

---

## 2. Production Seeding & Security Notes

- **Production Seed Guard (`apps/api/prisma/seed.ts`):** When `NODE_ENV=production`, running `seed.ts` strictly creates/verifies **only** the Master `SUPER_ADMIN` (`talhakhaliddhariwal@gmail.com`) and the default **Subscription Plans** (`TRIAL`, `SIMPLE_SHOP`, `BASIC`, `PRO`, `ENTERPRISE`) — it never seeds fake demo stores or placeholder accounts.
- **Tiered 2FA Policy:**
  - `SUPER_ADMIN` (`talhakhaliddhariwal@gmail.com`) & `DHARIX_MANAGER` (`talhadhariwal4@gmail.com`): **Mandatory Email 2FA** via Gmail SMTP (`apps/api/.env`) on every login.
  - Store users (`OWN-001`, `MGR-001`, `SLS-001`): Password-only login by default; users with a verified email can enable/disable optional Email 2FA (password-confirmed disable) in `/settings` -> Security.
- **Rate Limits:** `/api/auth/login`, `/api/auth/verify-otp`, and `/api/auth/register` enforce `@Throttle` (5 attempts per 15 minutes per IP) and 5-failure temporary lockout (15 minutes).

---

## 3. Active Store Branches (`Dharix Demo Retail Pvt Ltd`)
- **Super Mart - Islamabad** (`Islamabad`, Register #1)
- **Tech Hub - Lahore** (`Lahore`, Register #1)
- **Prince Store** (`Rawalpindi`, Register #1)

### Active Test Promo Coupons & Gift Cards (`Dharix Demo Retail Pvt Ltd`)
- **Coupons:** `WELCOME10` (10% off storewide, min Rs. 500, cap Rs. 1,500) · `ACC500` (Rs. 500 flat off Accessories, min Rs. 1,500)
- **Gift Cards:** `GC-1000-2026` (Rs. 2,500) · `GC-5000-2026` (Rs. 5,000)
- **Khata & Loyalty Customer:** `Tariq Mehmood` (`03001234567`) — Khata Limit Rs. 25,000, Balance Rs. 3,200, Loyalty 450 pts
