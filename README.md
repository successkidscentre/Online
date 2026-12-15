# Success Kids Center website and portal

A Node.js + Express + SQLite starter application with a public tuition-centre website and role-based student, teacher and superadmin portals.

## Included
- Public homepage, Primary Standard 1–6 and Secondary Form 1–5 coverage, subject information, contact links and ad inventory placeholder.
- Student registration with admin approval, login, class enrolment requests, class list, assignments and announcements.
- Teacher accounts, teacher portal, attendance endpoint and assignment publishing endpoint.
- Superadmin dashboard, account management, class creation (including free classes), configurable minimum/maximum class size, enrolment approval, announcements and advertisement records.
- Optional SMTP email notification support.
- WhatsApp contact link: +60 10-280 5889.

## Requirements
- Node.js 20 or newer
- npm

## Run locally
1. Extract the ZIP.
2. Open a terminal in the extracted `success-kids-center` folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. Set a long random `JWT_SECRET` and change `ADMIN_PASSWORD`.
6. Run `npm start`.
7. Open http://localhost:3000.

## Initial superadmin account
- Email / ID: `successkidscentre@gmail.com`
- Temporary password: `ChangeMe@2027`

Change this password and the JWT secret before exposing the site publicly. The initial account is created automatically on first database startup if the admin email does not already exist. If you change the admin email after the database has been created, use the existing account or reset the local database only if you are certain its data can be discarded.

## Email setup
Email is disabled until SMTP details are configured in `.env`. For Gmail, create and use a Google App Password (with 2-Step Verification enabled); do not put your normal Gmail password in this file. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER=successkidscentre@gmail.com`, `SMTP_PASS=your-app-password`, and `MAIL_FROM="Success Kids Center <successkidscentre@gmail.com>"`.

The app currently sends registration and new-enrolment notifications to the centre address, and welcome emails when an administrator creates an account. Delivery requires valid SMTP configuration.

## Important production checklist
This is a deployable starter, not yet a fully audited production learning-management system. Before public launch:
- Deploy behind HTTPS and set strong secrets.
- Configure SMTP and test delivery.
- Add password reset, rate limiting, CSRF protections, audit logs, database backups and privacy/PDPA notices.
- Add secure file storage for worksheets and assignment uploads.
- Add a full teacher workflow for marking and attendance screens.
- Add payment gateway integration if online fee collection is required.
- Confirm the centre's actual founding year before making any “10 years operating” claim. The current homepage presents “10+” as a placeholder and explicitly flags it for verification.
- Configure real class schedules, prices, teacher assignments and minimum enrolment policies in the admin portal.

## Notes
The initial admin credentials are temporary setup credentials. Do not reuse them for production. The website uses a local SQLite database file (`successkids.db`) created on first run.

## Admin exports and record management
The superadmin dashboard includes record editing and deletion for users, classes and enrolments, plus print view, PDF report and multi-sheet Excel exports for users, classes, enrolments, attendance, assignments, submissions, announcements and advertisements. Export endpoints are superadmin-only. Class deletion also removes linked enrolments, assignments and attendance.
