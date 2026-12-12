// =========================================================================
// Bili Acoustic — danh mục sản phẩm mà chủ trang có thể cấp cho khách.
// Lấy thẳng từ src/data.js để chỉ có một nơi khai báo tài liệu và khoá học.
// =========================================================================

import { DOCS, COURSES } from "../src/data.js";

export const ITEMS = new Map([
  ...DOCS.map(d => [d.id, { id: d.id, kind: "doc", title: d.t, price: d.price }]),
  ...COURSES.map(c => [c.id, { id: c.id, kind: "course", title: c.t, price: c.price }]),
]);

// Cách khách có được sản phẩm (chủ trang chọn khi cấp).
export const METHODS = {
  transfer: "Chuyển khoản",
  cash: "Tiền mặt",
  gift: "Tặng",
  regrant: "Cấp lại",
  other: "Khác",
};
