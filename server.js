
require("dotenv").config();

const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { createClient } = require("@supabase/supabase-js");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");

const app = express();

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

const supabase = createClient(
  process.env.SUPABASE_URL || "",
  process.env.SUPABASE_SECRET_KEY || "",
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);

const SECRET =
  process.env.JWT_SECRET || "replace-with-a-long-random-secret";

const levels = [
  "Standard 1", "Standard 2", "Standard 3",
  "Standard 4", "Standard 5", "Standard 6",
  "Form 1", "Form 2", "Form 3", "Form 4", "Form 5"
];

const adminEmail =
  (process.env.ADMIN_EMAIL || "successkidscentre@gmail.com")
    .toLowerCase()
    .trim();

const fail = (res, e) =>
  res.status(400).json({
    error: e?.message || "Database request failed."
  });

async function q(table, method = "select", payload = null, opts = {}) {
  let b = supabase.from(table);

  if (method === "insert") b = b.insert(payload);
  if (method === "update") b = b.update(payload);
  if (method === "delete") b = b.delete();
  if (method === "upsert") b = b.upsert(payload, opts);

  if (
    method === "select" ||
    method === "insert" ||
    method === "update" ||
    method === "upsert"
  ) {
    b = b.select(opts.columns || "*");
  }

  if (opts.eq) {
    for (const [k, v] of Object.entries(opts.eq)) {
      b = b.eq(k, v);
    }
  }

  if (opts.order) {
    b = b.order(opts.order, {
      ascending: opts.ascending ?? false
    });
  }

  if (opts.in) {
    b = b.in(opts.in[0], opts.in[1]);
  }

  if (opts.single) b = b.single();

  const { data, error } = await b;

  if (error) throw error;

  return data;
}

function auth(req, res, next) {
  try {
    req.user = jwt.verify(
      (req.headers.authorization || "").replace(/^Bearer /, ""),
      SECRET
    );

    next();
  } catch {
    res.status(401).json({
      error: "Please sign in again."
    });
  }
}

function roles(...r) {
  return (req, res, next) =>
    r.includes(req.user.role)
      ? next()
      : res.status(403).json({
          error: "Access denied."
        });
}

function pub(u) {
  const { password, ...safe } = u;
  return safe;
}

/* =====================================================
   AUTOMATIC FIRST SUPER ADMIN CREATION
   No SASTA_BOOTSTRAP_SECRET required.
===================================================== */

let adminSetupPromise = null;

async function ensureAdmin() {
  if (
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SECRET_KEY
  ) {
    throw new Error(
      "Supabase server environment variables are not configured."
    );
  }

  const password = process.env.ADMIN_PASSWORD;

  if (!password || password.length < 12) {
    throw new Error(
      "Set ADMIN_PASSWORD to at least 12 characters in Vercel."
    );
  }

  const { data, error } = await supabase
    .from("users")
    .select("id")
    .eq("email", adminEmail)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    const { error: insertError } = await supabase
      .from("users")
      .insert({
        name:
          process.env.ADMIN_NAME ||
          "Success Kids Superadmin",
        email: adminEmail,
        password: bcrypt.hashSync(password, 10),
        role: "superadmin",
        status: "active"
      });

    if (insertError) throw insertError;
  }
}

/*
  Before processing API requests, ensure the first
  administrator exists using private Vercel variables.
*/

app.use("/api", async (req, res, next) => {
  try {
    if (!adminSetupPromise) {
      adminSetupPromise = ensureAdmin().catch(error => {
        adminSetupPromise = null;
        throw error;
      });
    }

    await adminSetupPromise;
    next();

  } catch (error) {
    console.error(
      "Initial Super Admin setup failed:",
      error.message
    );

    res.status(503).json({
      error:
        "Initial administrator setup failed. Check the private Vercel environment variables."
    });
  }
});

/* =====================================================
   HEALTH CHECK
===================================================== */

app.get("/api/health", async (req, res) => {
  try {
    const { error } = await supabase
      .from("users")
      .select("id")
      .limit(1);

    if (error) throw error;

    res.json({
      ok: true,
      database: "Supabase connected"
    });

  } catch (e) {
    res.status(503).json({
      ok: false,
      error: e.message
    });
  }
});

/* =====================================================
   STUDENT REGISTRATION
===================================================== */

app.post("/api/register", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      level
    } = req.body || {};

    if (
      !name ||
      !email ||
      !password ||
      password.length < 8 ||
      !levels.includes(level)
    ) {
      return res.status(400).json({
        error:
          "Enter name, valid email, password (8+ characters) and school level."
      });
    }

    const data = await q(
      "users",
      "insert",
      {
        name: name.trim(),
        email: email.toLowerCase().trim(),
        password: bcrypt.hashSync(password, 10),
        role: "student",
        phone: phone || "",
        level,
        status: "pending"
      },
      { single: true }
    );

    res.json({
      message:
        "Registration received. The centre will review your account before portal access is enabled.",
      id: data.id
    });

  } catch (e) {
    fail(res, e);
  }
});

/* =====================================================
   LOGIN
===================================================== */

app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq(
        "email",
        (email || "").toLowerCase().trim()
      )
      .maybeSingle();

    if (error) throw error;

    if (
      !data ||
      !bcrypt.compareSync(password || "", data.password)
    ) {
      return res.status(401).json({
        error: "Incorrect email or password."
      });
    }

    if (data.status !== "active") {
      return res.status(403).json({
        error:
          "Your account is pending approval or inactive. Please contact the centre."
      });
    }

    const token = jwt.sign(
      {
        id: data.id,
        role: data.role,
        name: data.name,
        email: data.email
      },
      SECRET,
      { expiresIn: "12h" }
    );

    res.json({
      token,
      user: pub(data)
    });

  } catch (e) {
    fail(res, e);
  }
});

/* =====================================================
   USER PROFILE
===================================================== */

app.get("/api/me", auth, async (req, res) => {
  try {
    res.json({
      user: pub(
        await q("users", "select", null, {
          eq: { id: req.user.id },
          single: true
        })
      )
    });

  } catch (e) {
    fail(res, e);
  }
});

/* =====================================================
   AVAILABLE CLASSES
===================================================== */

app.get("/api/classes", async (req, res) => {
  try {
    const rows = await q(
      "classes",
      "select",
      null,
      {
        eq: { status: "open" },
        order: "created_at"
      }
    );

    const ids = rows
      .map(x => x.teacher_id)
      .filter(Boolean);

    const teachers = ids.length
      ? await q("users", "select", null, {
          in: ["id", ids]
        })
      : [];

    const enroll = await q("enrollments");

    res.json(
      rows.map(c => ({
        ...c,
        teacher_name:
          teachers.find(t => t.id === c.teacher_id)?.name ||
          null,
        enrolled: enroll.filter(
          e =>
            e.class_id === c.id &&
            ["pending", "approved"].includes(e.status)
        ).length
      }))
    );

  } catch (e) {
    fail(res, e);
  }
});

app.post(
  "/api/classes/:id/enroll",
  auth,
  roles("student"),
  async (req, res) => {
    try {
      await q("enrollments", "insert", {
        student_id: req.user.id,
        class_id: Number(req.params.id)
      });

      res.json({
        message:
          "Enrolment request sent. The centre will confirm your place."
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   STUDENT / TEACHER PORTAL
===================================================== */

app.get("/api/portal", auth, async (req, res) => {
  try {
    const user = await q(
      "users",
      "select",
      null,
      {
        eq: { id: req.user.id },
        single: true
      }
    );

    const en = await q(
      "enrollments",
      "select",
      null,
      {
        eq: { student_id: user.id },
        order: "created_at"
      }
    );

    const allClasses = await q("classes");

    const classes = en
      .map(e => ({
        ...allClasses.find(c => c.id === e.class_id),
        enrollment_status: e.status
      }))
      .filter(c => c.id);

    const announcements = await q(
      "announcements",
      "select",
      null,
      { order: "created_at" }
    );

    const assignments = await q(
      "assignments",
      "select",
      null,
      { order: "created_at" }
    );

    res.json({
      user: pub(user),
      classes,
      announcements: announcements.filter(
        a => ["all", user.role].includes(a.audience)
      ),
      assignments:
        user.role === "student"
          ? assignments
              .filter(a =>
                classes.some(c => c.id === a.class_id)
              )
              .map(a => ({
                ...a,
                class_title:
                  allClasses.find(
                    c => c.id === a.class_id
                  )?.title || ""
              }))
          : []
    });

  } catch (e) {
    fail(res, e);
  }
});

/* =====================================================
   ADMIN OVERVIEW
===================================================== */

app.get(
  "/api/admin/overview",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      const [
        users,
        classesList,
        enrollments,
        ads,
        announcements
      ] = await Promise.all(
        [
          "users",
          "classes",
          "enrollments",
          "ads",
          "announcements"
        ].map(t =>
          q(t, "select", null, {
            order: "created_at"
          })
        )
      );

      const students = users.filter(
        x => x.role === "student"
      ).length;

      const teachers = users.filter(
        x => x.role === "teacher"
      ).length;

      const pending = users.filter(
        x => x.status === "pending"
      ).length;

      const enriched = enrollments.map(e => ({
        ...e,
        student_name:
          users.find(u => u.id === e.student_id)?.name || "",
        class_title:
          classesList.find(c => c.id === e.class_id)?.title || ""
      }));

      res.json({
        students,
        teachers,
        pending,
        classes: classesList.length,
        users: users.map(pub),
        classesList: classesList.map(c => ({
          ...c,
          teacher_name:
            users.find(u => u.id === c.teacher_id)?.name ||
            null,
          enrolled: enrollments.filter(
            e => e.class_id === c.id
          ).length
        })),
        enrollments: enriched,
        ads,
        announcements
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   ADMIN USER MANAGEMENT
===================================================== */

app.post(
  "/api/admin/users",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      const {
        name,
        email,
        password,
        role,
        phone,
        level
      } = req.body || {};

      if (
        !name ||
        !email ||
        !password ||
        password.length < 8 ||
        !["teacher", "student", "superadmin"].includes(role)
      ) {
        return res.status(400).json({
          error: "Complete all required fields."
        });
      }

      const u = await q(
        "users",
        "insert",
        {
          name,
          email: email.toLowerCase(),
          password: bcrypt.hashSync(password, 10),
          role,
          phone: phone || "",
          level: level || "",
          status: "active"
        },
        { single: true }
      );

      res.json({
        message: "Account created.",
        id: u.id
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

app.patch(
  "/api/admin/users/:id",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      const p = { ...req.body };

      if (p.password) {
        p.password = bcrypt.hashSync(p.password, 10);
      } else {
        delete p.password;
      }

      delete p.id;
      delete p.created_at;

      const d = await q(
        "users",
        "update",
        p,
        {
          eq: { id: Number(req.params.id) }
        }
      );

      res.json({
        message: "User updated.",
        data: d?.[0] || null
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

app.delete(
  "/api/admin/users/:id",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      if (Number(req.params.id) === req.user.id) {
        return res.status(400).json({
          error:
            "You cannot delete your own administrator account."
        });
      }

      await q(
        "users",
        "delete",
        null,
        {
          eq: { id: Number(req.params.id) }
        }
      );

      res.json({
        message: "User deleted."
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   ADMIN CLASS MANAGEMENT
===================================================== */

app.post(
  "/api/admin/classes",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      const c = req.body || {};

      if (
        !c.title ||
        !c.subject ||
        !levels.includes(c.level)
      ) {
        return res.status(400).json({
          error:
            "Enter class title, subject and valid school level."
        });
      }

      const d = await q(
        "classes",
        "insert",
        {
          ...c,
          teacher_id: c.teacher_id
            ? Number(c.teacher_id)
            : null,
          fee: Number(c.fee || 0),
          min_students: Number(c.min_students || 5),
          max_students: Number(c.max_students || 15),
          is_free: !!c.is_free
        },
        { single: true }
      );

      res.json({
        message: "Class created.",
        id: d.id
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

app.patch(
  "/api/admin/classes/:id",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      const d = await q(
        "classes",
        "update",
        req.body,
        {
          eq: { id: Number(req.params.id) }
        }
      );

      res.json({
        message: "Class updated.",
        data: d?.[0]
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

app.delete(
  "/api/admin/classes/:id",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      await q(
        "classes",
        "delete",
        null,
        {
          eq: { id: Number(req.params.id) }
        }
      );

      res.json({
        message: "Class and linked records deleted."
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   ENROLLMENT MANAGEMENT
===================================================== */

app.patch(
  "/api/admin/enrollments/:id",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      await q(
        "enrollments",
        "update",
        { status: req.body.status },
        {
          eq: { id: Number(req.params.id) }
        }
      );

      res.json({
        message: "Enrolment updated."
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

app.delete(
  "/api/admin/enrollments/:id",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      await q(
        "enrollments",
        "delete",
        null,
        {
          eq: { id: Number(req.params.id) }
        }
      );

      res.json({
        message: "Enrolment deleted."
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   ANNOUNCEMENTS
===================================================== */

app.post(
  "/api/portal/announcements",
  auth,
  roles("teacher", "superadmin"),
  async (req, res) => {
    try {
      await q("announcements", "insert", req.body);

      res.json({
        message: "Announcement posted."
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   ADVERTISEMENTS
===================================================== */

app.post(
  "/api/admin/ads",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      await q("ads", "insert", req.body);

      res.json({
        message: "Advertisement saved."
      });

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   EXCEL EXPORT
===================================================== */

app.get(
  "/api/admin/export.xlsx",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      const wb = new ExcelJS.Workbook();

      for (const t of [
        "users",
        "classes",
        "enrollments",
        "attendance",
        "assignments",
        "submissions",
        "announcements",
        "ads"
      ]) {
        const rows = await q(t);
        const ws = wb.addWorksheet(t);

        if (rows.length) {
          ws.columns = Object.keys(rows[0])
            .filter(k => k !== "password")
            .map(k => ({
              header: k,
              key: k,
              width: 20
            }));

          ws.addRows(
            rows.map(r =>
              Object.fromEntries(
                Object.entries(r).filter(
                  ([k]) => k !== "password"
                )
              )
            )
          );

        } else {
          ws.addRow(["No records"]);
        }
      }

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );

      res.setHeader(
        "Content-Disposition",
        'attachment; filename="Success_Kids_Center_Database.xlsx"'
      );

      await wb.xlsx.write(res);
      res.end();

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   PDF EXPORT
===================================================== */

app.get(
  "/api/admin/export.pdf",
  auth,
  roles("superadmin"),
  async (req, res) => {
    try {
      const doc = new PDFDocument({
        margin: 40,
        size: "A4"
      });

      res.setHeader(
        "Content-Type",
        "application/pdf"
      );

      res.setHeader(
        "Content-Disposition",
        'attachment; filename="Success_Kids_Center_Database_Report.pdf"'
      );

      doc.pipe(res);

      doc
        .fontSize(18)
        .text("SUCCESS KIDS CENTER", {
          align: "center"
        });

      for (const t of [
        "users",
        "classes",
        "enrollments",
        "attendance",
        "assignments",
        "announcements",
        "ads"
      ]) {
        const rows = await q(t);

        doc
          .moveDown()
          .fontSize(12)
          .text(t.toUpperCase());

        doc.fontSize(8);

        rows.slice(0, 100).forEach(r => {
          doc.text(
            Object.entries(r)
              .filter(([k]) => k !== "password")
              .map(([k, v]) => `${k}: ${v}`)
              .join(" | ")
          );
        });
      }

      doc.end();

    } catch (e) {
      fail(res, e);
    }
  }
);

/* =====================================================
   PUBLIC ADVERTISEMENTS
===================================================== */

app.get("/api/ads", async (req, res) => {
  try {
    res.json(
      await q(
        "ads",
        "select",
        null,
        {
          eq: { active: true }
        }
      )
    );

  } catch (e) {
    fail(res, e);
  }
});

/* =====================================================
   FRONTEND ROUTING
===================================================== */

app.get("*", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public/index.html")
  );
});

/* =====================================================
   SERVER START
===================================================== */

if (require.main === module) {
  ensureAdmin()
    .then(() => {
      app.listen(
        process.env.PORT || 3000,
        () => console.log("Success Kids Center running")
      );
    })
    .catch(e => {
      console.error(e);
      process.exit(1);
    });
}

module.exports = app;
