require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const helmet = require("helmet");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const UPLOADS = path.join(ROOT, "uploads");
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

if (!process.env.SESSION_SECRET) {
  console.error("Missing SESSION_SECRET. Copy .env.example to .env and set it.");
  process.exit(1);
}
if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD === "change-this-before-deploy") {
  console.error("Set a private ADMIN_PASSWORD in .env before starting.");
  process.exit(1);
}
if (!process.env.ADMIN_ACCESS_KEY) {
  console.error("Set ADMIN_ACCESS_KEY in .env before starting.");
  process.exit(1);
}

const db = new Database(path.join(DATA, "marketplace.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'creator',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
 id INTEGER PRIMARY KEY AUTOINCREMENT, creator_id INTEGER NOT NULL,
 title TEXT NOT NULL, description TEXT NOT NULL, price INTEGER NOT NULL,
 original_name TEXT NOT NULL, stored_name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(creator_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT, buyer_id INTEGER NOT NULL,
 product_id INTEGER NOT NULL, amount INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'demo_pending',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(buyer_id) REFERENCES users(id),
 FOREIGN KEY(product_id) REFERENCES products(id)
);
`);
const adminName = process.env.ADMIN_USERNAME || "admin";
const existingAdmin = db.prepare("SELECT id FROM users WHERE username=?").get(adminName);
if (!existingAdmin) {
  db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)")
    .run(adminName, bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12), "admin");
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: DATA }),
  secret: process.env.SESSION_SECRET,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 7*24*60*60*1000 }
}));
app.use("/static", express.static(path.join(ROOT, "public")));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS),
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).slice(0, 12))
  }),
  limits: { fileSize: (Number(process.env.MAX_UPLOAD_MB || 30) * 1024 * 1024) }
});

function esc(s="") { return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
function money(n) { return new Intl.NumberFormat("vi-VN").format(n) + "đ"; }
function page(title, body, req) {
 const user = req.session.user;
 return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · NTBINH BOT</title><link rel="stylesheet" href="/static/style.css"></head><body><header class="top"><a class="brand" href="/">NTBINH <span>BOT</span></a><nav><a href="/">Cửa hàng</a>${user ? `<a href="/creator">Creator</a>${user.role==="admin" ? '<a href="/admin">Admin</a>' : ""}<form class="inline" method="post" action="/logout"><button class="linkbtn">Đăng xuất (${esc(user.username)})</button></form>` : '<a href="/login">Đăng nhập</a><a class="navbtn" href="/register">Tạo tài khoản</a>'}</nav></header><main>${body}</main><footer>NTBINH BOT Marketplace · Bản khởi tạo thử nghiệm</footer></body></html>`;
}
function sendPage(res, title, body, req, status=200) { res.status(status).send(page(title, body, req)); }
function requireAuth(req,res,next) { if(!req.session.user) return res.redirect("/login"); next(); }
function requireAdmin(req,res,next) {
 if(!req.session.user || req.session.user.role!=="admin") return res.status(403).send(page("Không có quyền",'<section class="panel"><h1>Không có quyền truy cập</h1><a href="/">Về cửa hàng</a></section>',req));
 if(!req.session.adminKeyAuthenticated) return res.redirect("/admin/key");
 next();
}
function productCard(p) { return `<article class="product"><div class="fileicon">FILE</div><div><span class="pill">${esc(p.status==="approved"?"Đang bán":"Chờ duyệt")}</span><h3>${esc(p.title)}</h3><p>${esc(p.description.slice(0,110))}</p><strong>${money(p.price)}</strong><p><a href="/product/${p.id}">Xem chi tiết →</a></p></div></article>`; }

app.get("/", (req,res) => {
 const products=db.prepare("SELECT p.*,u.username creator FROM products p JOIN users u ON u.id=p.creator_id WHERE p.status='approved' ORDER BY p.id DESC").all();
 const cards=products.length?products.map(productCard).join(""):'<div class="empty">Chưa có sản phẩm được duyệt. Creator có thể đăng sản phẩm đầu tiên.</div>';
 sendPage(res,"Cửa hàng",`<section class="hero hero-art"><div class="hero-copy"><p class="eyebrow">DIGITAL GOODS MARKETPLACE</p><h1>NTBINH BOT<br><span>Marketplace.</span></h1><p>Nơi Creator đăng tải sản phẩm số và người mua khám phá nội dung hữu ích.</p><a class="button" href="/register">Tham gia ngay</a></div></section><section><div class="sectionhead"><div><p class="eyebrow">MARKETPLACE</p><h2>Sản phẩm mới</h2></div><a href="/creator">Kênh Creator →</a></div><div class="products">${cards}</div></section>`,req);
});
app.get("/register",(req,res)=>sendPage(res,"Tạo tài khoản",`<section class="auth panel"><p class="eyebrow">JOIN MARKETPLACE</p><h1>Tạo tài khoản</h1><form method="post"><label>Tên đăng nhập</label><input name="username" minlength="3" maxlength="24" required pattern="[A-Za-z0-9_]+"><label>Mật khẩu</label><input name="password" type="password" minlength="8" required><button class="button">Đăng ký</button></form><p>Đã có tài khoản? <a href="/login">Đăng nhập</a></p></section>`,req));
app.post("/register",async(req,res)=>{const u=String(req.body.username||"").trim(),p=String(req.body.password||"");if(!/^[A-Za-z0-9_]{3,24}$/.test(u)||p.length<8)return sendPage(res,"Lỗi",'<section class="panel"><h1>Thông tin chưa hợp lệ</h1><a href="/register">Thử lại</a></section>',req,400);try{const info=db.prepare("INSERT INTO users(username,password_hash,role) VALUES(?,?,?)").run(u,await bcrypt.hash(p,12),"creator");req.session.user={id:info.lastInsertRowid,username:u,role:"creator"};res.redirect("/creator");}catch(e){sendPage(res,"Lỗi",'<section class="panel"><h1>Tên đăng nhập đã được sử dụng</h1><a href="/register">Thử lại</a></section>',req,409);}});
app.get("/login",(req,res)=>sendPage(res,"Đăng nhập",`<section class="auth panel"><p class="eyebrow">WELCOME BACK</p><h1>Đăng nhập</h1><form method="post"><label>Tên đăng nhập</label><input name="username" required><label>Mật khẩu</label><input name="password" type="password" required><button class="button">Đăng nhập</button></form><p>Chưa có tài khoản? <a href="/register">Đăng ký Creator</a></p></section>`,req));
app.post("/login",async(req,res)=>{const u=db.prepare("SELECT * FROM users WHERE username=?").get(String(req.body.username||""));if(!u||!(await bcrypt.compare(String(req.body.password||""),u.password_hash)))return sendPage(res,"Đăng nhập",'<section class="panel"><h1>Sai tên đăng nhập hoặc mật khẩu</h1><a href="/login">Thử lại</a></section>',req,401);req.session.regenerate(err=>{if(err)return res.status(500).send("Session error");req.session.user={id:u.id,username:u.username,role:u.role};res.redirect(u.role==="admin"?"/admin":"/creator");});});
app.post("/logout",(req,res)=>req.session.destroy(()=>res.redirect("/")));
app.get("/creator",requireAuth,(req,res)=>{const mine=db.prepare("SELECT * FROM products WHERE creator_id=? ORDER BY id DESC").all(req.session.user.id);sendPage(res,"Creator",`<section class="sectionhead"><div><p class="eyebrow">CREATOR STUDIO</p><h1>Kênh Creator</h1><p>Xin chào, ${esc(req.session.user.username)}.</p></div><span class="pill">CREATOR</span></section><section class="panel"><h2>Đăng sản phẩm số</h2><form method="post" action="/creator/products" enctype="multipart/form-data"><label>Tên sản phẩm</label><input name="title" maxlength="80" required><label>Mô tả</label><textarea name="description" maxlength="1200" required></textarea><label>Giá (VNĐ)</label><input name="price" type="number" min="0" max="100000000" required><label>Tệp sản phẩm (tối đa ${Number(process.env.MAX_UPLOAD_MB||30)} MB)</label><input name="file" type="file" required><button class="button">Gửi duyệt</button></form></section><section><h2>Sản phẩm của tôi</h2><div class="products">${mine.length?mine.map(productCard).join(""):'<div class="empty">Bạn chưa đăng sản phẩm nào.</div>'}</div></section>`,req);});
app.post("/creator/products",requireAuth,(req,res)=>{upload.single("file")(req,res,async err=>{if(err)return sendPage(res,"Upload lỗi",`<section class="panel"><h1>Không thể tải tệp lên</h1><p>${esc(err.message)}</p><a href="/creator">Quay lại</a></section>`,req,400);const title=String(req.body.title||"").trim(),description=String(req.body.description||"").trim(),price=Number(req.body.price);if(!req.file||!title||!description||!Number.isSafeInteger(price)||price<0||price>100000000){if(req.file)fs.unlinkSync(req.file.path);return res.redirect("/creator");}const info=db.prepare("INSERT INTO products(creator_id,title,description,price,original_name,stored_name,status) VALUES(?,?,?,?,?,?,?)").run(req.session.user.id,title,description,price,path.basename(req.file.originalname),req.file.filename,"pending");res.redirect("/creator");});});
app.get("/product/:id",(req,res)=>{const p=db.prepare("SELECT p.*,u.username creator FROM products p JOIN users u ON u.id=p.creator_id WHERE p.id=? AND p.status='approved'").get(Number(req.params.id));if(!p)return sendPage(res,"Không tìm thấy",'<section class="panel"><h1>Sản phẩm không tồn tại</h1><a href="/">Về cửa hàng</a></section>',req,404);sendPage(res,p.title,`<section class="panel productdetail"><p class="eyebrow">DIGITAL PRODUCT</p><span class="pill">CREATOR: ${esc(p.creator)}</span><h1>${esc(p.title)}</h1><p>${esc(p.description)}</p><div class="price">${money(p.price)}</div>${req.session.user?`<form method="post" action="/buy/${p.id}"><button class="button">Tạo đơn hàng (DEMO)</button></form>`:'<a class="button" href="/login">Đăng nhập để mua</a>'}<p class="notice">Thanh toán hiện đang ở chế độ DEMO, chưa thu tiền và chưa xác nhận giao dịch thật.</p></section>`,req);});
app.post("/buy/:id",requireAuth,(req,res)=>{const p=db.prepare("SELECT * FROM products WHERE id=? AND status='approved'").get(Number(req.params.id));if(!p)return res.redirect("/");if(p.creator_id===req.session.user.id)return sendPage(res,"Không hợp lệ",'<section class="panel"><h1>Bạn không thể tự mua sản phẩm của mình.</h1><a href="/">Quay lại</a></section>',req,400);const info=db.prepare("INSERT INTO orders(buyer_id,product_id,amount,status) VALUES(?,?,?,'demo_pending')").run(req.session.user.id,p.id,p.price);res.redirect(`/orders/${info.lastInsertRowid}`);});
app.get("/orders/:id",requireAuth,(req,res)=>{const o=db.prepare("SELECT o.*,p.title,p.stored_name,p.original_name FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id=? AND (o.buyer_id=? OR ?='admin')").get(Number(req.params.id),req.session.user.id,req.session.user.role);if(!o)return res.status(404).send("Không tìm thấy đơn hàng");sendPage(res,"Đơn hàng",`<section class="panel"><p class="eyebrow">ORDER #${o.id}</p><h1>${esc(o.title)}</h1><p>Giá: <b>${money(o.amount)}</b></p><p>Trạng thái: <span class="pill">DEMO - CHƯA THANH TOÁN</span></p><p class="notice">Đây chỉ là đơn thử nghiệm. Tệp tải xuống chỉ mở khi admin xác nhận đơn trong bản demo.</p>${o.status==="demo_paid"?`<a class="button" href="/download/${o.id}">Tải tệp</a>`:""}</section>`,req);});
app.get("/download/:id",requireAuth,(req,res)=>{const o=db.prepare("SELECT o.*,p.stored_name,p.original_name FROM orders o JOIN products p ON p.id=o.product_id WHERE o.id=? AND (o.buyer_id=? OR ?='admin')").get(Number(req.params.id),req.session.user.id,req.session.user.role);if(!o||o.status!=="demo_paid")return res.status(403).send("Đơn hàng chưa được xác nhận.");const file=path.join(UPLOADS,path.basename(o.stored_name));if(!fs.existsSync(file))return res.status(404).send("Tệp không còn tồn tại.");res.download(file,o.original_name);});
app.get("/admin/key",(req,res)=>{
 if(!req.session.user || req.session.user.role!=="admin") return res.redirect("/login");
 sendPage(res,"Mở khóa Admin",`<section class="auth panel"><p class="eyebrow">SECURE CONTROL CENTER</p><h1>Nhập khóa quản trị</h1><p>Khóa được kiểm tra ở máy chủ, không gửi xuống mã giao diện.</p><form method="post" action="/admin/key"><label>Khóa Admin</label><input name="adminKey" type="password" autocomplete="off" required><button class="button">Mở trang quản trị</button></form></section>`,req);
});
app.post("/admin/key",(req,res)=>{
 if(!req.session.user || req.session.user.role!=="admin") return res.redirect("/login");
 const supplied=String(req.body.adminKey||"");
 const expected=String(process.env.ADMIN_ACCESS_KEY||"");
 const a=Buffer.from(supplied), b=Buffer.from(expected);
 const valid=a.length===b.length && crypto.timingSafeEqual(a,b);
 if(!valid) return sendPage(res,"Sai khóa Admin",'<section class="auth panel"><h1>Khóa không chính xác</h1><p>Vui lòng kiểm tra lại khóa quản trị.</p><a class="button" href="/admin/key">Thử lại</a></section>',req,401);
 req.session.adminKeyAuthenticated=true;
 req.session.save(()=>res.redirect("/admin"));
});
app.post("/admin/lock",requireAdmin,(req,res)=>{req.session.adminKeyAuthenticated=false;res.redirect("/admin/key");});
app.get("/admin",requireAdmin,(req,res)=>{const products=db.prepare("SELECT p.*,u.username creator FROM products p JOIN users u ON u.id=p.creator_id ORDER BY p.id DESC").all();const orders=db.prepare("SELECT o.*,p.title,u.username buyer FROM orders o JOIN products p ON p.id=o.product_id JOIN users u ON u.id=o.buyer_id ORDER BY o.id DESC LIMIT 100").all();const productRows=products.map(p=>`<tr><td>#${p.id} · ${esc(p.title)}<small>${esc(p.creator)}</small></td><td>${money(p.price)}</td><td>${esc(p.status)}</td><td>${p.status==="pending"?`<form class="inline" method="post" action="/admin/products/${p.id}/approve"><button class="smallbtn">Duyệt</button></form><form class="inline" method="post" action="/admin/products/${p.id}/reject"><button class="smallbtn danger">Từ chối</button></form>`:"—"}</td></tr>`).join("");const orderRows=orders.map(o=>`<tr><td>#${o.id} · ${esc(o.title)}<small>${esc(o.buyer)}</small></td><td>${money(o.amount)}</td><td>${esc(o.status)}</td><td>${o.status==="demo_pending"?`<form method="post" action="/admin/orders/${o.id}/confirm"><button class="smallbtn">Xác nhận DEMO</button></form>`:"—"}</td></tr>`).join("");sendPage(res,"Admin",`<section><p class="eyebrow">CONTROL CENTER</p><h1>Admin Dashboard</h1><p>Quản lý nội dung và đơn thử nghiệm.</p><form method="post" action="/admin/lock"><button class="smallbtn">Khóa trang Admin</button></form></section><section class="panel"><h2>Duyệt sản phẩm</h2><div class="tablewrap"><table><tr><th>Sản phẩm / Creator</th><th>Giá</th><th>Trạng thái</th><th>Thao tác</th></tr>${productRows||'<tr><td colspan="4">Chưa có sản phẩm</td></tr>'}</table></div></section><section class="panel"><h2>Đơn hàng</h2><div class="tablewrap"><table><tr><th>Đơn hàng / Người mua</th><th>Giá</th><th>Trạng thái</th><th>Thao tác</th></tr>${orderRows||'<tr><td colspan="4">Chưa có đơn</td></tr>'}</table></div></section>`,req);});
app.post("/admin/products/:id/approve",requireAdmin,async(req,res)=>{const p=db.prepare("SELECT p.*,u.username creator FROM products p JOIN users u ON u.id=p.creator_id WHERE p.id=?").get(Number(req.params.id));if(p){db.prepare("UPDATE products SET status='approved' WHERE id=?").run(p.id);}res.redirect("/admin");});
app.post("/admin/products/:id/reject",requireAdmin,(req,res)=>{db.prepare("UPDATE products SET status='rejected' WHERE id=? AND status='pending'").run(Number(req.params.id));res.redirect("/admin");});
app.post("/admin/orders/:id/confirm",requireAdmin,(req,res)=>{db.prepare("UPDATE orders SET status='demo_paid' WHERE id=? AND status='demo_pending'").run(Number(req.params.id));res.redirect("/admin");});
app.get("/health",(req,res)=>res.json({ok:true,service:"ntbinh-marketplace"}));
app.use((err,req,res,next)=>{console.error(err);if(res.headersSent)return next(err);res.status(500).send(page("Lỗi",'<section class="panel"><h1>Đã xảy ra lỗi</h1><a href="/">Về trang chủ</a></section>',req));});
app.listen(PORT,()=>console.log(`NTBINH Marketplace running on port ${PORT}`));
