CREATE TABLE IF NOT EXISTS users (
 id BIGSERIAL PRIMARY KEY, username VARCHAR(80) UNIQUE NOT NULL, password_hash TEXT NOT NULL,
 full_name VARCHAR(160) NOT NULL, role VARCHAR(20) NOT NULL CHECK(role IN ('superadmin','admin','teacher','student','parent')),
 active BOOLEAN NOT NULL DEFAULT TRUE, must_change_password BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS students (
 id BIGSERIAL PRIMARY KEY, student_code VARCHAR(40) UNIQUE NOT NULL, full_name VARCHAR(160) NOT NULL,
 school_level VARCHAR(30) NOT NULL CHECK(school_level IN ('Primary 1','Primary 2','Primary 3','Primary 4','Primary 5','Primary 6','Secondary 1','Secondary 2','Secondary 3','Secondary 4','Secondary 5')),
 parent_name VARCHAR(160), parent_phone VARCHAR(40), status VARCHAR(20) NOT NULL DEFAULT 'active', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS parent_students(parent_user_id BIGINT REFERENCES users(id) ON DELETE CASCADE, student_id BIGINT REFERENCES students(id) ON DELETE CASCADE, PRIMARY KEY(parent_user_id,student_id));
CREATE TABLE IF NOT EXISTS student_users(student_user_id BIGINT UNIQUE REFERENCES users(id) ON DELETE CASCADE, student_id BIGINT UNIQUE REFERENCES students(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS classes (
 id BIGSERIAL PRIMARY KEY, class_name VARCHAR(120) NOT NULL, school_level VARCHAR(30) NOT NULL, subject VARCHAR(80) NOT NULL,
 teacher_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL, teacher_name VARCHAR(160), schedule_text VARCHAR(200), capacity INTEGER NOT NULL DEFAULT 15, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS enrollments(student_id BIGINT REFERENCES students(id) ON DELETE CASCADE, class_id BIGINT REFERENCES classes(id) ON DELETE CASCADE, enrolled_at TIMESTAMPTZ DEFAULT NOW(), PRIMARY KEY(student_id,class_id));
CREATE TABLE IF NOT EXISTS attendance (
 id BIGSERIAL PRIMARY KEY, student_id BIGINT REFERENCES students(id) ON DELETE CASCADE, class_id BIGINT REFERENCES classes(id) ON DELETE SET NULL,
 attendance_date DATE NOT NULL DEFAULT CURRENT_DATE, status VARCHAR(20) NOT NULL CHECK(status IN ('present','absent','late','excused')), notes TEXT,
 UNIQUE(student_id,class_id,attendance_date)
);
CREATE TABLE IF NOT EXISTS fee_records (
 id BIGSERIAL PRIMARY KEY, student_id BIGINT NOT NULL REFERENCES students(id) ON DELETE CASCADE, billing_month DATE NOT NULL,
 amount NUMERIC(10,2) NOT NULL CHECK(amount>=0), paid_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK(paid_amount>=0),
 status VARCHAR(20) NOT NULL DEFAULT 'unpaid', receipt_no VARCHAR(60), payment_date DATE, payment_method VARCHAR(40), notes TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS exams(id BIGSERIAL PRIMARY KEY, title VARCHAR(180) NOT NULL, exam_date DATE, school_level VARCHAR(30), term VARCHAR(60), created_at TIMESTAMPTZ DEFAULT NOW());
CREATE TABLE IF NOT EXISTS exam_results(id BIGSERIAL PRIMARY KEY, exam_id BIGINT REFERENCES exams(id) ON DELETE CASCADE, student_id BIGINT REFERENCES students(id) ON DELETE CASCADE, subject VARCHAR(80) NOT NULL, marks NUMERIC(6,2) NOT NULL CHECK(marks>=0 AND marks<=100), grade VARCHAR(5), remarks TEXT, UNIQUE(exam_id,student_id,subject));
CREATE TABLE IF NOT EXISTS assignments(id BIGSERIAL PRIMARY KEY, class_id BIGINT REFERENCES classes(id) ON DELETE SET NULL, title VARCHAR(180) NOT NULL, instructions TEXT, due_date DATE, attachment_name VARCHAR(255), created_by BIGINT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT NOW());
CREATE TABLE IF NOT EXISTS submissions(id BIGSERIAL PRIMARY KEY, assignment_id BIGINT REFERENCES assignments(id) ON DELETE CASCADE, student_id BIGINT REFERENCES students(id) ON DELETE CASCADE, answer_text TEXT, file_name VARCHAR(255), submitted_at TIMESTAMPTZ DEFAULT NOW(), teacher_feedback TEXT, score NUMERIC(6,2), UNIQUE(assignment_id,student_id));
CREATE TABLE IF NOT EXISTS announcements(id BIGSERIAL PRIMARY KEY, title VARCHAR(180) NOT NULL, body TEXT NOT NULL, audience VARCHAR(20) NOT NULL DEFAULT 'all', created_by BIGINT REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS audit_logs(id BIGSERIAL PRIMARY KEY, user_id BIGINT REFERENCES users(id) ON DELETE SET NULL, action VARCHAR(120) NOT NULL, detail TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE INDEX IF NOT EXISTS idx_students_level ON students(school_level);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(attendance_date);
CREATE INDEX IF NOT EXISTS idx_fee_month ON fee_records(billing_month);
CREATE INDEX IF NOT EXISTS idx_exam_results_student ON exam_results(student_id);
-- Safe additive migration statements for installations created with Portal V1.
ALTER TABLE classes ADD COLUMN IF NOT EXISTS teacher_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE fee_records ADD COLUMN IF NOT EXISTS payment_date DATE;
ALTER TABLE fee_records ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40);
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS created_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS created_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
