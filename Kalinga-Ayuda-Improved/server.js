const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
require("dotenv").config();
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const db = require("./db");
const LibsqlSessionStore = require("./libsql-session-store");
const { Queue, LinkedList } = require("./dsa");

const app = express();
const PORT = process.env.PORT || 3000;
const isProduction = process.env.NODE_ENV === "production";
const isVercel = Boolean(process.env.VERCEL);

// Vercel (and most hosts) terminate HTTPS at a proxy. Without this, Express thinks
// every request is plain HTTP, so express-session refuses to set the "Secure"
// cookie and the login is lost on the very next request ("Please log in first").
app.set("trust proxy", 1);

if (isProduction && !process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be set when NODE_ENV=production.");
}

const publicDir = path.join(__dirname, "public");
const uploadDir = path.join(__dirname, "uploads");
fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function cleanText(val, maxLen = 1000) {
  return String(val || "").trim().slice(0, maxLen);
}

// Group content is private to approved members. Administrators retain oversight access.
function requireGroupMember(groupId, user) {
  const group = db.prepare("SELECT id FROM community_groups WHERE id = ?").get(Number(groupId));
  if (!group) throw httpError(404, "Community group not found.");
  if (user?.role === "admin") return;
  const member = db.prepare("SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?")
    .get(Number(groupId), Number(user?.id));
  if (!member) throw httpError(403, "You must be an approved member of this group to view or interact with its content.");
}

function cleanHttpUrl(value) {
  const text = cleanText(value, 300);
  if (!text) return "";
  try {
    const parsed = new URL(text);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string" || !stored.includes(":")) return false;
  const parts = stored.split(":");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const [salt, key] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const target = Buffer.from(key, "hex");
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

function getStaffProfile(userId) {
  return (
    db
      .prepare(
        "SELECT position, active, approval_status, request_note, reviewed_at FROM staff_profiles WHERE user_id = ?"
      )
      .get(Number(userId)) || null
  );
}

function isApprovedStaff(userId) {
  const staff = db
    .prepare(
      "SELECT 1 FROM staff_profiles WHERE user_id = ? AND active = 1 AND approval_status = 'approved'"
    )
    .get(Number(userId));
  return Boolean(staff);
}

function hasColumn(tableName, columnName) {
  try {
    const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
    return cols.some((c) => c.name === columnName);
  } catch {
    return false;
  }
}

function ensureUserProfileColumns() {
  const alters = [
    ["phone", "ALTER TABLE users ADD COLUMN phone TEXT"],
    ["address", "ALTER TABLE users ADD COLUMN address TEXT"],
    ["residency_status", "ALTER TABLE users ADD COLUMN residency_status TEXT"],
    ["department", "ALTER TABLE users ADD COLUMN department TEXT"],
    ["notes", "ALTER TABLE users ADD COLUMN notes TEXT"],
    ["last_login_at", "ALTER TABLE users ADD COLUMN last_login_at TEXT"]
  ];
  for (const [col, sql] of alters) {
    if (!hasColumn("users", col)) {
      try {
        db.exec(sql);
      } catch {}
    }
  }
}

function syncApprovedStaffRoles() {
  try {
    db.prepare(
      `UPDATE users
       SET role = 'staff'
       WHERE role = 'user'
         AND id IN (
           SELECT user_id FROM staff_profiles WHERE active = 1 AND approval_status = 'approved'
         )`
    ).run();
  } catch {}
}

ensureUserProfileColumns();
syncApprovedStaffRoles();
const hasLastLoginAt = hasColumn("users", "last_login_at");

function serializeUser(row, overridePosition = null) {
  const userId = Number(row.id);
  const staffProfile = getStaffProfile(userId);
  const role =
    row.role === "admin"
      ? "admin"
      : row.role === "staff" || isApprovedStaff(userId)
      ? "staff"
      : "user";
  const phone = row.phone || "";
  const address = row.address || "";
  const residencyStatus = row.residency_status || "";
  const department = row.department || "";
  const notes = row.notes || "";
  const staffPosition = overridePosition || (staffProfile ? staffProfile.position : null);
  const profileCompleted = Boolean(
    String(row.full_name || "").trim() && String(phone).trim()
  );

  return {
    id: userId,
    fullName: row.full_name,
    full_name: row.full_name,
    email: row.email || "",
    role,
    staffStatus: staffProfile ? staffProfile.approval_status : null,
    staffPosition,
    phone,
    address,
    residencyStatus,
    department,
    notes,
    profileCompleted
  };
}

function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return next(httpError(401, "Please log in first."));
  }
  const row = db
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(Number(req.session.user.id));
  if (!row) {
    req.session.destroy(() => {});
    return next(httpError(401, "Session expired. Please log in again."));
  }
  const profile = getStaffProfile(row.id);
  if (row.role !== "admin" && profile && profile.approval_status !== "approved") {
    return next(httpError(403, "Your Barangay Staff account is pending admin approval."));
  }
  next();
}

function requireStaff(req, res, next) {
  if (!req.session?.user || !["admin", "staff"].includes(req.session.user.role)) {
    return next(httpError(403, "Staff access required."));
  }
  if (req.session.user.role === "staff" && !isApprovedStaff(req.session.user.id)) {
    return next(httpError(403, "Approved staff access required."));
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.user || req.session.user.role !== "admin") {
    return next(httpError(403, "Admin access required."));
  }
  next();
}

const postUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
      const extMap = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp"
      };
      const ext =
        extMap[file.mimetype] ||
        path.extname(file.originalname || "").toLowerCase() ||
        ".jpg";
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedMime = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    const allowedExt = [".jpg", ".jpeg", ".png", ".webp"];
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (allowedMime.includes(file.mimetype) || allowedExt.includes(ext)) {
      cb(null, true);
    } else {
      cb(httpError(400, "Please upload a JPG, PNG, or WEBP image."));
    }
  }
});

const contentUpload = multer({
  storage: postUpload.storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext=path.extname(file.originalname||"").toLowerCase();
    const imageOk=["image/jpeg","image/png","image/webp"].includes(file.mimetype) && [".jpg",".jpeg",".png",".webp"].includes(ext);
    const docOk=["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(file.mimetype) && [".pdf",".doc",".docx"].includes(ext);
    if(imageOk||docOk) cb(null,true); else cb(httpError(400,"Upload JPG, PNG, WEBP, PDF, DOC, or DOCX files only."));
  }
});

async function initializeAdmin() {
  const adminName = process.env.ADMIN_NAME || "Barangay Admin";
  const adminPass = process.env.ADMIN_PASSWORD || "admin123";
  const existing = db
    .prepare("SELECT id FROM users WHERE LOWER(full_name) = LOWER(?)")
    .get(adminName);

  if (!existing) {
    db.prepare(
      "INSERT OR IGNORE INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'admin')"
    ).run(adminName, "admin@barangay.local", hashPassword(adminPass));
  } else {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(existing.id);
    if (process.env.ADMIN_RESET_PASSWORD === "true") {
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
        hashPassword(adminPass),
        existing.id
      );
    }
  }
}

function addNotification(userId, title, message, link = "feed") {
  db.prepare(
    "INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)"
  ).run(
    Number(userId),
    cleanText(title, 120),
    cleanText(message, 500),
    cleanText(link, 120)
  );
}

function notifyAdmins(title, message, link = "appointments") {
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
  for (const admin of admins) {
    addNotification(admin.id, title, message, link);
  }
}

function notifyAllUsers(title, message, link = "announcements") {
  const users = db.prepare("SELECT id FROM users").all();
  for (const user of users) addNotification(user.id, title, message, link);
}

let appReady = null;
app.use((req, res, next) => {
  if (!appReady) return next();
  appReady.then(() => next(), next);
});

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginEmbedderPolicy: false
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    store: new LibsqlSessionStore(db),
    secret: process.env.SESSION_SECRET || "barangay-lost-and-found-secret",
    proxy: true,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction,
      maxAge: 30 * 24 * 60 * 60 * 1000
    }
  })
);

const staticAssetOptions = {
  setHeaders: (res, filePath) => {
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    if (/\.(svg|png|jpg|jpeg|webp|ico|woff2?|ttf|eot)$/i.test(filePath)) {
      res.setHeader("Cache-Control", "no-cache, must-revalidate");
    }
  }
};

app.use(express.static(publicDir, staticAssetOptions));
app.use("/uploads", express.static(uploadDir, staticAssetOptions));

// AUTH & ACCOUNT
app.get("/api/me", (req, res, next) => {
  try {
    if (!req.session?.user) return res.json({ user: null });
    const row = db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(Number(req.session.user.id));
    if (!row) {
      req.session.destroy(() => {});
      return res.json({ user: null });
    }
    const staffProfile = getStaffProfile(row.id);
    if (row.role !== "admin" && staffProfile && staffProfile.approval_status !== "approved") {
      req.session.destroy(() => {});
      return res.json({ user: null });
    }
    const user = serializeUser(row);
    req.session.user = user;
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/register", (req, res, next) => {
  try {
    const fullName = cleanText(req.body.fullName, 120);
    const email = cleanText(req.body.email || "", 160);
    const password = String(req.body.password || "");
    const accountType = req.body.accountType === "staff" ? "staff" : "resident";
    const position = cleanText(req.body.position || "Barangay Staff", 100);
    const requestNote = cleanText(req.body.requestNote || "", 400);

    if (!fullName || password.length < 4) {
      throw httpError(400, "Enter your full name and a password (at least 4 characters).");
    }
    if (accountType === "staff" && !position) {
      throw httpError(400, "Enter your requested staff position or role.");
    }

    const existing = db
      .prepare("SELECT id FROM users WHERE LOWER(full_name) = LOWER(?)")
      .get(fullName);
    if (existing) {
      throw httpError(409, "An account with that name already exists.");
    }

    const createdUserId = db.transaction(() => {
      const info = hasLastLoginAt
        ? db
            .prepare(
              "INSERT INTO users (full_name, email, password_hash, role, last_login_at) VALUES (?, ?, ?, 'user', datetime('now'))"
            )
            .run(fullName, email || null, hashPassword(password))
        : db
            .prepare(
              "INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, 'user')"
            )
            .run(fullName, email || null, hashPassword(password));

      const userId = Number(info.lastInsertRowid);
      if (accountType === "staff") {
        db.prepare(
          "INSERT INTO staff_profiles (user_id, position, active, approval_status, request_note) VALUES (?, ?, 0, 'pending', ?)"
        ).run(userId, position, requestNote);
        notifyAdmins(
          "New staff account request",
          `${fullName} requested staff access (${position})${requestNote ? `: ${requestNote}` : ""}`,
          "staff"
        );
      }
      return userId;
    })();

    if (accountType === "staff") {
      return res.status(201).json({
        user: null,
        pendingApproval: true,
        message:
          "Account registered. Your Barangay Staff request is pending admin approval. You cannot log in until an admin approves your request."
      });
    }

    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(createdUserId);
    const user = serializeUser(row);
    req.session.user = user;
    res.status(201).json({ user, message: "Account created." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/login", (req, res, next) => {
  try {
    const fullName = cleanText(req.body.fullName || req.body.identifier, 120);
    const password = String(req.body.password || "");
    if (!fullName || !password) {
      throw httpError(400, "Enter your full name and password.");
    }

    const row = db
      .prepare("SELECT * FROM users WHERE LOWER(full_name) = LOWER(?)")
      .get(fullName);
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw httpError(401, "Invalid full name or password.");
    }

    const staffProfile = getStaffProfile(row.id);
    if (row.role !== "admin" && staffProfile) {
      if (staffProfile.approval_status === "pending") {
        throw httpError(403, "Your Barangay Staff account request is still pending admin approval.");
      }
      if (staffProfile.approval_status === "rejected") {
        throw httpError(403, "Your Barangay Staff account request was rejected by the admin.");
      }
      if (!staffProfile.active || staffProfile.approval_status !== "approved") {
        throw httpError(403, "Your Barangay Staff account is currently inactive or unapproved.");
      }
      if (staffProfile.active && staffProfile.approval_status === "approved" && row.role === "user") {
        db.prepare("UPDATE users SET role = 'staff' WHERE id = ?").run(row.id);
      }
    }

    if (hasLastLoginAt) {
      db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(row.id);
    }

    if (req.body.remember) {
      req.session.cookie.maxAge = 30 * 24 * 60 * 60 * 1000;
    } else {
      req.session.cookie.expires = false;
    }

    const refreshedRow = db.prepare("SELECT * FROM users WHERE id = ?").get(row.id);
    const user = serializeUser(refreshedRow);
    req.session.user = user;
    res.json({ user });
  } catch (error) {
    next(error);
  }
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.post("/api/password/forgot", (req, res) => {
  const email = cleanText(req.body.email || "", 160);
  res.json({
    message: email
      ? `If an account matches ${email}, contact the barangay administrator for password reset assistance.`
      : "Contact the barangay administrator for password reset assistance."
  });
});

app.put("/api/account/profile", requireAuth, (req, res, next) => {
  try {
    ensureUserProfileColumns();
    const userId = Number(req.session.user.id);
    const fullName = cleanText(req.body.fullName || req.body.full_name, 120);
    const phone = cleanText(req.body.phone || req.body.contact_number, 60);
    const address = cleanText(req.body.address || req.body.purok, 250);
    const residencyStatus = cleanText(
      req.body.residencyStatus || req.body.residency_status,
      120
    );
    const position = cleanText(
      req.body.position || req.body.staffPosition || req.body.staff_position,
      100
    );
    const department = cleanText(req.body.department, 120);
    const notes = cleanText(req.body.notes || req.body.bioOrNotes, 1000);

    if (!fullName || !phone) {
      throw httpError(400, "Full name and contact number are required.");
    }

    db.prepare(
      `UPDATE users
       SET full_name = ?, phone = ?, address = ?, residency_status = ?, department = ?, notes = ?
       WHERE id = ?`
    ).run(
      fullName,
      phone,
      address || null,
      residencyStatus || null,
      department || null,
      notes || null,
      userId
    );

    if (position && getStaffProfile(userId)) {
      db.prepare(
        "UPDATE staff_profiles SET position = ?, updated_at = datetime('now') WHERE user_id = ?"
      ).run(position, userId);
    }

    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    const user = serializeUser(row, position || null);
    req.session.user = user;
    res.json({ user, message: "Profile saved." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/account/email", requireAuth, (req, res, next) => {
  try {
    const email = cleanText(req.body.email || "", 160);
    db.prepare("UPDATE users SET email = ? WHERE id = ?").run(
      email || null,
      req.session.user.id
    );
    req.session.user.email = email;
    res.json({ message: "Email updated." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/password/change", requireAuth, (req, res, next) => {
  try {
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "");
    if (newPassword.length < 4) {
      throw httpError(400, "New password must be at least 4 characters.");
    }
    const row = db
      .prepare("SELECT password_hash FROM users WHERE id = ?")
      .get(req.session.user.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      throw httpError(400, "Current password is incorrect.");
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      hashPassword(newPassword),
      req.session.user.id
    );
    res.json({ message: "Password updated." });
  } catch (error) {
    next(error);
  }
});

// POSTS, COMMENTS, CLAIMS & NOTIFICATIONS
app.get("/api/posts", requireAuth, (req, res, next) => {
  try {
    const q = cleanText(req.query.q || "", 120).toLowerCase();
    const from = cleanText(req.query.from || "", 20);
    const to = cleanText(req.query.to || "", 20);
    const type = cleanText(req.query.type || "", 20);
    const me = Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    const conditions = ["p.deleted_at IS NULL", "p.status != 'rejected'"];
    const params = [];

    if (!isAdmin) {
      conditions.push("(p.status IN ('approved', 'resolved') OR p.user_id = ?)");
      params.push(me);
    }
    if (type && type !== "all") {
      conditions.push("p.item_type = ?");
      params.push(type);
    }
    if (from) {
      conditions.push("p.item_date >= ?");
      params.push(from);
    }
    if (to) {
      conditions.push("p.item_date <= ?");
      params.push(to);
    }
    if (q) {
      conditions.push(
        "(LOWER(p.item_name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(p.location) LIKE ?)"
      );
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }

    const posts = db
      .prepare(
        `SELECT p.*, u.full_name AS author_name
         FROM posts p
         JOIN users u ON u.id = p.user_id
         WHERE ${conditions.join(" AND ")}
         ORDER BY p.id DESC`
      )
      .all(...params);

    res.json({ posts });
  } catch (error) {
    next(error);
  }
});

app.get("/api/posts/:id", requireAuth, (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const post = db
      .prepare(
        `SELECT p.*, u.full_name AS author_name
         FROM posts p
         JOIN users u ON u.id = p.user_id
         WHERE p.id = ? AND p.deleted_at IS NULL`
      )
      .get(postId);
    if (!post) throw httpError(404, "Post not found.");

    const me = Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    const isOwner = Number(post.user_id) === me;
    const isPublic = ["approved", "resolved"].includes(post.status);

    if (!isAdmin && !isOwner && !isPublic) {
      throw httpError(404, "Post not found.");
    }
    res.json({ post });
  } catch (error) {
    next(error);
  }
});

app.post("/api/posts", requireAuth, (req, res, next) => {
  postUpload.single("image")(req, res, (err) => {
    if (err) return next(err);
    try {
      const itemName = cleanText(req.body.item_name, 140);
      const itemType = req.body.item_type === "found" ? "found" : "lost";
      const description = cleanText(req.body.description, 1500);
      const location = cleanText(req.body.location, 180);
      const itemDate = cleanText(req.body.item_date, 30);

      if (!itemName || !description || !location || !itemDate) {
        throw httpError(400, "Fill in all required item fields.");
      }

      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
      const info = db
        .prepare(
          "INSERT INTO posts (user_id, item_name, item_type, description, location, item_date, image_url, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')"
        )
        .run(req.session.user.id, itemName, itemType, description, location, itemDate, imageUrl);

      res.status(201).json({
        id: Number(info.lastInsertRowid),
        message: "Report submitted for admin approval."
      });
    } catch (error) {
      next(error);
    }
  });
});

app.delete("/api/posts/:id", requireAuth, (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const post = db
      .prepare("SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL")
      .get(postId);
    if (!post) throw httpError(404, "Post not found.");

    if (Number(post.user_id) !== Number(req.session.user.id) && req.session.user.role !== "admin") {
      throw httpError(403, "Not allowed to delete this post.");
    }

    db.prepare("UPDATE posts SET deleted_at = datetime('now') WHERE id = ?").run(postId);
    res.json({ message: "Report deleted." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/undo-delete", requireAuth, (req, res, next) => {
  try {
    const me = Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    const lastDeleted = isAdmin
      ? db
          .prepare(
            "SELECT id FROM posts WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC LIMIT 1"
          )
          .get()
      : db
          .prepare(
            "SELECT id FROM posts WHERE deleted_at IS NOT NULL AND user_id = ? ORDER BY deleted_at DESC, id DESC LIMIT 1"
          )
          .get(me);

    if (!lastDeleted) throw httpError(404, "No deleted report to restore.");
    db.prepare("UPDATE posts SET deleted_at = NULL WHERE id = ?").run(lastDeleted.id);
    res.json({ message: "Deleted report restored." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/posts/:id/claimed", requireAuth, (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const post = db
      .prepare("SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL")
      .get(postId);
    if (!post) throw httpError(404, "Post not found.");

    if (Number(post.user_id) !== Number(req.session.user.id) && req.session.user.role !== "admin") {
      throw httpError(403, "Only the post owner can mark this item as claimed.");
    }

    db.prepare("UPDATE posts SET status = 'resolved' WHERE id = ?").run(postId);
    res.json({ message: "Item marked as claimed." });
  } catch (error) {
    next(error);
  }
});

app.get("/api/posts/:id/comments", requireAuth, (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const rows = db
      .prepare(
        `SELECT c.*, u.full_name
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.post_id = ?
         ORDER BY c.id ASC`
      )
      .all(postId);

    const commentList = new LinkedList();
    for (const row of rows) commentList.append(row);
    res.json({ comments: commentList.toArray(), count: commentList.length() });
  } catch (error) {
    next(error);
  }
});

app.post("/api/posts/:id/comments", requireAuth, (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const message = cleanText(req.body.message, 500);
    const parentCommentId = req.body.parentCommentId ? Number(req.body.parentCommentId) : null;

    if (!message) throw httpError(400, "Comment cannot be empty.");
    const post = db
      .prepare("SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL")
      .get(postId);
    if (!post) throw httpError(404, "Post not found.");

    db.prepare(
      "INSERT INTO comments (post_id, user_id, parent_comment_id, message) VALUES (?, ?, ?, ?)"
    ).run(postId, req.session.user.id, parentCommentId, message);

    if (Number(post.user_id) !== Number(req.session.user.id)) {
      addNotification(
        post.user_id,
        "New comment",
        `${req.session.user.fullName} commented on "${post.item_name}".`,
        `post:${postId}`
      );
    }
    res.status(201).json({ message: "Comment posted." });
  } catch (error) {
    next(error);
  }
});

app.get("/api/claims", requireAuth, (req, res, next) => {
  try {
    const me = Number(req.session.user.id);
    const claims = db
      .prepare(
        `SELECT c.*, p.item_name, p.status AS post_status, p.user_id AS owner_id,
                req_u.full_name AS requester_name, own_u.full_name AS owner_name
         FROM claim_requests c
         JOIN posts p ON p.id = c.post_id
         JOIN users req_u ON req_u.id = c.requester_id
         JOIN users own_u ON own_u.id = p.user_id
         WHERE c.requester_id = ? OR p.user_id = ?
         ORDER BY c.id DESC`
      )
      .all(me, me);
    res.json({ claims });
  } catch (error) {
    next(error);
  }
});

app.post("/api/posts/:id/claims", requireAuth, (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const me = Number(req.session.user.id);
    const message = cleanText(req.body.message || "I believe this item belongs to me.", 500);
    const post = db
      .prepare("SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL")
      .get(postId);
    if (!post) throw httpError(404, "Post not found.");
    if (Number(post.user_id) === me) {
      throw httpError(400, "You cannot claim your own post.");
    }

    db.prepare(
      "INSERT INTO claim_requests (post_id, requester_id, owner_id, message, status) VALUES (?, ?, ?, ?, 'pending')"
    ).run(postId, me, post.user_id, message);

    addNotification(
      post.user_id,
      "New claim request",
      `${req.session.user.fullName} requested a claim on "${post.item_name}".`,
      `post:${postId}`
    );
    res.status(201).json({ message: "Claim request sent." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/claims/:id/decision", requireAuth, (req, res, next) => {
  try {
    const claimId = Number(req.params.id);
    const decision = req.body.decision;
    if (!["approved", "rejected"].includes(decision)) {
      throw httpError(400, "Invalid decision.");
    }

    const claim = db
      .prepare(
        `SELECT c.*, p.user_id AS owner_id, p.item_name
         FROM claim_requests c
         JOIN posts p ON p.id = c.post_id
         WHERE c.id = ?`
      )
      .get(claimId);
    if (!claim) throw httpError(404, "Claim not found.");

    if (Number(claim.owner_id) !== Number(req.session.user.id) && req.session.user.role !== "admin") {
      throw httpError(403, "Only the item owner can review this claim.");
    }

    db.prepare(
      "UPDATE claim_requests SET status = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(decision, claimId);

    addNotification(
      claim.requester_id,
      `Claim ${decision}`,
      `Your claim on "${claim.item_name}" was ${decision}.`,
      `post:${claim.post_id}`
    );
    res.json({ message: `Claim ${decision}.` });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/claims/:id", requireAuth, (req, res, next) => {
  try {
    const claimId = Number(req.params.id);
    const me = Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    const claim = db
      .prepare(
        `SELECT c.id, c.requester_id, p.user_id AS owner_id
         FROM claim_requests c
         JOIN posts p ON p.id = c.post_id
         WHERE c.id = ?`
      )
      .get(claimId);
    if (!claim) throw httpError(404, "Claim not found.");

    if (!isAdmin && Number(claim.requester_id) !== me && Number(claim.owner_id) !== me) {
      throw httpError(403, "Not allowed to delete this claim request.");
    }

    db.prepare("DELETE FROM claim_requests WHERE id = ?").run(claimId);
    res.json({ ok: true, message: "Claim request deleted." });
  } catch (error) {
    next(error);
  }
});

app.get("/api/notifications", requireAuth, (req, res, next) => {
  try {
    const me = Number(req.session.user.id);
    const notifications = db
      .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50")
      .all(me);
    const unreadRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0")
      .get(me);
    res.json({ notifications, unread: Number(unreadRow?.cnt || 0) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/notifications/:id/:action", requireAuth, (req, res, next) => {
  try {
    const notifId = Number(req.params.id);
    const isRead = req.params.action === "unread" ? 0 : 1;
    db.prepare("UPDATE notifications SET is_read = ? WHERE id = ? AND user_id = ?").run(
      isRead,
      notifId,
      req.session.user.id
    );
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/notifications/read-all", requireAuth, (req, res, next) => {
  try {
    db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(req.session.user.id);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/notifications/:id", requireAuth, (req, res, next) => {
  try {
    const notifId = Number(req.params.id);
    const info = db
      .prepare("DELETE FROM notifications WHERE id = ? AND user_id = ?")
      .run(notifId, req.session.user.id);
    if (!info.changes) throw httpError(404, "Notification not found.");
    res.json({ ok: true, message: "Notification deleted." });
  } catch (error) {
    next(error);
  }
});

// ADMIN
app.get("/api/users", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const columns = hasLastLoginAt
      ? "id, full_name, role, created_at, last_login_at"
      : "id, full_name, role, created_at";
    const users = db
      .prepare(`SELECT ${columns} FROM users ORDER BY id ASC`)
      .all()
      .map((u) => ({
        id: Number(u.id),
        fullName: u.full_name,
        full_name: u.full_name,
        role: u.role || "user",
        created_at: u.created_at,
        last_login_at: u.last_login_at || null
      }));
    res.json({ users });
  } catch (error) {
    next(error);
  }
});

app.patch("/api/admin/users/:id/deactivate", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      throw httpError(400, "Invalid user ID.");
    }
    if (Number(req.session.user.id) === targetUserId) {
      throw httpError(400, "You cannot deactivate your own admin account.");
    }
    const targetUser = db
      .prepare("SELECT id, full_name, role FROM users WHERE id = ?")
      .get(targetUserId);
    if (!targetUser) {
      throw httpError(404, "User not found.");
    }
    if (targetUser.role === "admin") {
      throw httpError(403, "Cannot deactivate an administrator account.");
    }

    db.transaction(() => {
      db.prepare("DELETE FROM staff_profiles WHERE user_id = ?").run(targetUserId);
      db.prepare("DELETE FROM notifications WHERE user_id = ?").run(targetUserId);
      db.prepare("DELETE FROM group_members WHERE user_id = ?").run(targetUserId);
      db.prepare("DELETE FROM group_posts WHERE user_id = ?").run(targetUserId);
      db.prepare("DELETE FROM comments WHERE user_id = ?").run(targetUserId);
      db.prepare("DELETE FROM claim_requests WHERE requester_id = ? OR owner_id = ?").run(
        targetUserId,
        targetUserId
      );
      db.prepare("DELETE FROM messages WHERE sender_id = ?").run(targetUserId);
      db.prepare("DELETE FROM conversations WHERE user_one_id = ? OR user_two_id = ?").run(
        targetUserId,
        targetUserId
      );
      db.prepare("DELETE FROM incident_reports WHERE reporter_id = ?").run(targetUserId);
      db.prepare("DELETE FROM community_concerns WHERE user_id = ?").run(targetUserId);
      db.prepare("DELETE FROM service_appointments WHERE user_id = ?").run(targetUserId);
      db.prepare("DELETE FROM posts WHERE user_id = ?").run(targetUserId);
      const info = db.prepare("DELETE FROM users WHERE id = ?").run(targetUserId);
      if (!info.changes) {
        throw httpError(404, "User not found.");
      }
    })();

    res.json({
      deletedUserId: targetUserId,
      message: `${targetUser.full_name} has been deleted.`
    });
  } catch (e) {
    next(e);
  }
});

app.get("/api/admin/stats", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const pending = db
      .prepare("SELECT COUNT(*) AS cnt FROM posts WHERE deleted_at IS NULL AND status = 'pending'")
      .get().cnt;
    const approved = db
      .prepare("SELECT COUNT(*) AS cnt FROM posts WHERE deleted_at IS NULL AND status = 'approved'")
      .get().cnt;
    const rejected = db
      .prepare("SELECT COUNT(*) AS cnt FROM posts WHERE deleted_at IS NULL AND status = 'rejected'")
      .get().cnt;
    const resolved = db
      .prepare("SELECT COUNT(*) AS cnt FROM posts WHERE deleted_at IS NULL AND status = 'resolved'")
      .get().cnt;
    const users = db.prepare("SELECT COUNT(*) AS cnt FROM users").get().cnt;
    const pendingStaffRequests = db
      .prepare("SELECT COUNT(*) AS cnt FROM staff_profiles WHERE approval_status = 'pending'")
      .get().cnt;

    res.json({
      pending,
      approved,
      rejected,
      resolved,
      users,
      pendingStaffRequests
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/analytics", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const count = (sql, params = []) => Number(db.prepare(sql).get(...params)?.total || 0);

    const monthlyRegistrations = db
      .prepare(
        `SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS total
         FROM users
         WHERE created_at >= date('now', '-5 months', 'start of month')
         GROUP BY strftime('%Y-%m', created_at)
         ORDER BY month`
      )
      .all();

    const postsByStatus = {
      pending: count("SELECT COUNT(*) AS total FROM posts WHERE deleted_at IS NULL AND status = 'pending'"),
      approved: count("SELECT COUNT(*) AS total FROM posts WHERE deleted_at IS NULL AND status = 'approved'"),
      resolved: count("SELECT COUNT(*) AS total FROM posts WHERE deleted_at IS NULL AND status = 'resolved'"),
      rejected: count("SELECT COUNT(*) AS total FROM posts WHERE deleted_at IS NULL AND status = 'rejected'")
    };

    const postsByType = {
      lost: count("SELECT COUNT(*) AS total FROM posts WHERE deleted_at IS NULL AND item_type = 'lost'"),
      found: count("SELECT COUNT(*) AS total FROM posts WHERE deleted_at IS NULL AND item_type = 'found'")
    };

    const appointmentsByStatus = {
      pending: count("SELECT COUNT(*) AS total FROM service_appointments WHERE status = 'pending'"),
      approved: count("SELECT COUNT(*) AS total FROM service_appointments WHERE status IN ('approved', 'ready', 'for_release')"),
      completed: count("SELECT COUNT(*) AS total FROM service_appointments WHERE status IN ('completed', 'released')"),
      cancelled: count("SELECT COUNT(*) AS total FROM service_appointments WHERE status IN ('cancelled', 'rejected')")
    };

    const concernsByStatus = {
      submitted: count("SELECT COUNT(*) AS total FROM community_concerns WHERE status = 'submitted'"),
      in_progress: count("SELECT COUNT(*) AS total FROM community_concerns WHERE status = 'in_progress'"),
      resolved: count("SELECT COUNT(*) AS total FROM community_concerns WHERE status = 'resolved'"),
      referred: count("SELECT COUNT(*) AS total FROM community_concerns WHERE status IN ('referred', 'closed')")
    };

    const incidentsByStatus = {
      pending: count("SELECT COUNT(*) AS total FROM incident_reports WHERE status = 'pending'"),
      scheduled: count("SELECT COUNT(*) AS total FROM incident_reports WHERE status = 'scheduled'"),
      resolved: count("SELECT COUNT(*) AS total FROM incident_reports WHERE status = 'resolved'"),
      referred: count("SELECT COUNT(*) AS total FROM incident_reports WHERE status = 'referred'")
    };

    const assistanceStats = {
      totalBeneficiaries: count("SELECT COUNT(*) AS total FROM assistance_beneficiaries"),
      eligible: count("SELECT COUNT(*) AS total FROM assistance_beneficiaries WHERE claim_status = 'eligible'"),
      pendingVerification: count("SELECT COUNT(*) AS total FROM assistance_verification_requests WHERE status = 'pending'"),
      verified: count("SELECT COUNT(*) AS total FROM assistance_verification_requests WHERE status = 'verified'"),
      claimed: count("SELECT COUNT(*) AS total FROM assistance_beneficiaries WHERE claim_status = 'claimed'")
    };

    const todaAvailable = count("SELECT COALESCE(SUM(available_units), 0) AS total FROM toda_status");
    const todaTotal = count("SELECT COALESCE(SUM(total_units), 0) AS total FROM toda_status");

    res.json({
      residents: count(
        "SELECT COUNT(*) AS total FROM users WHERE role = 'user' AND id NOT IN (SELECT user_id FROM staff_profiles WHERE active = 1 AND approval_status = 'approved')"
      ),
      staff: count(
        "SELECT COUNT(*) AS total FROM staff_profiles WHERE active = 1 AND approval_status = 'approved'"
      ),
      pendingStaffRequests: count(
        "SELECT COUNT(*) AS total FROM staff_profiles WHERE approval_status = 'pending'"
      ),
      pendingDocuments: appointmentsByStatus.pending,
      unresolvedConcerns: count(
        "SELECT COUNT(*) AS total FROM community_concerns WHERE status NOT IN ('resolved', 'closed')"
      ),
      pendingIncidents: incidentsByStatus.pending,
      pendingPosts: postsByStatus.pending,
      totalPosts: count("SELECT COUNT(*) AS total FROM posts WHERE deleted_at IS NULL"),
      claimRequests: count("SELECT COUNT(*) AS total FROM claim_requests"),
      pendingClaims: count("SELECT COUNT(*) AS total FROM claim_requests WHERE status = 'pending'"),
      conversations: count("SELECT COUNT(*) AS total FROM conversations"),
      messagesSent: count("SELECT COUNT(*) AS total FROM messages"),
      groups: count("SELECT COUNT(*) AS total FROM community_groups"),
      todas: count("SELECT COUNT(*) AS total FROM toda_status"),
      todaAvailable,
      todaTotal,
      activeStaffShifts: count("SELECT COUNT(*) AS total FROM staff_attendance WHERE clock_out IS NULL"),
      appointments: count("SELECT COUNT(*) AS total FROM service_appointments"),
      concerns: count("SELECT COUNT(*) AS total FROM community_concerns"),
      incidents: count("SELECT COUNT(*) AS total FROM incident_reports"),
      announcements: count("SELECT COUNT(*) AS total FROM announcements"),
      monthlyRegistrations,
      postsByStatus,
      postsByType,
      appointmentsByStatus,
      concernsByStatus,
      incidentsByStatus,
      assistanceStats
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/admin/queue", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const rows = db
      .prepare(
        `SELECT p.*, u.full_name AS author_name
         FROM posts p
         JOIN users u ON u.id = p.user_id
         WHERE p.deleted_at IS NULL AND p.status = 'pending'
         ORDER BY p.id ASC`
      )
      .all();
    const approvalQueue = new Queue(rows);
    res.json({
      queue: approvalQueue.toArray(),
      nextUp: approvalQueue.front() || null
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/posts/:id/decision", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const postId = Number(req.params.id);
    const decision = req.body.decision;
    if (!["approved", "rejected"].includes(decision)) {
      throw httpError(400, "Invalid decision.");
    }
    const post = db
      .prepare("SELECT * FROM posts WHERE id = ? AND deleted_at IS NULL")
      .get(postId);
    if (!post) throw httpError(404, "Post not found.");

    db.prepare("UPDATE posts SET status = ? WHERE id = ?").run(decision, postId);
    addNotification(
      post.user_id,
      `Report ${decision}`,
      `Your report "${post.item_name}" was ${decision} by an admin.`,
      `post:${postId}`
    );
    res.json({ message: `Report ${decision}.` });
  } catch (error) {
    next(error);
  }
});

app.post("/api/admin/undo-decision", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const lastReviewed = db
      .prepare(
        "SELECT id FROM posts WHERE deleted_at IS NULL AND status IN ('approved', 'rejected') ORDER BY id DESC LIMIT 1"
      )
      .get();
    if (!lastReviewed) throw httpError(404, "No recent admin decision to undo.");
    db.prepare("UPDATE posts SET status = 'pending' WHERE id = ?").run(lastReviewed.id);
    res.json({ message: "Last decision reverted to pending." });
  } catch (error) {
    next(error);
  }
});

// PRIVATE MESSAGES & MESSAGE REQUESTS
app.get("/api/conversations", requireAuth, (req, res, next) => {
  try {
    const me = Number(req.session.user.id);
    const box = req.query.box === "requests" ? "requests" : "chats";
    const whereClause =
      box === "requests"
        ? "c.status = 'pending' AND c.requester_id != ?"
        : "(c.status = 'accepted' OR (c.status = 'pending' AND c.requester_id = ?))";

    const rows = db
      .prepare(
        `SELECT
          c.*,
          CASE WHEN c.user_one_id = ? THEN c.user_two_id ELSE c.user_one_id END AS other_user_id,
          CASE WHEN c.user_one_id = ? THEN u2.full_name ELSE u1.full_name END AS other_user_name,
          p.item_name,
          p.item_type,
          p.location,
          p.image_url AS item_image_url,
          p.status AS post_status,
          (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
          (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
         FROM conversations c
         JOIN users u1 ON u1.id = c.user_one_id
         JOIN users u2 ON u2.id = c.user_two_id
         LEFT JOIN posts p ON p.id = c.post_id
         WHERE (c.user_one_id = ? OR c.user_two_id = ?)
           AND c.user_one_id != c.user_two_id
           AND ${whereClause}
         ORDER BY c.updated_at DESC, c.id DESC`
      )
      .all(me, me, me, me, me, me);

    res.json({ conversations: rows });
  } catch (error) {
    next(error);
  }
});

app.post("/api/conversations", requireAuth, (req, res, next) => {
  try {
    const me = Number(req.session.user.id);
    const recipientId = Number(req.body.recipientId);
    const postId = req.body.postId ? Number(req.body.postId) : null;
    const initialMessage = cleanText(req.body.initialMessage || "", 1000);

    if (!recipientId || recipientId === me) {
      throw httpError(400, "Invalid recipient.");
    }

    const userOne = Math.min(me, recipientId);
    const userTwo = Math.max(me, recipientId);

    let convo = db
      .prepare(
        "SELECT * FROM conversations WHERE user_one_id = ? AND user_two_id = ? AND post_id IS ?"
      )
      .get(userOne, userTwo, postId);

    if (!convo) {
      const info = db
        .prepare(
          "INSERT INTO conversations (user_one_id, user_two_id, requester_id, post_id, status) VALUES (?, ?, ?, ?, 'pending')"
        )
        .run(userOne, userTwo, me, postId);
      convo = db.prepare("SELECT * FROM conversations WHERE id = ?").get(info.lastInsertRowid);

      if (initialMessage) {
        db.prepare(
          "INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)"
        ).run(convo.id, me, initialMessage);
        db.prepare(
          "UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).run(convo.id);
      }
    }

    res.status(201).json({ conversationId: Number(convo.id), conversation: convo });
  } catch (error) {
    next(error);
  }
});

app.get("/api/conversations/:id/messages", requireAuth, (req, res, next) => {
  try {
    const convoId = Number(req.params.id);
    const me = Number(req.session.user.id);
    const convo = db
      .prepare(
        `SELECT
          c.*,
          CASE WHEN c.user_one_id = ? THEN c.user_two_id ELSE c.user_one_id END AS other_user_id,
          CASE WHEN c.user_one_id = ? THEN u2.full_name ELSE u1.full_name END AS other_user_name,
          p.item_name,
          p.item_type,
          p.location,
          p.image_url AS item_image_url,
          p.status AS post_status
         FROM conversations c
         JOIN users u1 ON u1.id = c.user_one_id
         JOIN users u2 ON u2.id = c.user_two_id
         LEFT JOIN posts p ON p.id = c.post_id
         WHERE c.id = ? AND (c.user_one_id = ? OR c.user_two_id = ?)`
      )
      .get(me, me, convoId, me, me);

    if (!convo) throw httpError(404, "Conversation not found.");

    db.prepare(
      "UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?"
    ).run(convoId, me);

    const messages = db
      .prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC")
      .all(convoId);

    res.json({ conversation: convo, messages });
  } catch (error) {
    next(error);
  }
});

app.post("/api/conversations/:id/messages", requireAuth, (req, res, next) => {
  try {
    const convoId = Number(req.params.id);
    const me = Number(req.session.user.id);
    const body = cleanText(req.body.body, 1000);
    if (!body) throw httpError(400, "Message cannot be empty.");

    const convo = db
      .prepare(
        "SELECT * FROM conversations WHERE id = ? AND (user_one_id = ? OR user_two_id = ?)"
      )
      .get(convoId, me, me);
    if (!convo) throw httpError(404, "Conversation not found.");
    if (convo.status === "declined") {
      throw httpError(400, "This conversation was declined.");
    }

    const info = db
      .prepare("INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)")
      .run(convoId, me, body);
    db.prepare("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
      convoId
    );

    res.status(201).json({ messageId: Number(info.lastInsertRowid), message: "Message sent." });
  } catch (error) {
    next(error);
  }
});

app.post("/api/conversations/:id/respond", requireAuth, (req, res, next) => {
  try {
    const convoId = Number(req.params.id);
    const me = Number(req.session.user.id);
    const action = req.body.action;
    if (!["accept", "decline"].includes(action)) {
      throw httpError(400, "Invalid response action.");
    }

    const convo = db
      .prepare(
        "SELECT * FROM conversations WHERE id = ? AND (user_one_id = ? OR user_two_id = ?)"
      )
      .get(convoId, me, me);
    if (!convo) throw httpError(404, "Conversation not found.");
    if (Number(convo.requester_id) === me) {
      throw httpError(400, "You cannot respond to your own message request.");
    }

    const nextStatus = action === "accept" ? "accepted" : "declined";
    db.prepare(
      "UPDATE conversations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
    ).run(nextStatus, convoId);

    res.json({
      status: nextStatus,
      message: action === "accept" ? "Request accepted." : "Request declined."
    });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/conversations/user/:otherUserId", requireAuth, (req, res, next) => {
  try {
    const me = Number(req.session.user.id);
    const otherUserId = Number(req.params.otherUserId);
    if (!otherUserId || otherUserId === me) {
      throw httpError(400, "Invalid user.");
    }
    const userOne = Math.min(me, otherUserId);
    const userTwo = Math.max(me, otherUserId);

    const deletedCount = db.transaction(() => {
      const convos = db
        .prepare("SELECT id FROM conversations WHERE user_one_id = ? AND user_two_id = ?")
        .all(userOne, userTwo);
      if (!convos.length) return 0;
      const deleteMsgs = db.prepare("DELETE FROM messages WHERE conversation_id = ?");
      const deleteConvo = db.prepare("DELETE FROM conversations WHERE id = ?");
      for (const row of convos) {
        deleteMsgs.run(row.id);
        deleteConvo.run(row.id);
      }
      return convos.length;
    })();

    res.json({
      deletedConversations: deletedCount,
      message: deletedCount
        ? "Conversations with user deleted."
        : "No conversations found with this user."
    });
  } catch (error) {
    next(error);
  }
});

// BARANGAY MODULES & STAFF
app.get("/api/announcements", requireAuth, (req, res, next) => {
  try {
    const rows = db
      .prepare(
        `SELECT a.*, u.full_name AS author_name
         FROM announcements a
         LEFT JOIN users u ON u.id = a.created_by
         WHERE a.published = 1 AND (a.expires_at IS NULL OR a.expires_at = '' OR datetime(a.expires_at) > datetime('now'))
         ORDER BY a.pinned DESC, CASE a.severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Moderate' THEN 2 ELSE 3 END, CASE a.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, a.created_at DESC`
      )
      .all();
    res.json({ announcements: rows });
  } catch (e) {
    next(e);
  }
});

app.post("/api/admin/announcements", requireAuth, requireAdmin, contentUpload.fields([{name:"image",maxCount:1},{name:"attachment",maxCount:1}]), (req, res, next) => {
  try {
    const title = cleanText(req.body.title, 160);
    const body = cleanText(req.body.body, 4000);
    const category = cleanText(req.body.category || "General", 50);
    const priority = ["normal", "high", "urgent"].includes(req.body.priority)
      ? req.body.priority
      : "normal";
    const published = req.body.published === false || req.body.published === "0" ? 0 : 1;
    const emergencyType = cleanText(req.body.emergency_type, 80);
    const severity = ["Low", "Moderate", "High", "Critical"].includes(req.body.severity) ? req.body.severity : "Low";
    const expiresAt = cleanText(req.body.expires_at, 40) || null;
    const pinned = req.body.pinned === "on" || req.body.pinned === "1" ? 1 : 0;
    const advisoryUrl = cleanHttpUrl(req.body.advisory_url);
    const imageFile=req.files?.image?.[0], attachmentFile=req.files?.attachment?.[0];
    const imageUrl = imageFile ? `/uploads/${imageFile.filename}` : null;
    const attachmentUrl = attachmentFile ? `/uploads/${attachmentFile.filename}` : null;
    const isEmergency = Boolean(emergencyType);
    if (!title || !body) throw httpError(400, "Enter an announcement title and details.");
    if (expiresAt && Number.isNaN(Date.parse(expiresAt))) throw httpError(400, "Enter a valid expiration date.");
    const finalCategory = isEmergency ? "Emergency Alert" : category;
    const finalPriority = isEmergency ? (severity === "Critical" || severity === "High" ? "urgent" : "high") : priority;
    const id = db.prepare(`INSERT INTO announcements
      (title, body, category, priority, event_date, published, created_by, image_url, attachment_url, advisory_url, emergency_type, severity, expires_at, pinned)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(title, body, finalCategory, finalPriority, cleanText(req.body.event_date, 20) || null, published,
        req.session.user.id, imageUrl, attachmentUrl, advisoryUrl, emergencyType, severity, expiresAt, pinned || (severity === "Critical" ? 1 : 0)).lastInsertRowid;
    if (published) notifyAllUsers(isEmergency ? `🚨 ${severity.toUpperCase()} EMERGENCY ALERT` : "New barangay announcement", title, "announcements");

    res.status(201).json({
      id,
      message: published ? "Announcement published." : "Announcement saved as draft."
    });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/admin/announcements/:id", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const announcementId = Number(req.params.id);
    db.prepare("DELETE FROM announcements WHERE id = ?").run(announcementId);
    res.json({ message: "Announcement deleted." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/barangay-info", requireAuth, (req, res, next) => {
  try {
    res.json({
      info: db.prepare("SELECT * FROM barangay_settings WHERE id = 1").get()
    });
  } catch (e) {
    next(e);
  }
});

app.put("/api/admin/barangay-info", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const fields = [
      "barangay_name",
      "address",
      "facebook_url",
      "instagram_url",
      "website_url",
      "hotline_emergency",
      "hotline_barangay",
      "hotline_police",
      "hotline_health"
    ];
    const urlFields = new Set(["facebook_url", "instagram_url", "website_url"]);

    for (const key of urlFields) {
      if (cleanText(req.body[key] || "") && !cleanHttpUrl(req.body[key])) {
        throw httpError(400, `${key.replace("_url", "")} must be a valid http or https URL.`);
      }
    }

    const vals = fields.map((k) =>
      urlFields.has(k)
        ? cleanHttpUrl(req.body[k])
        : cleanText(req.body[k] || "", k === "address" ? 300 : 180)
    );

    db.prepare(
      `UPDATE barangay_settings
       SET ${fields.map((k) => `${k} = ?`).join(", ")}, updated_at = datetime('now')
       WHERE id = 1`
    ).run(...vals);

    res.json({ message: "Barangay contact information saved." });
  } catch (e) {
    next(e);
  }
});

app.post("/api/incidents", requireAuth, (req, res, next) => {
  try {
    const other = cleanText(req.body.other_party_name, 120);
    const date = cleanText(req.body.incident_date, 20);
    const preferred = cleanText(req.body.preferred_date, 20);
    const description = cleanText(req.body.description, 2500);

    if (!other || !date || !preferred || description.length < 10) {
      throw httpError(400, "Complete all incident report details.");
    }

    const id = db
      .prepare(
        "INSERT INTO incident_reports (reporter_id, other_party_name, incident_date, preferred_date, description) VALUES (?, ?, ?, ?, ?)"
      )
      .run(req.session.user.id, other, date, preferred, description).lastInsertRowid;

    res.status(201).json({ id, message: "Confidential report submitted for barangay review." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/incidents", requireAuth, (req, res, next) => {
  try {
    const isStaff = ["admin", "staff"].includes(req.session.user.role);
    const rows = isStaff
      ? db
          .prepare(
            "SELECT i.*, u.full_name AS reporter_name FROM incident_reports i JOIN users u ON u.id = i.reporter_id ORDER BY i.created_at DESC"
          )
          .all()
      : db
          .prepare("SELECT * FROM incident_reports WHERE reporter_id = ? ORDER BY created_at DESC")
          .all(req.session.user.id);
    res.json({ reports: rows });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/incidents/:id", requireAuth, (req, res, next) => {
  try {
    const incidentId = Number(req.params.id);
    const report = db.prepare("SELECT * FROM incident_reports WHERE id = ?").get(incidentId);
    if (!report) throw httpError(404, "Incident report not found.");

    const isOwner = Number(report.reporter_id) === Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    if (!isAdmin && (!isOwner || report.status !== "pending")) {
      throw httpError(403, "Only your pending reports can be withdrawn.");
    }

    db.prepare("DELETE FROM incident_reports WHERE id = ?").run(incidentId);
    res.json({ message: "Incident report withdrawn." });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/staff/incidents/:id", requireAuth, requireStaff, (req, res, next) => {
  try {
    const incidentId = Number(req.params.id);
    const status = ["pending", "scheduled", "resolved", "referred"].includes(req.body.status)
      ? req.body.status
      : "pending";
    const info = db
      .prepare(
        "UPDATE incident_reports SET status = ?, staff_notes = ?, updated_at = datetime('now') WHERE id = ?"
      )
      .run(status, cleanText(req.body.staff_notes, 1000), incidentId);
    if (!info.changes) throw httpError(404, "Incident report not found.");
    res.json({ message: "Incident report updated." });
  } catch (e) {
    next(e);
  }
});

app.post("/api/appointments", requireAuth, (req, res, next) => {
  try {
    const v = req.body;
    const service = cleanText(v.service_type || v.serviceType, 80);
    const name = cleanText(
      v.full_name || v.fullName || req.session.user.fullName || "Resident",
      120
    );
    const address = cleanText(
      v.address || req.session.user.address || "Barangay Resident",
      300
    );
    const phone = cleanText(
      v.contact_number || v.contactNumber || req.session.user.phone || "N/A",
      40
    );
    const purpose = cleanText(v.purpose, 800);
    const date = cleanText(v.appointment_date || v.appointmentDate, 20);
    const time = cleanText(v.appointment_time || v.appointmentTime, 20);

    if (!service || !purpose || !date || !time) {
      throw httpError(400, "Complete all appointment fields.");
    }

    const occupied = db
      .prepare(
        "SELECT id FROM service_appointments WHERE appointment_date = ? AND appointment_time = ? AND status NOT IN ('rejected', 'released', 'completed', 'cancelled')"
      )
      .get(date, time);
    if (occupied) {
      throw httpError(409, "That appointment time is already reserved. Please choose another slot.");
    }

    const id = db
      .prepare(
        "INSERT INTO service_appointments (user_id, service_type, full_name, address, contact_number, purpose, appointment_date, appointment_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(req.session.user.id, service, name, address, phone, purpose, date, time).lastInsertRowid;

    notifyAdmins(
      "New document / appointment request",
      `${name} requested ${service} (${date} at ${time}): ${purpose}`,
      "appointments"
    );

    res.status(201).json({ id, message: "Appointment request submitted." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/appointments", requireAuth, (req, res, next) => {
  try {
    const staff = ["admin", "staff"].includes(req.session.user.role);
    const rows = staff
      ? db
          .prepare(
            "SELECT a.*, u.full_name AS requester FROM service_appointments a JOIN users u ON u.id = a.user_id ORDER BY a.appointment_date, a.appointment_time"
          )
          .all()
      : db
          .prepare("SELECT * FROM service_appointments WHERE user_id = ? ORDER BY created_at DESC")
          .all(req.session.user.id);
    res.json({ appointments: rows });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/appointments/:id/cancel", requireAuth, (req, res, next) => {
  try {
    const apptId = Number(req.params.id);
    const appt = db.prepare("SELECT * FROM service_appointments WHERE id = ?").get(apptId);
    if (!appt) throw httpError(404, "Appointment not found.");

    if (Number(appt.user_id) !== Number(req.session.user.id) && req.session.user.role !== "admin") {
      throw httpError(403, "Not allowed to cancel this appointment.");
    }
    if (!["pending", "approved", "for_release", "ready"].includes(appt.status)) {
      throw httpError(400, "This appointment can no longer be cancelled.");
    }

    db.prepare("UPDATE service_appointments SET status = 'cancelled' WHERE id = ?").run(apptId);
    res.json({ message: "Appointment cancelled." });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/staff/appointments/:id", requireAuth, requireStaff, (req, res, next) => {
  try {
    const apptId = Number(req.params.id);
    const appt = db.prepare("SELECT * FROM service_appointments WHERE id = ?").get(apptId);
    if (!appt) throw httpError(404, "Appointment not found.");

    const allowed = [
      "pending",
      "approved",
      "ready",
      "for_release",
      "completed",
      "released",
      "rejected",
      "cancelled"
    ];
    const status = allowed.includes(req.body.status) ? req.body.status : appt.status;
    const releaseDate = cleanText(req.body.release_date || req.body.releaseDate || "", 30);
    const releaseTime = cleanText(req.body.release_time || req.body.releaseTime || "", 30);
    const pickupLocation = cleanText(
      req.body.pickup_location || req.body.pickupLocation || "Barangay Hall",
      160
    );
    const rawNotes = cleanText(req.body.staff_notes, 1000);

    if (["approved", "ready", "for_release"].includes(status) && (!releaseDate || !releaseTime)) {
      throw httpError(400, "Set a release date and time before approving the request.");
    }

    const releaseSummary =
      releaseDate && releaseTime
        ? `Release: ${releaseDate} at ${releaseTime}. Pick up at ${pickupLocation}.`
        : "";
    const finalNotes =
      [releaseSummary, rawNotes].filter(Boolean).join(" ") || appt.staff_notes || null;

    db.prepare(
      `UPDATE service_appointments
       SET status = ?, release_date = ?, release_time = ?, pickup_location = ?, staff_notes = ?
       WHERE id = ?`
    ).run(
      status,
      releaseDate || appt.release_date || null,
      releaseTime || appt.release_time || null,
      pickupLocation || appt.pickup_location || "Barangay Hall",
      finalNotes,
      apptId
    );

    addNotification(
      appt.user_id,
      `Appointment ${status.replace(/_/g, " ")}`,
      ["approved", "ready", "for_release", "completed", "released"].includes(status)
        ? `Your ${appt.service_type} request was ${status.replace(/_/g, " ")}. ${
            releaseSummary || "Check your appointment record for pickup schedule."
          }`
        : `Your ${appt.service_type} request was marked ${status.replace(/_/g, " ")}${
            rawNotes ? `: ${rawNotes}` : "."
          }`,
      "appointments"
    );

    res.json({ message: "Appointment status updated.", staff_notes: finalNotes });
  } catch (e) {
    next(e);
  }
});

app.post("/api/concerns", requireAuth, postUpload.single("image"), (req, res, next) => {
  try {
    const category = cleanText(req.body.category || "General", 60);
    const title = cleanText(req.body.title, 160);
    const description = cleanText(req.body.description, 2500);
    const location = cleanText(req.body.location, 200);

    if (!title || description.length < 8 || !location) {
      throw httpError(400, "Enter a title, details, and location.");
    }

    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const id = db
      .prepare(
        "INSERT INTO community_concerns (user_id, category, title, description, location, image_url) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(req.session.user.id, category, title, description, location, imageUrl).lastInsertRowid;

    res.status(201).json({ id, message: "Community concern submitted." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/concerns", requireAuth, (req, res, next) => {
  try {
    const staff = ["admin", "staff"].includes(req.session.user.role);
    const rows = staff
      ? db
          .prepare(
            "SELECT c.*, u.full_name AS author FROM community_concerns c JOIN users u ON u.id = c.user_id ORDER BY c.created_at DESC"
          )
          .all()
      : db
          .prepare(
            "SELECT c.*, u.full_name AS author FROM community_concerns c JOIN users u ON u.id = c.user_id WHERE c.user_id = ? OR c.status IN ('in_progress', 'resolved') ORDER BY c.created_at DESC"
          )
          .all(req.session.user.id);
    res.json({ concerns: rows });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/concerns/:id", requireAuth, (req, res, next) => {
  try {
    const concernId = Number(req.params.id);
    const concern = db.prepare("SELECT * FROM community_concerns WHERE id = ?").get(concernId);
    if (!concern) throw httpError(404, "Concern not found.");

    const isOwner = Number(concern.user_id) === Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    if (!isOwner && !isAdmin) throw httpError(403, "Not allowed to delete this concern.");

    db.prepare("DELETE FROM community_concerns WHERE id = ?").run(concernId);
    res.json({ message: "Concern deleted." });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/staff/concerns/:id", requireAuth, requireStaff, (req, res, next) => {
  try {
    const concernId = Number(req.params.id);
    const status = ["submitted", "in_progress", "resolved", "referred", "closed"].includes(
      req.body.status
    )
      ? req.body.status
      : "submitted";
    const info = db
      .prepare(
        "UPDATE community_concerns SET status = ?, staff_response = ?, updated_at = datetime('now') WHERE id = ?"
      )
      .run(status, cleanText(req.body.staff_response, 1000), concernId);
    if (!info.changes) throw httpError(404, "Concern not found.");
    res.json({ message: "Concern updated." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/groups", requireAuth, (req, res, next) => {
  try {
    const groups = db
      .prepare(
        `SELECT g.*, u.full_name AS creator,
          (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count,
          EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.id AND m.user_id = ?) AS joined, EXISTS (SELECT 1 FROM group_join_requests r WHERE r.group_id=g.id AND r.user_id=? AND r.status='pending') AS requested
         FROM community_groups g
         LEFT JOIN users u ON u.id = g.created_by
         WHERE g.approval_status='approved' OR ?='admin' OR g.created_by=?
         ORDER BY CASE WHEN g.approval_status='pending' THEN 0 ELSE 1 END, g.name`
      )
      .all(req.session.user.id, req.session.user.id, req.session.user.role, req.session.user.id);
    res.json({ groups });
  } catch (e) {
    next(e);
  }
});

app.post("/api/groups", requireAuth, contentUpload.fields([{name:"image",maxCount:1}]), (req, res, next) => {
  try {
    const name = cleanText(req.body.name, 100);
    const description = cleanText(req.body.description, 500);
    if (!name) throw httpError(400, "Group name is required.");

    const imageUrl=req.files?.image?.[0] ? `/uploads/${req.files.image[0].filename}` : null;
    const approved = req.session.user.role === "admin" ? 1 : 0;
    const id = db.prepare("INSERT INTO community_groups (name, description, created_by, image_url, approval_status, reviewed_by, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ?=1 THEN datetime('now') ELSE NULL END)")
      .run(name, description, req.session.user.id, imageUrl, approved ? "approved" : "pending", approved ? req.session.user.id : null, approved).lastInsertRowid;
    if (!approved) addNotification(req.session.user.id, "Group submitted for approval", "Your community group will appear after an administrator approves it.", "groups");
    if (approved) db.prepare("INSERT OR IGNORE INTO group_members(group_id,user_id) VALUES(?,?)").run(id, req.session.user.id);
    res.status(201).json({ id, message: approved ? "Community group created." : "Group submitted for administrator approval." });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/admin/groups/:id/approval", requireAuth, requireAdmin, (req,res,next)=>{
  try {
    const status=req.body.status;
    if(!["approved","rejected"].includes(status)) throw httpError(400,"Choose approve or reject.");
    const result=db.prepare("UPDATE community_groups SET approval_status=?, reviewed_by=?, reviewed_at=datetime('now') WHERE id=? AND approval_status='pending'").run(status,req.session.user.id,Number(req.params.id));
    if(!result.changes) throw httpError(404,"Pending group request not found.");
    const group=db.prepare("SELECT created_by,name FROM community_groups WHERE id=?").get(Number(req.params.id));
    if(status === "approved" && group?.created_by) db.prepare("INSERT OR IGNORE INTO group_members(group_id,user_id) VALUES(?,?)").run(Number(req.params.id),group.created_by);
    if(group?.created_by) addNotification(group.created_by, "Community group review", status==="approved"?`${group.name} was approved.`:`${group.name} was not approved.`, "groups");
    res.json({message:`Group ${status}.`});
  } catch(e){next(e);}
});

app.post("/api/groups/:id/join", requireAuth, (req, res, next) => {
  try {
    const groupId=Number(req.params.id);
    db.prepare("INSERT INTO group_join_requests (group_id,user_id,status) VALUES (?,?,'pending') ON CONFLICT(group_id,user_id) DO UPDATE SET status='pending',created_at=datetime('now'),reviewed_by=NULL,reviewed_at=NULL").run(groupId,req.session.user.id);
    const group=db.prepare("SELECT name,created_by FROM community_groups WHERE id=?").get(groupId);
    if(!group) throw httpError(404,"Group not found.");
    if(group.created_by) db.prepare("INSERT INTO notifications (user_id,title,message,link) VALUES (?,?,?,?)").run(group.created_by,"Group membership request",`${req.session.user.fullName||"A resident"} requested to join ${group.name}.`,`groups`);
    res.json({message:"Membership request sent to the group administrators."});
  } catch(e){next(e);}
});
app.post("/api/groups/:id/membership/:requestId", requireAuth, (req,res,next)=>{
  try {
    const groupId=Number(req.params.id), requestId=Number(req.params.requestId), status=req.body.status;
    if(!["approved","rejected"].includes(status)) throw httpError(400,"Invalid membership decision.");
    const group=db.prepare("SELECT created_by FROM community_groups WHERE id=?").get(groupId);
    const isMod=db.prepare("SELECT 1 FROM group_moderators WHERE group_id=? AND user_id=?").get(groupId,req.session.user.id);
    if(req.session.user.role!=="admin" && Number(group?.created_by)!==Number(req.session.user.id) && !isMod) throw httpError(403,"Group administrator access required.");
    const request=db.prepare("SELECT * FROM group_join_requests WHERE id=? AND group_id=? AND status='pending'").get(requestId,groupId);
    if(!request) throw httpError(404,"Pending membership request not found.");
    db.prepare("UPDATE group_join_requests SET status=?,reviewed_by=?,reviewed_at=datetime('now') WHERE id=?").run(status,req.session.user.id,requestId);
    if(status==='approved') db.prepare("INSERT OR IGNORE INTO group_members(group_id,user_id) VALUES(?,?)").run(groupId,request.user_id);
    db.prepare("INSERT INTO notifications(user_id,title,message,link) VALUES(?,?,?,?)").run(request.user_id,"Group membership update",status==='approved'?"Your group membership request was approved.":"Your group membership request was declined.","groups");
    res.json({message:`Membership request ${status}.`});
  }catch(e){next(e);}
});
app.get("/api/groups/:id/members", requireAuth, (req,res,next)=>{
 try { const groupId=Number(req.params.id), group=db.prepare("SELECT created_by FROM community_groups WHERE id=?").get(groupId); const isMod=db.prepare("SELECT 1 FROM group_moderators WHERE group_id=? AND user_id=?").get(groupId,req.session.user.id); if(req.session.user.role!=="admin"&&Number(group?.created_by)!==Number(req.session.user.id)&&!isMod) throw httpError(403,"Group administrator access required."); const members=db.prepare("SELECT u.id,u.full_name,m.joined_at,EXISTS(SELECT 1 FROM group_moderators gm WHERE gm.group_id=m.group_id AND gm.user_id=m.user_id) AS moderator FROM group_members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY u.full_name").all(groupId); const requests=db.prepare("SELECT r.id,u.full_name,r.created_at FROM group_join_requests r JOIN users u ON u.id=r.user_id WHERE r.group_id=? AND r.status='pending' ORDER BY r.created_at").all(groupId); res.json({members,requests}); }catch(e){next(e);}
});
app.delete("/api/groups/:id/members/:userId", requireAuth, (req,res,next)=>{
 try { const groupId=Number(req.params.id), userId=Number(req.params.userId), group=db.prepare("SELECT created_by FROM community_groups WHERE id=?").get(groupId), isMod=db.prepare("SELECT 1 FROM group_moderators WHERE group_id=? AND user_id=?").get(groupId,req.session.user.id); if(req.session.user.role!=="admin"&&Number(group?.created_by)!==Number(req.session.user.id)&&!isMod) throw httpError(403,"Group administrator access required."); db.prepare("DELETE FROM group_members WHERE group_id=? AND user_id=?").run(groupId,userId); db.prepare("DELETE FROM group_moderators WHERE group_id=? AND user_id=?").run(groupId,userId); res.json({message:"Member removed."}); }catch(e){next(e);}
});
app.post("/api/groups/:id/posts/:postId/comments", requireAuth, (req,res,next)=>{
 try { const groupId=Number(req.params.id), postId=Number(req.params.postId), body=cleanText(req.body.body,800); requireGroupMember(groupId, req.session.user); const post=db.prepare("SELECT id FROM group_posts WHERE id=? AND group_id=?").get(postId,groupId); if(!post) throw httpError(404,"Group post not found."); if(!body) throw httpError(400,"Enter a comment."); db.prepare("INSERT INTO group_comments(post_id,user_id,body) VALUES(?,?,?)").run(postId,req.session.user.id,body); res.status(201).json({message:"Comment added."}); }catch(e){next(e);}
});
app.post("/api/groups/:id/moderators", requireAuth, (req,res,next)=>{
  try { const groupId=Number(req.params.id), userId=Number(req.body.user_id), group=db.prepare("SELECT created_by FROM community_groups WHERE id=?").get(groupId), isMod=db.prepare("SELECT 1 FROM group_moderators WHERE group_id=? AND user_id=?").get(groupId,req.session.user.id); if(req.session.user.role!=="admin"&&Number(group?.created_by)!==Number(req.session.user.id)&&!isMod) throw httpError(403,"Group administrator access required."); if(!db.prepare("SELECT 1 FROM group_members WHERE group_id=? AND user_id=?").get(groupId,userId)) throw httpError(400,"Only group members can be moderators."); db.prepare("INSERT OR IGNORE INTO group_moderators(group_id,user_id) VALUES(?,?)").run(groupId,userId); res.json({message:"Group moderator added."}); }
  catch(e){next(e);}
});
app.post("/api/groups/:id/events", requireAuth, (req,res,next)=>{
  try { const groupId=Number(req.params.id), title=cleanText(req.body.title,140), eventAt=cleanText(req.body.event_at,40); requireGroupMember(groupId, req.session.user); if(!title||!eventAt||Number.isNaN(Date.parse(eventAt))) throw httpError(400,"Enter an event title and valid date."); db.prepare("INSERT INTO group_events(group_id,title,details,event_at,created_by) VALUES(?,?,?,?,?)").run(groupId,title,cleanText(req.body.details,1000),eventAt,req.session.user.id); res.status(201).json({message:"Group event scheduled."}); }
  catch(e){next(e);}
});
app.get("/api/groups/:id/events", requireAuth, (req,res,next)=>{ try{const groupId=Number(req.params.id); requireGroupMember(groupId, req.session.user); res.json({events:db.prepare("SELECT * FROM group_events WHERE group_id=? ORDER BY event_at").all(groupId)});}catch(e){next(e);} });
app.get("/api/groups/posts/:postId/comments", requireAuth, (req,res,next)=>{ try{const post=db.prepare("SELECT id,group_id FROM group_posts WHERE id=?").get(Number(req.params.postId)); if(!post) throw httpError(404,"Group post not found."); requireGroupMember(post.group_id, req.session.user); const comments=db.prepare("SELECT c.*,u.full_name AS author,(SELECT COUNT(*) FROM group_comment_reactions r WHERE r.comment_id=c.id) AS reaction_count FROM group_comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=? ORDER BY c.created_at").all(Number(req.params.postId));res.json({comments});}catch(e){next(e);} });
app.post("/api/groups/comments/:commentId/react", requireAuth, (req,res,next)=>{ try{const comment=db.prepare("SELECT c.id,p.group_id FROM group_comments c JOIN group_posts p ON p.id=c.post_id WHERE c.id=?").get(Number(req.params.commentId)); if(!comment) throw httpError(404,"Group comment not found."); requireGroupMember(comment.group_id, req.session.user); db.prepare("INSERT OR IGNORE INTO group_comment_reactions(comment_id,user_id,reaction) VALUES(?,?,?)").run(Number(req.params.commentId),req.session.user.id,cleanText(req.body.reaction||"like",20));res.json({message:"Comment reaction added."});}catch(e){next(e);} });
app.post("/api/groups/posts/:postId/react", requireAuth, (req,res,next)=>{ try{const postId=Number(req.params.postId), post=db.prepare("SELECT group_id FROM group_posts WHERE id=?").get(postId); if(!post) throw httpError(404,"Group post not found."); requireGroupMember(post.group_id, req.session.user); db.prepare("INSERT OR IGNORE INTO group_post_reactions(post_id,user_id,reaction) VALUES(?,?,?)").run(postId,req.session.user.id,cleanText(req.body.reaction||"like",20)); res.json({message:"Reaction added."});}catch(e){next(e);} });
app.post("/api/groups/posts/:postId/report", requireAuth, (req,res,next)=>{ try{const postId=Number(req.params.postId), post=db.prepare("SELECT group_id FROM group_posts WHERE id=?").get(postId); if(!post) throw httpError(404,"Group post not found."); requireGroupMember(post.group_id, req.session.user); const reason=cleanText(req.body.reason,300); if(!reason) throw httpError(400,"Enter a report reason."); db.prepare("INSERT INTO group_post_reports(post_id,reporter_id,reason) VALUES(?,?,?)").run(postId,req.session.user.id,reason); res.json({message:"Report sent to moderators."});}catch(e){next(e);} });

app.post("/api/groups/:id/leave", requireAuth, (req, res, next) => {
  try {
    const groupId = Number(req.params.id);
    db.prepare("DELETE FROM group_members WHERE group_id = ? AND user_id = ?").run(
      groupId,
      req.session.user.id
    );
    db.prepare("DELETE FROM group_moderators WHERE group_id = ? AND user_id = ?").run(groupId, req.session.user.id);
    res.json({ message: "You left the group." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/groups/:id/posts", requireAuth, (req, res, next) => {
  try {
    const groupId = Number(req.params.id);
    const member = db
      .prepare("SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?")
      .get(groupId, req.session.user.id);
    if (!member && req.session.user.role !== "admin") {
      throw httpError(403, "Join this group to view its discussions.");
    }
    const posts = db
      .prepare(
        "SELECT p.*, u.full_name AS author FROM group_posts p JOIN users u ON u.id = p.user_id WHERE p.group_id = ? ORDER BY p.created_at DESC"
      )
      .all(groupId);
    res.json({ posts });
  } catch (e) {
    next(e);
  }
});

app.post("/api/groups/:id/posts", requireAuth, contentUpload.fields([{name:"image",maxCount:1},{name:"document",maxCount:1}]), (req, res, next) => {
  try {
    const groupId = Number(req.params.id);
    const body = cleanText(req.body.body, 1500);
    if (!body) throw httpError(400, "Write a message first.");

    const member = db
      .prepare("SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?")
      .get(groupId, req.session.user.id);
    if (!member && req.session.user.role !== "admin") {
      throw httpError(403, "Join the group before posting.");
    }

    const imageUrl=req.files?.image?.[0] ? `/uploads/${req.files.image[0].filename}` : null;
    const documentUrl=req.files?.document?.[0] ? `/uploads/${req.files.document[0].filename}` : null;
    const postType= req.body.post_type === "announcement" ? "announcement" : "discussion";
    const postResult = db.prepare("INSERT INTO group_posts (group_id, user_id, body, image_url, document_url, post_type) VALUES (?, ?, ?, ?, ?, ?)").run(groupId, req.session.user.id, body, imageUrl, documentUrl, postType);
    if(postType === "announcement") {
      const groupName=db.prepare("SELECT name FROM community_groups WHERE id=?").get(groupId)?.name || "Community group";
      const members=db.prepare("SELECT user_id FROM group_members WHERE group_id=? AND user_id<>?").all(groupId,req.session.user.id);
      for(const memberRow of members) addNotification(memberRow.user_id,`New ${groupName} announcement`,body.slice(0,180),`group-post:${groupId}:${postResult.lastInsertRowid}`);
    }
    res.status(201).json({ message: postType === "announcement" ? "Group announcement posted and members notified." : "Message posted." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/transport", requireAuth, (req, res, next) => {
  try {
    res.json({ todas: db.prepare("SELECT t.*, u.full_name AS owner_name FROM toda_status t LEFT JOIN users u ON u.id=t.owner_user_id ORDER BY t.toda_name").all() });
  } catch (e) {
    next(e);
  }
});

app.post("/api/staff/transport", requireAuth, requireStaff, (req, res, next) => {
  try {
    const name = cleanText(req.body.toda_name, 100);
    const available = Number(req.body.available_units);
    const total = Number(req.body.total_units);

    if (!name || !Number.isInteger(available) || !Number.isInteger(total) || available < 0 || total < available) {
      throw httpError(400, "Enter valid TODA name and unit counts.");
    }

    const contactName=cleanText(req.body.contact_name,100), contactPhone=cleanText(req.body.contact_phone,40);
    const routes=cleanText(req.body.routes,500), wait=Number(req.body.wait_minutes||0);
    const terminalAddress=cleanText(req.body.terminal_address,240);
    const latitude=req.body.latitude===""?null:Number(req.body.latitude), longitude=req.body.longitude===""?null:Number(req.body.longitude);
    const ownerId=Number(req.body.owner_user_id)||null;
    if(!Number.isInteger(wait)||wait<0||wait>600) throw httpError(400,"Enter a valid estimated wait in minutes.");
    db.prepare(`INSERT INTO toda_status (toda_name,available_units,total_units,updated_by,contact_name,contact_phone,routes,wait_minutes,terminal_address,latitude,longitude,owner_user_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(toda_name) DO UPDATE SET available_units=excluded.available_units,total_units=excluded.total_units,updated_by=excluded.updated_by,contact_name=excluded.contact_name,contact_phone=excluded.contact_phone,routes=excluded.routes,wait_minutes=excluded.wait_minutes,terminal_address=excluded.terminal_address,latitude=excluded.latitude,longitude=excluded.longitude,owner_user_id=COALESCE(excluded.owner_user_id,toda_status.owner_user_id),updated_at=datetime('now')`)
      .run(name,available,total,req.session.user.id,contactName,contactPhone,routes,wait,terminalAddress,Number.isFinite(latitude)?latitude:null,Number.isFinite(longitude)?longitude:null,ownerId);
    const saved=db.prepare("SELECT id FROM toda_status WHERE toda_name=? COLLATE NOCASE").get(name);
    db.prepare("INSERT INTO toda_availability_history (toda_id,available_units,total_units,wait_minutes,updated_by) VALUES (?,?,?,?,?)").run(saved.id,available,total,wait,req.session.user.id);
    res.json({ message: "Transportation availability updated and recorded in history." });
  } catch (e) {
    next(e);
  }
});


app.patch("/api/transport/:id/availability", requireAuth, (req,res,next) => {
  try {
    const id=Number(req.params.id), row=db.prepare("SELECT * FROM toda_status WHERE id=?").get(id);
    if(!row) throw httpError(404,"TODA terminal not found.");
    if(req.session.user.role!=="admin" && Number(row.owner_user_id)!==Number(req.session.user.id)) throw httpError(403,"Only the authorized TODA representative can update this terminal.");
    const available=Number(req.body.available_units), total=Number(req.body.total_units), wait=Number(req.body.wait_minutes||0);
    if(!Number.isInteger(available)||!Number.isInteger(total)||available<0||total<available||!Number.isInteger(wait)||wait<0) throw httpError(400,"Enter valid availability and waiting time.");
    db.prepare("UPDATE toda_status SET available_units=?,total_units=?,wait_minutes=?,contact_name=?,contact_phone=?,routes=?,updated_by=?,updated_at=datetime('now') WHERE id=?").run(available,total,wait,cleanText(req.body.contact_name ?? row.contact_name,100),cleanText(req.body.contact_phone ?? row.contact_phone,40),cleanText(req.body.routes ?? row.routes,500),req.session.user.id,id);
    db.prepare("INSERT INTO toda_availability_history (toda_id,available_units,total_units,wait_minutes,updated_by) VALUES (?,?,?,?,?)").run(id,available,total,wait,req.session.user.id);
    res.json({message:"TODA availability updated."});
  } catch(e){next(e);}
});
app.get("/api/transport/:id/history", requireAuth, (req,res,next)=>{
  try { res.json({history:db.prepare("SELECT h.*,u.full_name AS updated_by_name FROM toda_availability_history h LEFT JOIN users u ON u.id=h.updated_by WHERE h.toda_id=? ORDER BY h.recorded_at DESC LIMIT 100").all(Number(req.params.id))}); }
  catch(e){next(e);}
});

app.delete("/api/staff/transport/:id", requireAuth, requireStaff, (req, res, next) => {
  try {
    const todaId = Number(req.params.id);
    const info = db.prepare("DELETE FROM toda_status WHERE id = ?").run(todaId);
    if (!info.changes) throw httpError(404, "TODA record not found.");
    res.json({ message: "TODA record removed." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/staff/directory", requireAuth, (req, res, next) => {
  try {
    const rows = db
      .prepare(
        "SELECT u.id, u.full_name, p.position, p.active, p.approval_status FROM staff_profiles p JOIN users u ON u.id = p.user_id WHERE p.active = 1 AND p.approval_status = 'approved' ORDER BY u.full_name"
      )
      .all();
    res.json({ staff: rows });
  } catch (e) {
    next(e);
  }
});

app.get("/api/admin/staff/requests", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const requests = db
      .prepare(
        `SELECT u.id AS user_id, u.full_name, u.email, u.created_at AS registered_at,
                p.position, p.request_note, p.approval_status, p.active, p.reviewed_at
         FROM staff_profiles p
         JOIN users u ON u.id = p.user_id
         WHERE p.approval_status IN ('pending', 'rejected')
         ORDER BY CASE p.approval_status WHEN 'pending' THEN 0 ELSE 1 END, u.id DESC`
      )
      .all();
    res.json({ requests });
  } catch (e) {
    next(e);
  }
});

app.post("/api/admin/staff/requests/:userId/decision", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const targetUserId = Number(req.params.userId);
    const decision = req.body.decision;
    if (!["approve", "reject"].includes(decision)) {
      throw httpError(400, "Choose approve or reject.");
    }

    const targetUser = db
      .prepare("SELECT id, full_name, role FROM users WHERE id = ?")
      .get(targetUserId);
    if (!targetUser) throw httpError(404, "User account not found.");

    const profile = db
      .prepare("SELECT * FROM staff_profiles WHERE user_id = ?")
      .get(targetUserId);
    if (!profile) throw httpError(404, "Staff registration request not found.");

    const nextStatus = decision === "approve" ? "approved" : "rejected";
    const nextActive = decision === "approve" ? 1 : 0;
    const position = cleanText(req.body.position || profile.position || "Barangay Staff", 100);

    db.transaction(() => {
      db.prepare(
        `UPDATE staff_profiles
         SET position = ?, active = ?, approval_status = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
         WHERE user_id = ?`
      ).run(position, nextActive, nextStatus, req.session.user.id, targetUserId);

      if (decision === "approve" && targetUser.role !== "admin") {
        db.prepare("UPDATE users SET role = 'staff' WHERE id = ?").run(targetUserId);
      } else if (decision === "reject" && targetUser.role === "staff") {
        db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(targetUserId);
      }
    })();

    addNotification(
      targetUserId,
      decision === "approve" ? "Staff access approved" : "Staff access rejected",
      decision === "approve"
        ? `Your Barangay Staff request (${position}) has been approved. You can now log in to access staff tools.`
        : `Your Barangay Staff request (${position}) was not approved by the admin.`,
      "account"
    );

    res.json({
      message:
        decision === "approve"
          ? `Staff account approved for ${targetUser.full_name}.`
          : `Staff account request rejected for ${targetUser.full_name}.`
    });
  } catch (e) {
    next(e);
  }
});

app.post("/api/admin/staff", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const userId = Number(req.body.user_id);
    const targetUser = db.prepare("SELECT id, role FROM users WHERE id = ?").get(userId);
    if (!targetUser) throw httpError(404, "Resident account not found.");

    const position = cleanText(req.body.position || "Barangay Staff", 100);

    db.transaction(() => {
      db.prepare(
        `INSERT INTO staff_profiles (user_id, position, active, approval_status, reviewed_by, reviewed_at, updated_at)
         VALUES (?, ?, 1, 'approved', ?, datetime('now'), datetime('now'))
         ON CONFLICT (user_id) DO UPDATE SET
           position = excluded.position,
           active = 1,
           approval_status = 'approved',
           reviewed_by = excluded.reviewed_by,
           reviewed_at = datetime('now'),
           updated_at = datetime('now')`
      ).run(userId, position, req.session.user.id);

      if (targetUser.role !== "admin") {
        db.prepare("UPDATE users SET role = 'staff' WHERE id = ?").run(userId);
      }
    })();

    res.json({ message: "Staff access granted." });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/admin/staff/:userId/deactivate", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const targetUserId = Number(req.params.userId);
    const targetUser = db.prepare("SELECT id, role FROM users WHERE id = ?").get(targetUserId);
    const info = db
      .prepare(
        "UPDATE staff_profiles SET active = 0, updated_at = datetime('now') WHERE user_id = ?"
      )
      .run(targetUserId);
    if (!info.changes) throw httpError(404, "Staff profile not found.");

    if (targetUser && targetUser.role === "staff") {
      db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(targetUserId);
    }
    res.json({ message: "Staff access deactivated." });
  } catch (e) {
    next(e);
  }
});

app.get("/api/staff/schedules", requireAuth, (req, res, next) => {
  try {
    const includeAll =
      req.query.all === "1" && ["admin", "staff"].includes(req.session.user.role);
    const rows = includeAll
      ? db
          .prepare(
            `SELECT a.*, u.full_name, p.position
             FROM staff_availability a
             JOIN users u ON u.id = a.user_id
             LEFT JOIN staff_profiles p ON p.user_id = u.id
             ORDER BY a.work_date DESC, a.start_time DESC, a.id DESC`
          )
          .all()
      : db
          .prepare(
            `SELECT a.*, u.full_name, p.position
             FROM staff_availability a
             JOIN users u ON u.id = a.user_id
             JOIN staff_profiles p ON p.user_id = u.id
             WHERE p.active = 1 AND p.approval_status = 'approved' AND a.status = 'available'
               AND (u.id = ? OR a.work_date > date('now', '+8 hours')
                    OR (a.work_date = date('now', '+8 hours') AND a.end_time > time('now', '+8 hours')))
             ORDER BY a.work_date, a.start_time`
          )
          .all(req.session.user.id);
    res.json({ schedules: rows });
  } catch (e) {
    next(e);
  }
});

app.post("/api/staff/schedules", requireAuth, requireStaff, (req, res, next) => {
  try {
    const date = cleanText(req.body.work_date, 20);
    const start = cleanText(req.body.start_time, 10);
    const end = cleanText(req.body.end_time, 10);
    const note = cleanText(req.body.note, 250);
    const status = ["available", "unavailable", "cancelled"].includes(req.body.status)
      ? req.body.status
      : "available";

    if (!date || !start || !end || end <= start) {
      throw httpError(400, "Enter a valid date and time range.");
    }

    const info = db
      .prepare(
        "INSERT INTO staff_availability (user_id, work_date, start_time, end_time, note, status) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(req.session.user.id, date, start, end, note, status);

    res.status(201).json({ id: Number(info.lastInsertRowid), message: "Schedule saved." });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/staff/schedules/:id", requireAuth, requireStaff, (req, res, next) => {
  try {
    const scheduleId = Number(req.params.id);
    const shift = db.prepare("SELECT * FROM staff_availability WHERE id = ?").get(scheduleId);
    if (!shift) throw httpError(404, "Schedule entry not found.");

    const isOwner = Number(shift.user_id) === Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    if (!isOwner && !isAdmin) throw httpError(403, "Not allowed to edit this schedule.");

    const date = req.body.work_date !== undefined ? cleanText(req.body.work_date, 20) : shift.work_date;
    const start = req.body.start_time !== undefined ? cleanText(req.body.start_time, 10) : shift.start_time;
    const end = req.body.end_time !== undefined ? cleanText(req.body.end_time, 10) : shift.end_time;
    const note = req.body.note !== undefined ? cleanText(req.body.note, 250) : shift.note || "";
    const status =
      req.body.status !== undefined && ["available", "unavailable", "cancelled"].includes(req.body.status)
        ? req.body.status
        : shift.status;

    if (!date || !start || !end || end <= start) {
      throw httpError(400, "Enter a valid date and time range.");
    }

    db.prepare(
      `UPDATE staff_availability
       SET work_date = ?, start_time = ?, end_time = ?, note = ?, status = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(date, start, end, note, status, scheduleId);

    res.json({ message: "Schedule updated." });
  } catch (e) {
    next(e);
  }
});

app.delete("/api/staff/schedules/:id", requireAuth, requireStaff, (req, res, next) => {
  try {
    const scheduleId = Number(req.params.id);
    const shift = db.prepare("SELECT * FROM staff_availability WHERE id = ?").get(scheduleId);
    if (!shift) throw httpError(404, "Schedule entry not found.");

    const isOwner = Number(shift.user_id) === Number(req.session.user.id);
    const isAdmin = req.session.user.role === "admin";
    if (!isOwner && !isAdmin) throw httpError(403, "Not allowed to remove this schedule.");

    db.prepare("DELETE FROM staff_availability WHERE id = ?").run(scheduleId);
    res.json({ message: "Schedule entry removed." });
  } catch (e) {
    next(e);
  }
});

app.post("/api/staff/attendance", requireAuth, requireStaff, (req, res, next) => {
  try {
    const action = req.body.action;
    if (action === "in") {
      const open = db
        .prepare("SELECT id FROM staff_attendance WHERE user_id = ? AND clock_out IS NULL")
        .get(req.session.user.id);
      if (open) throw httpError(409, "You already have an open attendance session.");

      db.prepare("INSERT INTO staff_attendance (user_id, note) VALUES (?, ?)").run(
        req.session.user.id,
        cleanText(req.body.note, 250)
      );
      return res.json({ message: "Attendance clocked in." });
    }

    if (action === "out") {
      const open = db
        .prepare(
          "SELECT id FROM staff_attendance WHERE user_id = ? AND clock_out IS NULL ORDER BY id DESC LIMIT 1"
        )
        .get(req.session.user.id);
      if (!open) throw httpError(409, "No active attendance session.");

      db.prepare("UPDATE staff_attendance SET clock_out = datetime('now') WHERE id = ?").run(open.id);
      return res.json({ message: "Attendance clocked out." });
    }

    throw httpError(400, "Choose clock in or clock out.");
  } catch (e) {
    next(e);
  }
});

app.get("/api/staff/attendance", requireAuth, requireStaff, (req, res, next) => {
  try {
    res.json({
      attendance: db
        .prepare("SELECT * FROM staff_attendance WHERE user_id = ? ORDER BY id DESC LIMIT 30")
        .all(req.session.user.id)
    });
  } catch (e) {
    next(e);
  }
});

app.get("/api/admin/staff/attendance", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const logs = db
      .prepare(
        `SELECT a.*, u.full_name, p.position
         FROM staff_attendance a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN staff_profiles p ON p.user_id = u.id
         ORDER BY a.id DESC LIMIT 100`
      )
      .all();
    res.json({ attendance: logs });
  } catch (e) {
    next(e);
  }
});

app.get("/api/admin/assistance/programs", requireAuth, requireAdmin, (req, res, next) => {
  try { res.json({ programs: db.prepare("SELECT * FROM assistance_programs ORDER BY created_at DESC").all() }); } catch (e) { next(e); }
});

app.post("/api/admin/assistance/programs", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const name = cleanText(req.body.program_name, 120);
    const category = cleanText(req.body.category || "General", 60);
    if (!name) throw httpError(400, "Program name is required.");
    const description = cleanText(req.body.description, 1000);
    const distributionDate = cleanText(req.body.distribution_date, 20);
    const distributionTime = cleanText(req.body.distribution_time, 20);
    const location = cleanText(req.body.distribution_location, 180);
    db.prepare(`INSERT INTO assistance_programs (program_name, category, description, distribution_date, distribution_time, distribution_location, budget, auto_announce, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?) ON CONFLICT(program_name) DO UPDATE SET category=excluded.category, description=excluded.description, distribution_date=excluded.distribution_date, distribution_time=excluded.distribution_time, distribution_location=excluded.distribution_location, auto_announce=1`)
      .run(name, category, description, distributionDate || null, distributionTime || null, location, req.session.user.id);

    const title = `${name} (${distributionDate || "Date to be announced"}${distributionTime ? ` ${distributionTime}` : ""})`;
    const beneficiaryNames = db.prepare("SELECT full_name FROM assistance_beneficiaries WHERE program_name=? COLLATE NOCASE ORDER BY full_name").all(name).map(row => `• ${row.full_name}`).join("\n");
    const body = `${title}\n\nREGISTERED BENEFICIARIES:\n${beneficiaryNames || "Beneficiary names will appear here after bulk registration."}\n\nDistribution location: ${location || "To be announced"}\n\nEligibility and identity verification will be handled privately by barangay staff. Individual reference numbers and ID details are not published.`;
    const existing = db.prepare("SELECT id FROM announcements WHERE category='Ayuda Assistance' AND (title LIKE ? OR title LIKE ?) ORDER BY id DESC LIMIT 1").get(`${name} (%`, `${name} –%`);
    if (existing) {
      db.prepare("UPDATE announcements SET title=?, body=?, event_date=?, published=1 WHERE id=?").run(title, body, distributionDate || null, existing.id);
    } else {
      db.prepare("INSERT INTO announcements (title, body, category, priority, event_date, published, created_by) VALUES (?, ?, 'Ayuda Assistance', 'normal', ?, 1, ?)").run(title, body, distributionDate || null, req.session.user.id);
    }
    notifyAllUsers("New Ayuda program announcement", `${name} program details are now available.`, "announcements");
    res.status(201).json({ message: "Assistance program saved and announcement published. Users have been notified." });
  } catch (e) { next(e); }
});


function normalizeBeneficiaryName(value) {
  return cleanText(value,160).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
}
app.get("/api/assistance/programs", requireAuth, (req,res,next) => {
  try { res.json({programs:db.prepare("SELECT program_name,category,distribution_date,distribution_time,distribution_location FROM assistance_programs ORDER BY program_name").all()}); }
  catch(e){next(e);}
});
app.post("/api/assistance/verification-request", requireAuth, postUpload.single("id_image"), (req,res,next) => {
  try {
    if(!req.file) throw httpError(400,"Upload a clear photo of your accepted ID.");
    const submittedName=cleanText(req.body.full_name,160), program=cleanText(req.body.program_name,120), idType=cleanText(req.body.id_type,60), ocrText=cleanText(req.body.ocr_text,3000);
    if(!submittedName||!program||!idType) throw httpError(400,"Complete your name, program, and ID type.");
    if(!db.prepare("SELECT 1 FROM assistance_programs WHERE program_name=? COLLATE NOCASE").get(program)) throw httpError(404,"Select a valid Ayuda program.");
    const candidates=db.prepare("SELECT id,full_name,claim_status FROM assistance_beneficiaries WHERE program_name=? COLLATE NOCASE").all(program);
    let match=candidates.find(x=>normalizeBeneficiaryName(x.full_name)===normalizeBeneficiaryName(submittedName));
    const nameMatched = Boolean(match);
    if(!match){
      const provisionalRef=`BH-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
      const inserted=db.prepare("INSERT INTO assistance_beneficiaries (program_name,full_name,household_reference,reference_code,created_by,eligibility_status) VALUES (?,?, '', ?, ?, 'pending')").run(program,submittedName,provisionalRef,req.session.user.id);
      match={id:Number(inserted.lastInsertRowid),full_name:submittedName,claim_status:"eligible"};
      db.prepare("INSERT INTO assistance_audit (beneficiary_id,action,details,staff_id) VALUES (?,'Unmatched ID submission',?,NULL)").run(match.id,"Submitted name did not match an existing Ayuda list entry; requires manual staff review.");
    }
    if(match.claim_status==="claimed"){fs.unlink(req.file.path,()=>{});throw httpError(409,"This assistance is already recorded as distributed. Contact barangay staff if this is incorrect.");}
    const prior=db.prepare("SELECT id,status FROM assistance_verification_requests WHERE beneficiary_id=? AND user_id=?").get(match.id,req.session.user.id);
    if(prior&&prior.status==="verified"){fs.unlink(req.file.path,()=>{});return res.json({verified:true,message:"Your identity is already verified. Your private claim stub is available."});}
    if(prior) db.prepare("UPDATE assistance_verification_requests SET submitted_name=?,id_type=?,id_image_path=?,ocr_text=?,status='pending',reviewed_by=NULL,reviewed_at=NULL,created_at=datetime('now') WHERE id=?").run(submittedName,idType,req.file.filename,ocrText,prior.id);
    else db.prepare("INSERT INTO assistance_verification_requests (beneficiary_id,user_id,submitted_name,id_type,id_image_path,ocr_text) VALUES (?,?,?,?,?,?)").run(match.id,req.session.user.id,submittedName,idType,req.file.filename,ocrText);
    db.prepare("INSERT INTO assistance_audit (beneficiary_id,action,details,staff_id) VALUES (?,'Identity verification submitted',?,NULL)").run(match.id,`ID type: ${idType}; awaiting staff review`);
    const listedNameMatchInOcr = Boolean(ocrText && normalizeBeneficiaryName(ocrText).includes(normalizeBeneficiaryName(match.full_name)));
    res.status(201).json({matched:nameMatched,pending:true,listedNameMatchInOcr,message:!nameMatched?"Your ID was submitted even though your name did not match the Ayuda list. Staff/admin will manually approve or reject it.":(listedNameMatchInOcr?"The name appears to match the list. Staff must still verify your ID manually.":"Your ID was submitted. Staff will review the name and ID manually before approval.")});
  } catch(e){next(e);}
});
app.get("/api/assistance/my-stub/:program", requireAuth, (req,res,next) => {
  try {
    const row=db.prepare(`SELECT b.full_name,b.program_name,b.reference_code,b.claim_status,p.distribution_date,p.distribution_time,p.distribution_location,(SELECT barangay_name FROM barangay_settings WHERE id=1) AS barangay_name
      FROM assistance_beneficiaries b JOIN assistance_verification_requests v ON v.beneficiary_id=b.id
      LEFT JOIN assistance_programs p ON p.program_name=b.program_name COLLATE NOCASE
      WHERE b.program_name=? COLLATE NOCASE AND v.user_id=? AND v.status='verified' LIMIT 1`).get(cleanText(req.params.program,120),req.session.user.id);
    if(!row) throw httpError(403,"Your identity is not verified. Your claim stub is not available.");
    const beneficiary=db.prepare("SELECT id,stub_status FROM assistance_beneficiaries WHERE program_name=? COLLATE NOCASE AND full_name=? COLLATE NOCASE").get(row.program_name,row.full_name);
    if(beneficiary && beneficiary.stub_status==="not_issued"){
      db.prepare("UPDATE assistance_beneficiaries SET stub_status='online_issued',stub_release_method='online',stub_issued_at=datetime('now'),stub_issued_by=? WHERE id=?").run(req.session.user.id,beneficiary.id);
      db.prepare("INSERT INTO assistance_audit (beneficiary_id,action,details,staff_id) VALUES (?,'Claim stub issued online','Beneficiary viewed and printed private claim stub',?)").run(beneficiary.id,req.session.user.id);
    }
    res.json({stub:row});
  }catch(e){next(e);}
});
app.get("/api/staff/assistance/verification-requests", requireAuth, (req,res,next) => {
  try {
    if(!["admin","staff"].includes(req.session.user.role)) throw httpError(403,"Authorized staff access required.");
    const requests=db.prepare(`SELECT v.id,v.submitted_name,v.id_type,v.ocr_text,v.created_at,b.full_name listed_name,b.program_name,u.full_name account_name,b.eligibility_status
      FROM assistance_verification_requests v JOIN assistance_beneficiaries b ON b.id=v.beneficiary_id JOIN users u ON u.id=v.user_id
      WHERE v.status='pending' ORDER BY v.created_at`).all();
    res.json({requests});
  }catch(e){next(e);}
});
app.get("/api/staff/assistance/verification-requests/:id/id-image", requireAuth, (req,res,next) => {
  try {
    if(!["admin","staff"].includes(req.session.user.role)) throw httpError(403,"Authorized staff access required.");
    const row=db.prepare("SELECT id_image_path FROM assistance_verification_requests WHERE id=?").get(Number(req.params.id));
    if(!row) throw httpError(404,"Request not found.");
    const file=path.join(uploadDir,path.basename(row.id_image_path));
    if(!fs.existsSync(file)) throw httpError(404,"ID image unavailable.");
    res.setHeader("Cache-Control","no-store");res.sendFile(file);
  }catch(e){next(e);}
});
app.post("/api/staff/assistance/verification-requests/:id/review", requireAuth, (req,res,next) => {
  try {
    if(!["admin","staff"].includes(req.session.user.role)) throw httpError(403,"Authorized staff access required.");
    const status=req.body.status;
    if(!["verified","rejected"].includes(status)) throw httpError(400,"Invalid review status.");
    const row=db.prepare("SELECT * FROM assistance_verification_requests WHERE id=? AND status='pending'").get(Number(req.params.id));
    if(!row) throw httpError(404,"Pending request not found.");
    db.prepare("UPDATE assistance_verification_requests SET status=?,reviewed_by=?,reviewed_at=datetime('now'),id_image_path='' WHERE id=?").run(status,req.session.user.id,row.id);
    if(status==="verified"){
      db.prepare("UPDATE assistance_beneficiaries SET verified_by=? WHERE id=?").run(req.session.user.id,row.beneficiary_id);
    }
    const privateImage=path.join(uploadDir,path.basename(row.id_image_path)); if(row.id_image_path && fs.existsSync(privateImage)) fs.unlink(privateImage,()=>{});
    db.prepare("INSERT INTO assistance_audit (beneficiary_id,action,details,staff_id) VALUES (?,?,?,?)").run(row.beneficiary_id,status==="verified"?"Identity verified":"Identity verification rejected",`Verification request ${row.id}`,req.session.user.id);
    res.json({message:status==="verified"?"Verified. Claimant can now print their private stub.":"Rejected. Claimant must contact barangay staff.",status});
  }catch(e){next(e);}
});

app.get("/api/admin/assistance/reports", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const summary = db.prepare(`SELECT program_name, COUNT(*) total, SUM(CASE WHEN eligibility_status='eligible' AND claim_status='eligible' THEN 1 ELSE 0 END) eligible,
      SUM(CASE WHEN claim_status='pending_verification' THEN 1 ELSE 0 END) pending,
      SUM(CASE WHEN claim_status='claimed' THEN 1 ELSE 0 END) claimed,
      (SELECT COUNT(*) FROM assistance_verification_requests v WHERE v.beneficiary_id IN (SELECT b2.id FROM assistance_beneficiaries b2 WHERE b2.program_name=assistance_beneficiaries.program_name) AND v.status='pending') identity_pending,
      (SELECT COUNT(*) FROM assistance_verification_requests v WHERE v.beneficiary_id IN (SELECT b2.id FROM assistance_beneficiaries b2 WHERE b2.program_name=assistance_beneficiaries.program_name) AND v.status='verified') identity_verified
      FROM assistance_beneficiaries GROUP BY program_name ORDER BY program_name`).all();
    const history = db.prepare(`SELECT a.*, b.full_name, b.program_name, u.full_name staff_name FROM assistance_audit a LEFT JOIN assistance_beneficiaries b ON b.id=a.beneficiary_id LEFT JOIN users u ON u.id=a.staff_id ORDER BY a.id DESC LIMIT 200`).all();
    res.json({ summary, history });
  } catch (e) { next(e); }
});

app.post("/api/admin/assistance/beneficiaries/bulk", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const program = cleanText(req.body.program_name, 120);
    const household = cleanText(req.body.household_reference, 80);
    const names = Array.isArray(req.body.names) ? req.body.names.map(n => cleanText(n,120)).filter(Boolean) : [];
    if (!program || !names.length) throw httpError(400, "Enter a program and at least one beneficiary name.");
    const insert = db.prepare("INSERT INTO assistance_beneficiaries (program_name, full_name, household_reference, reference_code, created_by, eligibility_status) VALUES (?, ?, ?, ?, ?, 'pending')");
    const created = [], skipped = [];
    const tx = db.transaction(() => {
      for (const name of [...new Set(names)]) {
        const duplicate = db.prepare("SELECT id FROM assistance_beneficiaries WHERE program_name = ? COLLATE NOCASE AND full_name = ? COLLATE NOCASE LIMIT 1").get(program, name);
        if (duplicate) { skipped.push(name); continue; }
        const ref = `BH-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
        const id = insert.run(program, name, household, ref, req.session.user.id).lastInsertRowid;
        db.prepare("INSERT INTO assistance_audit (beneficiary_id, action, details, staff_id) VALUES (?, 'Registered', ?, ?)").run(id, "Beneficiary registered", req.session.user.id);
        created.push({ id, full_name: name, reference_code: ref });
      }
    }); tx();
    const programRow=db.prepare("SELECT * FROM assistance_programs WHERE program_name=? COLLATE NOCASE").get(program);
    if (!programRow) throw httpError(404, "Create the assistance program before registering beneficiaries.");
    const title = `${program} (${programRow.distribution_date || "Date to be announced"}${programRow.distribution_time ? ` ${programRow.distribution_time}` : ""})`;
    const namesList = db.prepare("SELECT full_name FROM assistance_beneficiaries WHERE program_name=? COLLATE NOCASE ORDER BY full_name").all(program).map(row => `• ${row.full_name}`).join("\n");
    const body = `${title}\n\nREGISTERED BENEFICIARIES:\n${namesList || "No beneficiaries have been added yet."}\n\nDistribution location: ${programRow.distribution_location || "To be announced"}\n\nEligibility and identity verification will be handled privately by barangay staff. Individual reference numbers and ID details are not published.`;
    const existing = db.prepare("SELECT id FROM announcements WHERE category='Ayuda Assistance' AND (title LIKE ? OR title LIKE ?) ORDER BY id DESC LIMIT 1").get(`${program} (%`, `${program} –%`);
    if (existing) db.prepare("UPDATE announcements SET title=?, body=?, event_date=?, published=1 WHERE id=?").run(title, body, programRow.distribution_date || null, existing.id);
    else db.prepare("INSERT INTO announcements (title,body,category,priority,event_date,published,created_by) VALUES (?,?, 'Ayuda Assistance','normal',?,1,?)").run(title, body, programRow.distribution_date || null, req.session.user.id);
    if (created.length) notifyAllUsers("Ayuda beneficiary list updated", `${program} announcement now includes ${created.length} newly registered beneficiary name(s).`, "announcements");
    res.status(201).json({ created, skipped, message: `${created.length} beneficiary record(s) added; ${skipped.length} duplicate(s) skipped. Announcement automatically updated with all registered beneficiary names${created.length ? "; users have been notified" : ""}.` });
  } catch (e) { next(e); }
});

app.patch("/api/admin/assistance/beneficiaries/:id/eligibility", requireAuth, requireAdmin, (req, res, next) => {
  try {
    const status = req.body.eligibility_status;
    if (!["eligible", "pending", "ineligible"].includes(status)) throw httpError(400, "Invalid eligibility status.");
    const id = Number(req.params.id);
    const result = db.prepare("UPDATE assistance_beneficiaries SET eligibility_status=?, approved_at=CASE WHEN ?='eligible' THEN COALESCE(approved_at, datetime('now')) ELSE approved_at END WHERE id=?").run(status,status,id);
    if (!result.changes) throw httpError(404, "Beneficiary not found.");
    db.prepare("INSERT INTO assistance_audit (beneficiary_id, action, details, staff_id) VALUES (?, 'Eligibility updated', ?, ?)").run(id,status,req.session.user.id);
    res.json({ message: "Eligibility status updated." });
  } catch (e) { next(e); }
});

app.get("/api/admin/assistance/beneficiaries", requireAuth, requireStaff, (req, res, next) => {
  try {
    res.json({
      beneficiaries: db
        .prepare(
          "SELECT b.id, b.program_name, b.full_name, b.household_reference, b.claim_status, b.eligibility_status, b.claim_requested_at, b.claimed_at, b.reference_code, b.claimed_by, b.verified_by, b.created_at, b.stub_status, b.stub_release_method, b.stub_issued_at, b.approved_at, b.distributed_at, verifier.full_name AS verifier_name, issuer.full_name AS stub_issuer_name, (SELECT status FROM assistance_verification_requests v WHERE v.beneficiary_id=b.id ORDER BY v.id DESC LIMIT 1) AS verification_status, (SELECT reviewed_at FROM assistance_verification_requests v WHERE v.beneficiary_id=b.id AND v.status='verified' ORDER BY v.id DESC LIMIT 1) AS verified_at FROM assistance_beneficiaries b LEFT JOIN users verifier ON verifier.id=b.verified_by LEFT JOIN users issuer ON issuer.id=b.stub_issued_by WHERE (? = '' OR b.full_name LIKE ? OR b.reference_code LIKE ? OR b.household_reference LIKE ?) AND (? = '' OR b.program_name = ?) AND (? = '' OR b.eligibility_status = ? OR b.claim_status = ? OR EXISTS (SELECT 1 FROM assistance_verification_requests vf WHERE vf.beneficiary_id=b.id AND vf.status=?)) ORDER BY b.program_name, b.full_name"
        )
        .all(cleanText(req.query.q,120), `%${cleanText(req.query.q,120)}%`, `%${cleanText(req.query.q,120)}%`, `%${cleanText(req.query.q,120)}%`, cleanText(req.query.program,120), cleanText(req.query.program,120), cleanText(req.query.status,40), cleanText(req.query.status,40), cleanText(req.query.status,40), cleanText(req.query.status,40))
    });
  } catch (e) {
    next(e);
  }
});

app.get("/api/assistance/my-claims", requireAuth, (req, res, next) => {
  try {
    const claims = db
      .prepare(
        "SELECT id, program_name, household_reference, claim_status, claim_requested_at, claimed_at FROM assistance_beneficiaries WHERE claimed_by = ? ORDER BY claim_requested_at DESC, id DESC"
      )
      .all(req.session.user.id);
    res.json({ claims });
  } catch (e) {
    next(e);
  }
});

app.post("/api/assistance/claim", requireAuth, (req,res,next) => {
  next(httpError(410,"Reference-code claiming is disabled. Submit your details and ID for private verification."));
});

app.get("/api/staff/assistance/claims", requireAuth, requireStaff, (req, res, next) => {
  try {
    res.json({
      claims: db
        .prepare(
          "SELECT b.id, b.program_name, b.full_name, b.household_reference, b.reference_code, b.claim_requested_at, b.claim_status, u.full_name AS claimant_name FROM assistance_beneficiaries b LEFT JOIN users u ON u.id = b.claimed_by WHERE b.claim_status = 'pending_verification' ORDER BY b.claim_requested_at"
        )
        .all()
    });
  } catch (e) {
    next(e);
  }
});

app.patch("/api/staff/assistance/:id/verify", requireAuth, requireStaff, (req, res, next) => {
  try {
    const claimId = Number(req.params.id);
    const action = req.body.action;

    if (action === "verify") {
      const result = db
        .prepare(
          "UPDATE assistance_beneficiaries SET claim_status = 'claimed', claimed_at = datetime('now'), verified_by = ? WHERE id = ? AND claim_status = 'pending_verification'"
        )
        .run(req.session.user.id, claimId);
      if (!result.changes) throw httpError(409, "This request is no longer awaiting verification.");
    } else if (action === "reject") {
      const result = db
        .prepare(
          "UPDATE assistance_beneficiaries SET claim_status = 'eligible', claim_requested_at = NULL, claimed_by = NULL WHERE id = ? AND claim_status = 'pending_verification'"
        )
        .run(claimId);
      if (!result.changes) throw httpError(409, "This request is no longer awaiting verification.");
    } else {
      throw httpError(400, "Choose verify or reject.");
    }

    db.prepare("INSERT INTO assistance_audit (beneficiary_id, action, details, staff_id) VALUES (?, ?, ?, ?)")
      .run(claimId, action === "verify" ? "Distribution completed" : "Claim request rejected", action, req.session.user.id);
    res.json({
      message:
        action === "verify"
          ? "Identity verified; stub marked as claimed."
          : "Claim request rejected; beneficiary remains eligible."
    });
  } catch (e) {
    next(e);
  }
});


app.patch("/api/admin/assistance/beneficiaries/:id/status", requireAuth, requireStaff, (req,res,next) => {
  try {
    const id=Number(req.params.id), status=cleanText(req.body.status,40);
    const allowed=["not_issued","online_issued","hall_released","claimed"];
    if(!allowed.includes(status)) throw httpError(400,"Choose a valid stub or distribution status.");
    const release=status==="online_issued"?"online":status==="hall_released"?"barangay_hall":"";
    const updates=db.prepare(`UPDATE assistance_beneficiaries SET stub_status=?, stub_release_method=CASE WHEN ?='' THEN stub_release_method ELSE ? END,
      stub_issued_at=CASE WHEN ? IN ('online_issued','hall_released') THEN COALESCE(stub_issued_at,datetime('now')) ELSE stub_issued_at END,
      stub_issued_by=CASE WHEN ? IN ('online_issued','hall_released') THEN ? ELSE stub_issued_by END,
      claim_status=CASE WHEN ?='claimed' THEN 'claimed' ELSE claim_status END,
      distributed_at=CASE WHEN ?='claimed' THEN COALESCE(distributed_at,datetime('now')) ELSE distributed_at END,
      claimed_at=CASE WHEN ?='claimed' THEN COALESCE(claimed_at,datetime('now')) ELSE claimed_at END
      WHERE id=?`).run(status,release,release,status,status,req.session.user.id,status,status,status,id);
    if(!updates.changes) throw httpError(404,"Beneficiary not found.");
    const labels={not_issued:"Stub status reset to not issued",online_issued:"Claim stub issued online",hall_released:"Claim stub released at Barangay Hall",claimed:"Assistance distribution completed"};
    db.prepare("INSERT INTO assistance_audit (beneficiary_id,action,details,staff_id) VALUES (?,?,?,?)").run(id,labels[status],labels[status],req.session.user.id);
    res.json({message:"Beneficiary status updated."});
  } catch(e){next(e);}
});

app.delete("/api/admin/assistance/programs/:name", requireAuth, requireAdmin, async (req,res,next) => {
  try {
    const name=cleanText(req.params.name,120);
    if(!name) throw httpError(400,"Program name is required.");
    const program=db.prepare("SELECT program_name FROM assistance_programs WHERE program_name=? COLLATE NOCASE").get(name);
    if(!program) throw httpError(404,"Program not found.");
    const backupDir=path.join(__dirname,"backups");
    fs.mkdirSync(backupDir,{recursive:true});
    const safeName=name.replace(/[^a-z0-9_-]+/gi,"_").slice(0,50);
    const backupPath=path.join(backupDir,`ayuda-${safeName}-${new Date().toISOString().replace(/[:.]/g,"-")}.json`);
    await db.backup(backupPath);
    const tx=db.transaction(()=>{
      const ids=db.prepare("SELECT id FROM assistance_beneficiaries WHERE program_name=? COLLATE NOCASE").all(name).map(x=>x.id);
      if(ids.length){
        const delAudit=db.prepare("DELETE FROM assistance_audit WHERE beneficiary_id=?");
        const delRequests=db.prepare("DELETE FROM assistance_verification_requests WHERE beneficiary_id=?");
        const delBeneficiary=db.prepare("DELETE FROM assistance_beneficiaries WHERE id=?");
        ids.forEach(id=>{delAudit.run(id);delRequests.run(id);delBeneficiary.run(id);});
      }
      db.prepare("DELETE FROM announcements WHERE category='Ayuda Assistance' AND (title LIKE ? OR title LIKE ?)").run(`${name} (%`,`${name} –%`);
      db.prepare("DELETE FROM assistance_programs WHERE program_name=? COLLATE NOCASE").run(name);
    });
    tx();
    res.json({message:"Program and related records deleted. A separate database backup was saved before deletion.",backup_file:path.basename(backupPath)});
  } catch(e){next(e);}
});

app.use((err, req, res, next) => {
  const status = err.status || 500;
  res.status(status).json({ error: err.message || "Request failed." });
});

appReady = initializeAdmin().catch((err) => {
  console.error("Failed to start server:", err);
  throw err;
});

if (!isVercel) {
  appReady
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}`);
      });
    })
    .catch(() => process.exit(1));
}

module.exports = app;
