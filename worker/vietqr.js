// =========================================================================
// Bili Acoustic — mã QR chuyển khoản theo chuẩn VietQR (NAPAS 247, EMVCo).
//
// Tài khoản nhận tiền KHÔNG nằm trong mã nguồn. Chủ trang tự nhập ở Cloudflare
// (Workers & Pages → bili-acoustic → Settings → Variables and Secrets), xem docs/THANH_TOAN.md:
//   PAY_BANK_BIN      mã BIN 6 số của ngân hàng (ví dụ Vietcombank 970436)
//   PAY_BANK_NAME     tên ngân hàng hiện cho khách (ví dụ Vietcombank)
//   PAY_ACCOUNT_NO    số tài khoản nhận tiền
//   PAY_ACCOUNT_NAME  tên chủ tài khoản, viết hoa không dấu
// Thiếu một trong các biến này thì nút Thanh toán báo "chưa cấu hình" và không tạo đơn.
// =========================================================================

export function payConfig(env) {
  const bin = String(env.PAY_BANK_BIN || "").trim();
  const account = String(env.PAY_ACCOUNT_NO || "").replace(/\s+/g, "");
  const name = String(env.PAY_ACCOUNT_NAME || "").trim().toUpperCase();
  const bank = String(env.PAY_BANK_NAME || "").trim();
  if (!/^\d{6}$/.test(bin) || !/^[0-9A-Za-z]{4,19}$/.test(account) || !name || !bank) return null;
  return { bin, account, name: name.slice(0, 50), bank: bank.slice(0, 40) };
}

// Chuỗi dữ liệu nằm trong mã QR. Ứng dụng ngân hàng quét sẽ điền sẵn
// ngân hàng, số tài khoản, số tiền và nội dung chuyển khoản.
export function vietQR({ bin, account, amount, info }) {
  const beneficiary = tlv("00", bin) + tlv("01", account);
  const merchant = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  let s = tlv("00", "01")
    + tlv("01", amount ? "12" : "11")
    + tlv("38", merchant)
    + tlv("53", "704")
    + (amount ? tlv("54", String(amount)) : "")
    + tlv("58", "VN")
    + (info ? tlv("62", tlv("08", info)) : "")
    + "6304";
  return s + crc16(s);
}

function tlv(id, value) {
  const v = String(value);
  if (v.length > 99) throw new Error("vietqr_field_too_long");
  return id + String(v.length).padStart(2, "0") + v;
}

// CRC-16/CCITT-FALSE (đa thức 0x1021, giá trị đầu 0xFFFF), 4 ký tự hex viết hoa.
export function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
