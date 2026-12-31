// =========================================================================
// Bili Acoustic — cấu trúc CSDL D1 (binding "DB").
//
// Mọi bảng tạo bằng CREATE TABLE IF NOT EXISTS ở lần gọi API đầu tiên. Chỉ THÊM bảng mới,
// không sửa hay xoá dòng đã có. Bản xem trước và trang chính dùng chung CSDL này.
//
//   users, sessions, auth_limits  — tài khoản khách và phiên đăng nhập (worker/auth.js)
//   purchases        — sản phẩm khách đã mua / được cấp. Không xoá dòng: thu hồi thì ghi revoked_at.
//                      user_id không có ON DELETE CASCADE, nên D1 từ chối xoá tài khoản còn
//                      sản phẩm, tránh mất quyền lợi của khách.
//   password_resets  — link đặt lại mật khẩu dùng một lần, do chủ trang tạo (chỉ lưu SHA-256).
//   site_owners      — email của chủ trang. KHÔNG có API nào ghi vào bảng này; chủ trang tự
//                      thêm trong D1 Console (xem docs/TAI_KHOAN_KHACH.md).
//   admin_log        — nhật ký mọi thao tác của chủ trang (cấp, thu hồi, tạo link đặt lại).
//   chat_conversations, chat_messages — trò chuyện trực tiếp trong khung "Cần tư vấn trực tiếp?"
//                      (worker/chat.js). Khách vãng lai giữ cuộc trò chuyện bằng mã ngẫu nhiên trong
//                      trình duyệt; CSDL chỉ lưu SHA-256 của mã. Khách đã đăng nhập gắn thêm user_id.
//   chat_files       — ảnh / tệp gửi trong trò chuyện (worker/chatfiles.js). File nằm trong kho riêng R2
//                      (binding FILES, khoá chat/<id cuộc>/<mã>); mỗi file gắn với một tin nhắn.
//   chat_owner_seen  — lần cuối chủ trang mở hộp tin nhắn, để khách thấy "đang trực tuyến".
//   push_vapid       — cặp khoá VAPID của trang (một dòng), Worker tự tạo lần đầu (worker/push.js).
//   push_subscriptions — mỗi máy chủ trang đã bật thông báo app Bili_Acoustics một dòng.
//   orders           — đơn khách tạo khi bấm Thanh toán (worker/orders.js). Mã đơn là nội dung
//                      chuyển khoản. Không xoá dòng: huỷ thì ghi status 'cancelled'. Khi chủ trang
//                      xác nhận đã nhận tiền, các sản phẩm trong đơn được ghi vào purchases.
//   tracks           — nhạc và video ở sảnh (worker/tracks.js), file nằm ở R2 khoá music/…. Chủ trang xoá
//                      bài thì xoá cả dòng và file.
// =========================================================================

let ready = false;

export async function ensureSchema(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      pass_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS sessions_exp ON sessions(expires_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS auth_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      item_id TEXT NOT NULL,
      item_kind TEXT NOT NULL,
      title TEXT NOT NULL,
      amount INTEGER,
      method TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      granted_at INTEGER NOT NULL,
      granted_by TEXT NOT NULL,
      revoked_at INTEGER,
      revoked_by TEXT,
      revoke_reason TEXT
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS purchases_user ON purchases(user_id)`),
    // Mỗi khách chỉ có một dòng ĐANG HIỆU LỰC cho mỗi sản phẩm (dòng đã thu hồi vẫn giữ làm lịch sử).
    db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS purchases_active ON purchases(user_id, item_id) WHERE revoked_at IS NULL`),
    db.prepare(`CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS site_owners (
      email TEXT PRIMARY KEY,
      added_at INTEGER NOT NULL DEFAULT (CAST(strftime('%s','now') AS INTEGER) * 1000)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS admin_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at INTEGER NOT NULL,
      owner_email TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id INTEGER,
      detail TEXT NOT NULL DEFAULT ''
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      contact TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      last_at INTEGER NOT NULL,
      last_from TEXT NOT NULL,
      owner_read_id INTEGER NOT NULL DEFAULT 0,
      customer_read_id INTEGER NOT NULL DEFAULT 0,
      closed_at INTEGER,
      notified_at INTEGER
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chat_conv_user ON chat_conversations(user_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chat_conv_last ON chat_conversations(last_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conv_id INTEGER NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
      sender TEXT NOT NULL CHECK (sender IN ('customer', 'owner')),
      body TEXT NOT NULL,
      at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chat_msg_conv ON chat_messages(conv_id, id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conv_id INTEGER NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
      message_id INTEGER NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
      sender TEXT NOT NULL CHECK (sender IN ('customer', 'owner')),
      r2_key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('image', 'file')),
      at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chat_files_msg ON chat_files(message_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS chat_files_conv ON chat_files(conv_id)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS chat_owner_seen (
      email TEXT PRIMARY KEY,
      at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS push_vapid (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      public_key TEXT NOT NULL,
      private_jwk TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_email TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      last_ok_at INTEGER,
      fail_count INTEGER NOT NULL DEFAULT 0
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS push_sub_owner ON push_subscriptions(owner_email)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      items TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      closed_at INTEGER,
      closed_by TEXT,
      note TEXT NOT NULL DEFAULT ''
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS orders_status ON orders(status, created_at)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('audio', 'video')),
      name TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      r2_key TEXT NOT NULL UNIQUE,
      pos INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL
    )`),
  ]);
  ready = true;
}
