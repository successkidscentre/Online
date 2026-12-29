# Success Kids Centre Portal — Online Free-Tier Deployment Package

This package adapts the supplied V2 Express + PostgreSQL application for **Render Web Service (free tier) + Supabase PostgreSQL (free tier)**. Docker is not required on your computer.

## Before starting
- Create a free GitHub account, a Supabase project and a Render account.
- Free-tier availability, limits and sleep/pausing policies can change. Render free web services may sleep when idle; Supabase free projects may pause after inactivity. This is suitable for a pilot, not a guaranteed always-on production service.
- This package has not been deployed to your accounts or independently security-audited. Do not enter real children's personal data or payment information until you complete acceptance tests and a security/privacy review.

## 1. Create the database in Supabase
1. Create a new project at https://supabase.com/ and save the database password securely.
2. Open **Project Settings → Database → Connection string**.
3. Select the **Session pooler** connection string (recommended for external IPv4 hosting) and copy the URI. It must include SSL, e.g. `?sslmode=require`.
4. Keep the URI private. Do not commit it to GitHub or send it in chat.

## 2. Upload this project to GitHub
1. Create a new **private** GitHub repository, for example `success-kids-centre-portal`.
2. Extract this ZIP and upload the contents of the `success-kids-centre-portal` folder (not the parent folder) to the repository.
3. Do not upload a `.env` file or database password. This package contains only `.env.example` placeholders.

## 3. Deploy through Render
1. Sign in at https://render.com/ and choose **New → Blueprint**.
2. Connect the private GitHub repository and select its branch.
3. Render detects `render.yaml`. Create the web service.
4. In the service's **Environment** page, set:
   - `DATABASE_URL`: Supabase Session Pooler connection URI
   - `SUPERADMIN_PASSWORD`: a new, unique password of at least 12 characters
   - `SUPERADMIN_ID`: `superadmin` (or another ID you choose)
   - `JWT_SECRET`: Render generates this automatically; do not replace it with a short value.
5. Save changes and deploy. The startup command applies `db/schema.sql`, creates the first Super Admin if absent, then starts the app.
6. Wait for the service to become **Live**. Open `/api/health` on the Render URL; expected response: `{"ok":true,"database":"connected"}`.
7. Open the site URL and sign in with your Super Admin ID and the password you set. Change the initial password immediately in the portal.

## Important operational notes
- Keep the GitHub repository private and all secrets only in Render environment variables.
- Do not share `DATABASE_URL`, `JWT_SECRET`, or the Super Admin password.
- The original V2 project is designed for a local LAN. Public hosting changes its exposure; complete role-by-role tests and an independent security review before using real student/parent records.
- Free hosting may sleep or pause; first page load after inactivity may take longer. Back up records regularly using the Super Admin backup feature and keep a separate secure copy.
- A custom domain is optional; Render provides a free `onrender.com` address.
- This package does not create accounts or deploy into GitHub, Supabase or Render on your behalf. You must authorize those services and provide their setup through their dashboards.

## Local Docker setup
The original `docker-compose.yml` and `Dockerfile` are retained for local LAN installation. Docker is not required for the cloud deployment described above.
