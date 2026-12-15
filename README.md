# Success Kids Center — Supabase + Vercel edition

This release changes the data layer from local SQLite to Supabase PostgreSQL and adds the requested class explorer:
- Primary School → Standard 1, 2, 3, 4, 5, 6 only.
- Secondary School → Form 1, 2, 3, 4, 5 only.
- Explore Classes buttons open the corresponding filtered class list.
- Admin class creation and student registration use the same separate school-level choices.

## Part 1 — Create the Supabase database

1. Sign in at https://supabase.com/dashboard and open your project.
2. Select **SQL Editor** from the left sidebar.
3. Click **New query**.
4. Open `supabase/schema.sql` from this project, copy all its contents, paste into the SQL Editor.
5. Click **Run**. You should see eight tables in **Table Editor**: users, classes, enrollments, attendance, assignments, submissions, announcements and ads.

Run this schema once in a new project. Do not rerun it over an existing database without taking a backup and reviewing changes.

## Part 2 — Get the Supabase connection values

1. In Supabase, open **Project Settings → API** (the dashboard may label this **API Keys**).
2. Copy the **Project URL**.
3. Copy the **Secret key** that starts with `sb_secret_`. This key is server-only. Never put it in frontend code, GitHub, or a `VITE_` variable.
4. Do not use a publishable key as the server secret. The app's browser never receives the secret.

## Part 3 — Upload to GitHub

1. Extract this ZIP on your computer.
2. Open the extracted `success-kids-center` folder.
3. In your existing GitHub repository, replace the old project files with the contents of this folder. Keep the `api`, `public`, and `supabase` folders.
4. Commit the changes to the branch connected to Vercel (usually `main`).
5. Do not upload `.env` or any real keys. `.env.example` is only a template.

## Part 4 — Configure Vercel

1. Open https://vercel.com/dashboard and select your Success Kids Center project.
2. Go to **Settings → Environment Variables**.
3. Add these variables for **Production** (also add Preview if you want a preview deployment):
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SECRET_KEY` = your `sb_secret_...` key
   - `JWT_SECRET` = a long random private string (at least 32 random characters)
   - `ADMIN_EMAIL` = `successkidscentre@gmail.com` (or your chosen admin email)
   - `ADMIN_PASSWORD` = a new strong password of at least 12 characters
   - `ADMIN_NAME` = `Success Kids Center Superadmin`
   - `SASTA_BOOTSTRAP_SECRET` = another long, unique random secret (used only to create the first admin)
4. Save each variable.
5. Go to **Deployments** and redeploy the latest commit. Vercel will use `vercel.json` and `api/index.js`.

## Part 5 — Create the first Superadmin

After the first deployment, call this once from PowerShell (replace your Vercel domain and secret):

```powershell
Invoke-RestMethod -Method Post `
  -Uri "https://YOUR-PROJECT.vercel.app/api/setup-admin" `
  -Headers @{ "x-setup-secret" = "YOUR_SASTA_BOOTSTRAP_SECRET" }
```

A successful response confirms the admin was created. Then sign in on the website using `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

After successful setup:
1. Remove `SASTA_BOOTSTRAP_SECRET` and `ADMIN_PASSWORD` from Vercel.
2. Redeploy. The password is stored as a bcrypt hash in Supabase; you do not need the bootstrap variables after setup.
3. Keep `SUPABASE_SECRET_KEY` and `JWT_SECRET` configured server-side.

## Part 6 — Test the site

1. Open the Vercel website.
2. Click **Explore classes** under Primary School: the class list must show only Standard 1–6.
3. Click **Explore classes** under Secondary School: the class list must show only Form 1–5.
4. Log in as Superadmin, create a class in a Primary or Secondary level, then confirm it appears only in its matching class explorer.
5. Register a test student and approve the account in the admin portal.
6. Check Supabase **Table Editor** to confirm records are saved.

## Local development

- Install Node.js 22 LTS.
- Copy `.env.example` to `.env` and fill in the real values.
- Run `npm install`, then `npm start`.
- Open http://localhost:3000.

## Important notes

- This project uses its own application login with bcrypt-hashed passwords and signed JWTs. The Supabase secret key is used only by the Express backend.
- RLS is enabled on all tables. The backend uses the Supabase server secret; never expose it in browser JavaScript.
- Before public launch, add rate limiting, password reset, audit logs, backups, secure assignment-file storage, privacy/PDPA notices, and independent security testing. The starter portal should be tested with dummy data before entering real student information.
- This release has moved the main account, class, enrolment and portal data flows to Supabase. Attendance/submission tables are provisioned for the next teacher workflow expansion; do not assume every teacher screen is implemented yet.
