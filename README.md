# BillFlow — Multi-Template Bill & Invoice Generator

A responsive, offline-capable Personal Bill & Invoice Generator built with HTML5, CSS3, JavaScript, `jsPDF`, `localStorage`, and optional **Supabase** cloud sync.

## Features
- **Multi-Template Support:**
  - **Shailly Arts:** Editorial A4 invoice with Shailly Design logo, `CLIENT BILL TO`, `AMOUNT IN WORDS`, Bank & IFSC/A/C details, and Authorized Signature.
  - **PRISM:** Event Budget Bill & Expense Proposal with 8-column expense table and 3-column approval signatories.
- **Live Calculations:** Item totals, subtotal, `%`/flat discount, optional GST, grand total, amount received (`Full Paid` shortcut), balance due, and payment status.
- **Edit Before PDF:** Edit any bill directly from Preview or Bill History before downloading.
- **Custom Typography:** Configurable bill font style (`DM Sans`, `Cormorant Garamond`, `JetBrains Mono`) and font size (`8–20 pt`).
- **Local + Cloud Storage:** Saves locally in `localStorage` with JSON backup export/import, plus optional **Supabase** PostgreSQL + Storage PDF sync (`supabase-setup.sql`).

## Deploying on GitHub Pages
1. Push this repository to GitHub (`main` branch).
2. Open your repository on GitHub → **Settings** → **Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select `main` / `/ (root)`, and click **Save**.
4. Your app will be live at `https://<your-username>.github.io/<repo-name>/`.
