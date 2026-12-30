// =========================================================================
// Bili Acoustic — kiểm ảnh / tệp trước khi gửi trong khung trò chuyện, dùng chung cho khung chat
// của khách (src/chat.js) và trang quản lý (src/admin.js). Worker vẫn kiểm lại (worker/chatfiles.js).
// =========================================================================

import { t, num, fmtTime, fmtDayMonth } from "./i18n.js";

const MAX_FILE = 90 * 1024 * 1024; // giống worker/chatfiles.js
// Giống danh sách ở worker/chatfiles.js.
const EXTS = new Set("jpg jpeg png webp gif heic heif pdf doc docx xls xlsx ppt pptx csv txt zip rar 7z wav mp3 m4a flac mp4 mov".split(" "));
const MIME_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "application/pdf": "pdf" };
export const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,application/pdf,video/mp4,video/quicktime,audio/mpeg,audio/wav,audio/mp4,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip,.rar,.7z,.wav,.mp3,.m4a,.flac,.mp4,.mov";
export const TYPE_HELP = "Nhận ảnh (JPG, PNG, WEBP, GIF, HEIC), PDF, Word, Excel, PowerPoint, CSV, TXT, ZIP, RAR, 7Z, âm thanh và video MP4, MOV, tối đa 90 MB mỗi tệp. Ảnh và tệp được lưu 24 giờ.";

// Tên tệp có đuôi (ảnh dán từ bộ nhớ tạm đôi khi không có tên).
function fileName(f){
  let n = (f.name || "").trim();
  if(!/\.[A-Za-z0-9]{1,5}$/.test(n)){
    const ext = MIME_EXT[f.type];
    n = `${n || (f.type.startsWith("image/") ? "anh" : "tep")}${ext ? "." + ext : ""}`;
  }
  return n;
}
const extOf = n => (/\.([A-Za-z0-9]{1,5})$/.exec(n) || [])[1]?.toLowerCase() || "";
export const sizeText = b => b >= 1048576 ? `${num(b / 1048576, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
export function checkFile(f){
  const name = fileName(f);
  if(!EXTS.has(extOf(name))) return { error: t("Chưa nhận loại tệp \"{name}\".", { name }) + " " + t(TYPE_HELP) };
  if(f.size > MAX_FILE) return { error: t("\"{name}\" lớn hơn 90 MB. Bạn gửi tệp nhỏ hơn, hoặc gửi qua email nhé.", { name }) };
  if(!f.size) return { error: t("\"{name}\" là tệp trống.", { name }) };
  return { name };
}

export const EXPIRED_TEXT = "Đã hết hạn · ảnh và tệp chỉ lưu 24 giờ";
// "lưu đến 09:15 17/12" theo giờ của máy người xem.
export function keepText(ms){
  const d = new Date(ms);
  return t("lưu đến {at}", { at: `${fmtTime(d)} ${fmtDayMonth(d).replace("-", "/")}` });
}
