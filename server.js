require("dotenv").config();
const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");
const nodemailer = require("nodemailer");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");

const app = express();
const db = new Database("successkids.db");
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || "development-only-change-this-secret";
app.use(express.json({limit:"2mb"}));
app.use(express.static(path.join(__dirname,"public")));

db.exec(`
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
 password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'student', phone TEXT DEFAULT '',
 level TEXT DEFAULT '', status TEXT DEFAULT 'active', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS classes(
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, subject TEXT NOT NULL,
 level TEXT NOT NULL, teacher_id INTEGER, schedule TEXT DEFAULT '', platform TEXT DEFAULT 'Google Meet',
 meeting_link TEXT DEFAULT '', fee REAL DEFAULT 0, min_students INTEGER DEFAULT 5,
 max_students INTEGER DEFAULT 15, is_free INTEGER DEFAULT 0, description TEXT DEFAULT '',
 status TEXT DEFAULT 'open', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS enrollments(
 id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, class_id INTEGER NOT NULL,
 status TEXT DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(student_id,class_id)
);
CREATE TABLE IF NOT EXISTS attendance(
 id INTEGER PRIMARY KEY AUTOINCREMENT, class_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
 lesson_date TEXT NOT NULL, status TEXT DEFAULT 'present', UNIQUE(class_id,student_id,lesson_date)
);
CREATE TABLE IF NOT EXISTS assignments(
 id INTEGER PRIMARY KEY AUTOINCREMENT, class_id INTEGER NOT NULL, title TEXT NOT NULL,
 details TEXT DEFAULT '', due_date TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS submissions(
 id INTEGER PRIMARY KEY AUTOINCREMENT, assignment_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
 answer TEXT DEFAULT '', marks REAL, feedback TEXT DEFAULT '', submitted_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS announcements(
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, message TEXT NOT NULL,
 audience TEXT DEFAULT 'all', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ads(
 id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, image_url TEXT DEFAULT '',
 target_url TEXT DEFAULT '', placement TEXT DEFAULT 'homepage', active INTEGER DEFAULT 1
);
`);

const adminEmail = process.env.ADMIN_EMAIL || "successkidscentre@gmail.com";
const adminPassword = process.env.ADMIN_PASSWORD || "ChangeMe@2027";
if (!db.prepare("SELECT id FROM users WHERE email=?").get(adminEmail)) {
  db.prepare("INSERT INTO users(name,email,password,role,status) VALUES(?,?,?,?,?)")
    .run(process.env.ADMIN_NAME || "Success Kids Superadmin", adminEmail, bcrypt.hashSync(adminPassword,10), "superadmin","active");
}
const mailer = process.env.SMTP_HOST ? nodemailer.createTransport({
  host:process.env.SMTP_HOST, port:Number(process.env.SMTP_PORT||587),
  secure:String(process.env.SMTP_SECURE)==="true",
  auth:process.env.SMTP_USER ? {user:process.env.SMTP_USER,pass:process.env.SMTP_PASS} : undefined
}) : null;
async function notify(to, subject, html) {
  if (!mailer || !to) return;
  try { await mailer.sendMail({from:process.env.MAIL_FROM||adminEmail,to,subject,html}); }
  catch(e){ console.error("Email delivery failed:",e.message); }
}
function auth(req,res,next){
  const token=(req.headers.authorization||"").replace(/^Bearer /,"");
  try { req.user=jwt.verify(token,SECRET); next(); }
  catch { res.status(401).json({error:"Please sign in again."}); }
}
function roles(...allowed){ return (req,res,next)=>allowed.includes(req.user.role)?next():res.status(403).json({error:"Access denied."}); }
function publicUser(u){ return {id:u.id,name:u.name,email:u.email,role:u.role,phone:u.phone,level:u.level,status:u.status}; }

app.post("/api/register", async (req,res)=>{
  const {name,email,password,phone,level}=req.body||{};
  if(!name||!email||!password||password.length<8) return res.status(400).json({error:"Enter your name, email and a password of at least 8 characters."});
  try {
    const result=db.prepare("INSERT INTO users(name,email,password,role,phone,level,status) VALUES(?,?,?,?,?,?,?)")
      .run(name.trim(),email.toLowerCase().trim(),bcrypt.hashSync(password,10),"student",phone||"",level||"","pending");
    await notify(adminEmail,"New student registration",`<p>A new student registration is awaiting review.</p><p>${name} — ${email}</p>`);
    res.json({message:"Registration received. The centre will review your account before portal access is enabled.",id:result.lastInsertRowid});
  } catch(e){res.status(409).json({error:"This email may already be registered."});}
});
app.post("/api/login",(req,res)=>{
  const {email,password}=req.body||{};
  const u=db.prepare("SELECT * FROM users WHERE email=?").get((email||"").toLowerCase().trim());
  if(!u||!bcrypt.compareSync(password||"",u.password)) return res.status(401).json({error:"Incorrect email or password."});
  if(u.status!=="active") return res.status(403).json({error:"Your account is pending approval or inactive. Please contact the centre."});
  const token=jwt.sign({id:u.id,role:u.role,name:u.name,email:u.email},SECRET,{expiresIn:"12h"});
  res.json({token,user:publicUser(u)});
});
app.get("/api/me",auth,(req,res)=>res.json({user:publicUser(db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id))}));
app.get("/api/classes",(req,res)=>{
  const rows=db.prepare(`SELECT c.*,u.name teacher_name,
    (SELECT COUNT(*) FROM enrollments e WHERE e.class_id=c.id AND e.status IN ('pending','approved')) enrolled
    FROM classes c LEFT JOIN users u ON u.id=c.teacher_id WHERE c.status='open' ORDER BY c.id DESC`).all();
  res.json(rows);
});
app.post("/api/classes/:id/enroll",auth,roles("student"),(req,res)=>{
  try{
    db.prepare("INSERT INTO enrollments(student_id,class_id) VALUES(?,?)").run(req.user.id,Number(req.params.id));
    const c=db.prepare("SELECT * FROM classes WHERE id=?").get(Number(req.params.id));
    notify(adminEmail,"New class enrolment",`<p>${req.user.name} has requested to join ${c?.title||"a class"}.</p>`);
    res.json({message:"Enrolment request sent. The centre will confirm your place."});
  }catch{res.status(409).json({error:"You have already requested this class, or the class is unavailable."});}
});
app.get("/api/portal",auth,(req,res)=>{
  const user=db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
  const classes=db.prepare(`SELECT c.*,e.status enrollment_status FROM enrollments e JOIN classes c ON c.id=e.class_id WHERE e.student_id=? ORDER BY e.id DESC`).all(user.id);
  const announcements=db.prepare("SELECT * FROM announcements WHERE audience IN ('all',?) ORDER BY id DESC LIMIT 20").all(user.role);
  const assignments=user.role==="student"
    ? db.prepare(`SELECT a.*,c.title class_title FROM assignments a JOIN classes c ON c.id=a.class_id JOIN enrollments e ON e.class_id=c.id WHERE e.student_id=? ORDER BY a.id DESC`).all(user.id)
    : [];
  const users=req.user.role==="teacher" ? db.prepare("SELECT id,name,email,level,status FROM users WHERE role='student' ORDER BY name").all() : [];
  res.json({user:publicUser(user),classes,announcements,assignments,users});
});
app.get("/api/admin/overview",auth,roles("superadmin"),(req,res)=>{
  res.json({
    students:db.prepare("SELECT COUNT(*) n FROM users WHERE role='student'").get().n,
    teachers:db.prepare("SELECT COUNT(*) n FROM users WHERE role='teacher'").get().n,
    pending:db.prepare("SELECT COUNT(*) n FROM users WHERE status='pending'").get().n,
    classes:db.prepare("SELECT COUNT(*) n FROM classes").get().n,
    users:db.prepare("SELECT id,name,email,role,phone,level,status,created_at FROM users ORDER BY id DESC").all(),
    classesList:db.prepare("SELECT c.*,u.name teacher_name,(SELECT COUNT(*) FROM enrollments e WHERE e.class_id=c.id) enrolled FROM classes c LEFT JOIN users u ON u.id=c.teacher_id ORDER BY c.id DESC").all(),
    enrollments:db.prepare(`SELECT e.*,u.name student_name,u.email,c.title class_title FROM enrollments e JOIN users u ON u.id=e.student_id JOIN classes c ON c.id=e.class_id ORDER BY e.id DESC`).all(),
    ads:db.prepare("SELECT * FROM ads ORDER BY id DESC").all(),
    announcements:db.prepare("SELECT * FROM announcements ORDER BY id DESC").all()
  });
});
app.post("/api/admin/users",auth,roles("superadmin"),(req,res)=>{
  const {name,email,password,role,phone,level}=req.body||{};
  if(!name||!email||!password||!["teacher","student","superadmin"].includes(role)) return res.status(400).json({error:"Complete all required fields."});
  try{
    db.prepare("INSERT INTO users(name,email,password,role,phone,level,status) VALUES(?,?,?,?,?,?,?)")
      .run(name,email.toLowerCase(),bcrypt.hashSync(password,10),role,phone||"",level||"","active");
    notify(email,"Welcome to Success Kids Center",`<p>Hello ${name}, your ${role} portal account has been created.</p>`);
    res.json({message:"Account created."});
  }catch{res.status(409).json({error:"Email already exists."});}
});
app.patch("/api/admin/users/:id",auth,roles("superadmin"),(req,res)=>{
  const {status,role}=req.body||{};
  if(status) db.prepare("UPDATE users SET status=? WHERE id=?").run(status,Number(req.params.id));
  if(role && ["student","teacher","superadmin"].includes(role)) db.prepare("UPDATE users SET role=? WHERE id=?").run(role,Number(req.params.id));
  res.json({message:"User updated."});
});
app.post("/api/admin/classes",auth,roles("superadmin"),(req,res)=>{
  const c=req.body||{};
  if(!c.title||!c.subject||!c.level) return res.status(400).json({error:"Class name, subject and level are required."});
  const result=db.prepare(`INSERT INTO classes(title,subject,level,teacher_id,schedule,platform,meeting_link,fee,min_students,max_students,is_free,description)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(c.title,c.subject,c.level,c.teacher_id||null,c.schedule||"",c.platform||"Google Meet",c.meeting_link||"",Number(c.fee||0),Number(c.min_students||5),Number(c.max_students||15),c.is_free?1:0,c.description||"");
  res.json({message:"Class created.",id:result.lastInsertRowid});
});
app.patch("/api/admin/enrollments/:id",auth,roles("superadmin"),(req,res)=>{
  const status=req.body.status;
  if(!["approved","rejected","pending"].includes(status)) return res.status(400).json({error:"Invalid status."});
  db.prepare("UPDATE enrollments SET status=? WHERE id=?").run(status,Number(req.params.id));
  res.json({message:"Enrolment updated."});
});
app.post("/api/teacher/attendance",auth,roles("teacher","superadmin"),(req,res)=>{
  const {class_id,student_id,lesson_date,status}=req.body||{};
  db.prepare(`INSERT INTO attendance(class_id,student_id,lesson_date,status) VALUES(?,?,?,?)
    ON CONFLICT(class_id,student_id,lesson_date) DO UPDATE SET status=excluded.status`)
    .run(class_id,student_id,lesson_date,status||"present");
  res.json({message:"Attendance saved."});
});
app.post("/api/teacher/assignments",auth,roles("teacher","superadmin"),(req,res)=>{
  const {class_id,title,details,due_date}=req.body||{};
  db.prepare("INSERT INTO assignments(class_id,title,details,due_date) VALUES(?,?,?,?)").run(class_id,title,details||"",due_date||"");
  res.json({message:"Assignment published."});
});
app.post("/api/portal/announcements",auth,roles("teacher","superadmin"),(req,res)=>{
  const {title,message,audience}=req.body||{};
  db.prepare("INSERT INTO announcements(title,message,audience) VALUES(?,?,?)").run(title,message,audience||"all");
  res.json({message:"Announcement posted."});
});
app.post("/api/admin/ads",auth,roles("superadmin"),(req,res)=>{
  const {title,image_url,target_url,placement}=req.body||{};
  db.prepare("INSERT INTO ads(title,image_url,target_url,placement) VALUES(?,?,?,?)").run(title,image_url||"",target_url||"",placement||"homepage");
  res.json({message:"Advertisement slot content saved."});
});
app.get("/api/ads",(req,res)=>res.json(db.prepare("SELECT * FROM ads WHERE active=1").all()));

// Administrative record editing and deletion
app.patch("/api/admin/classes/:id",auth,roles("superadmin"),(req,res)=>{
  const c=req.body||{};
  const existing=db.prepare("SELECT * FROM classes WHERE id=?").get(Number(req.params.id));
  if(!existing) return res.status(404).json({error:"Class not found."});
  db.prepare(`UPDATE classes SET title=?,subject=?,level=?,teacher_id=?,schedule=?,platform=?,meeting_link=?,fee=?,min_students=?,max_students=?,is_free=?,description=?,status=? WHERE id=?`)
    .run(c.title??existing.title,c.subject??existing.subject,c.level??existing.level,c.teacher_id??existing.teacher_id,c.schedule??existing.schedule,c.platform??existing.platform,c.meeting_link??existing.meeting_link,c.fee??existing.fee,c.min_students??existing.min_students,c.max_students??existing.max_students,c.is_free===undefined?existing.is_free:(c.is_free?1:0),c.description??existing.description,c.status??existing.status,Number(req.params.id));
  res.json({message:"Class updated."});
});
app.delete("/api/admin/classes/:id",auth,roles("superadmin"),(req,res)=>{
  const id=Number(req.params.id);
  db.prepare("DELETE FROM enrollments WHERE class_id=?").run(id);
  db.prepare("DELETE FROM assignments WHERE class_id=?").run(id);
  db.prepare("DELETE FROM attendance WHERE class_id=?").run(id);
  db.prepare("DELETE FROM classes WHERE id=?").run(id);
  res.json({message:"Class and linked class records deleted."});
});
app.patch("/api/admin/users/:id",auth,roles("superadmin"),(req,res)=>{
  const {status,role,name,email,phone,level,password}=req.body||{};
  const u=db.prepare("SELECT * FROM users WHERE id=?").get(Number(req.params.id));
  if(!u) return res.status(404).json({error:"User not found."});
  if(u.id===req.user.id && status && status!=="active") return res.status(400).json({error:"You cannot deactivate your own administrator account."});
  db.prepare(`UPDATE users SET name=?,email=?,phone=?,level=?,status=?,role=? WHERE id=?`)
    .run(name??u.name,email?email.toLowerCase():u.email,phone??u.phone,level??u.level,status??u.status,role??u.role,u.id);
  if(password && password.length>=8) db.prepare("UPDATE users SET password=? WHERE id=?").run(bcrypt.hashSync(password,10),u.id);
  res.json({message:"User details updated."});
});
app.delete("/api/admin/users/:id",auth,roles("superadmin"),(req,res)=>{
  const id=Number(req.params.id);
  if(id===req.user.id) return res.status(400).json({error:"You cannot delete your own administrator account."});
  db.prepare("DELETE FROM submissions WHERE student_id=?").run(id);
  db.prepare("DELETE FROM attendance WHERE student_id=?").run(id);
  db.prepare("DELETE FROM enrollments WHERE student_id=?").run(id);
  db.prepare("DELETE FROM users WHERE id=?").run(id);
  res.json({message:"User account and linked student records deleted."});
});
app.delete("/api/admin/enrollments/:id",auth,roles("superadmin"),(req,res)=>{
  db.prepare("DELETE FROM enrollments WHERE id=?").run(Number(req.params.id));
  res.json({message:"Enrolment deleted."});
});
app.patch("/api/admin/announcements/:id",auth,roles("superadmin"),(req,res)=>{
  const {title,message,audience}=req.body||{};
  const a=db.prepare("SELECT * FROM announcements WHERE id=?").get(Number(req.params.id));
  if(!a) return res.status(404).json({error:"Announcement not found."});
  db.prepare("UPDATE announcements SET title=?,message=?,audience=? WHERE id=?").run(title??a.title,message??a.message,audience??a.audience,a.id);
  res.json({message:"Announcement updated."});
});
app.delete("/api/admin/announcements/:id",auth,roles("superadmin"),(req,res)=>{
  db.prepare("DELETE FROM announcements WHERE id=?").run(Number(req.params.id));
  res.json({message:"Announcement deleted."});
});
app.patch("/api/admin/ads/:id",auth,roles("superadmin"),(req,res)=>{
  const {title,image_url,target_url,placement,active}=req.body||{};
  const a=db.prepare("SELECT * FROM ads WHERE id=?").get(Number(req.params.id));
  if(!a) return res.status(404).json({error:"Advertisement not found."});
  db.prepare("UPDATE ads SET title=?,image_url=?,target_url=?,placement=?,active=? WHERE id=?")
    .run(title??a.title,image_url??a.image_url,target_url??a.target_url,placement??a.placement,active??a.active,a.id);
  res.json({message:"Advertisement updated."});
});
app.delete("/api/admin/ads/:id",auth,roles("superadmin"),(req,res)=>{
  db.prepare("DELETE FROM ads WHERE id=?").run(Number(req.params.id));
  res.json({message:"Advertisement deleted."});
});

// Export the centre's records to a multi-sheet Excel workbook.
app.get("/api/admin/export.xlsx",auth,roles("superadmin"),async(req,res)=>{
  const workbook=new ExcelJS.Workbook();
  workbook.creator="Success Kids Center";
  workbook.created=new Date();
  const datasets=[
    ["Users","SELECT id,name,email,role,phone,level,status,created_at FROM users"],
    ["Classes","SELECT * FROM classes"],
    ["Enrolments","SELECT * FROM enrollments"],
    ["Attendance","SELECT * FROM attendance"],
    ["Assignments","SELECT * FROM assignments"],
    ["Submissions","SELECT * FROM submissions"],
    ["Announcements","SELECT * FROM announcements"],
    ["Advertisements","SELECT * FROM ads"]
  ];
  for(const [sheet,sql] of datasets){
    const rows=db.prepare(sql).all();
    const ws=workbook.addWorksheet(sheet);
    if(rows.length){
      ws.columns=Object.keys(rows[0]).map(key=>({header:key,key,width:Math.min(Math.max(key.length+4,16),32)}));
      ws.addRows(rows);
      ws.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
      ws.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF0B2345"}};
      ws.views=[{state:"frozen",ySplit:1}];
      ws.autoFilter={from:{row:1,column:1},to:{row:1,column:ws.columns.length}};
    } else { ws.addRow(["No records"]); }
  }
  res.setHeader("Content-Type","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition",'attachment; filename="Success_Kids_Center_Database.xlsx"');
  await workbook.xlsx.write(res);
  res.end();
});

// Print-ready PDF summary of centre records.
app.get("/api/admin/export.pdf",auth,roles("superadmin"),(req,res)=>{
  res.setHeader("Content-Type","application/pdf");
  res.setHeader("Content-Disposition",'attachment; filename="Success_Kids_Center_Database_Report.pdf"');
  const doc=new PDFDocument({margin:42,size:"A4",bufferPages:true});
  doc.pipe(res);
  doc.fontSize(19).fillColor("#0b2345").text("SUCCESS KIDS CENTER",{align:"center"});
  doc.moveDown(.25).fontSize(10).fillColor("#a77b12").text("ADMINISTRATIVE DATABASE REPORT",{align:"center"});
  doc.moveDown().fontSize(8).fillColor("#333").text("Generated: "+new Date().toLocaleString());
  const sections=[
    ["STUDENTS & STAFF","SELECT id,name,email,role,phone,level,status FROM users"],
    ["CLASSES","SELECT id,title,subject,level,schedule,fee,min_students,max_students,status FROM classes"],
    ["ENROLMENTS","SELECT id,student_id,class_id,status,created_at FROM enrollments"],
    ["ATTENDANCE","SELECT id,class_id,student_id,lesson_date,status FROM attendance"],
    ["ASSIGNMENTS","SELECT id,class_id,title,due_date FROM assignments"],
    ["ANNOUNCEMENTS","SELECT id,title,audience,created_at FROM announcements"],
    ["ADVERTISEMENTS","SELECT id,title,placement,active FROM ads"]
  ];
  for(const [title,sql] of sections){
    const rows=db.prepare(sql).all();
    doc.moveDown().fontSize(12).fillColor("#0b2345").text(title);
    doc.moveDown(.3).fontSize(7).fillColor("#333");
    if(!rows.length){doc.text("No records.");continue;}
    for(const row of rows){
      const line=Object.entries(row).map(([k,v])=>`${k}: ${v??""}`).join("   |   ");
      doc.text(line,{continued:false});
      if(doc.y>750){doc.addPage();}
    }
  }
  doc.end();
});

app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`Success Kids Center running at http://localhost:${PORT}`));
