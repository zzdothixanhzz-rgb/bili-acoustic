# Nhạc và video ở sảnh

Khách bấm vào một trong hai cây loa trên ảnh sảnh ở trang chính là phát nhạc hoặc video bạn đã cài, trong một
cửa sổ nổi có nút bài trước, phát / dừng, bài tiếp.

## Cài bài
1. Mở `/quan-ly/`, đăng nhập tài khoản chủ trang, kéo xuống mục **Nhạc và video ở sảnh** (cuối trang).
2. Bấm **Thêm nhạc hoặc video**, chọn một hay nhiều file. Giữ trang mở tới khi tải xong.
3. Dùng ▲ ▼ để xếp thứ tự, **Đổi tên** để sửa tên hiện cho khách, **Xoá** để bỏ hẳn bài (file cũng bị xoá).

- Nhận nhạc MP3, M4A, AAC, WAV, FLAC, OGG và video MP4, WEBM, tối đa 500 MB mỗi file, tối đa 100 bài.
- Video nên là MP4 mã H.264: video HEVC (H.265) có máy phát được, có máy không.
- File nằm trong kho R2 `bili-acoustic-files` (khoá `music/…`), dùng chung cho trang chính và bản xem trước.
- Ai vào trang cũng nghe / xem được, nên chỉ dùng bài bạn có quyền phát công khai.

## Khách thấy gì
- Bấm loa lần đầu (loa nào cũng được): mở cửa sổ và phát ngay. Sau đó loa phải là bài tiếp theo, loa trái là bài trước.
- Hết bài tự sang bài sau, hết danh sách quay lại bài đầu.
- Kéo cửa sổ đi chỗ khác, kéo góc để phóng to hay thu nhỏ, bằng chuột hoặc ngón tay.
- Chưa có bài nào thì loa chỉ là hình, bấm vào không có gì xảy ra.
- Cố ý không có dòng chữ nào hướng dẫn bấm loa hay phóng to.

## Mã nguồn
`src/player.js` (cửa sổ nổi, vùng bấm hai loa theo toạ độ ảnh 1800 x 900), `worker/tracks.js` (API, tải lên từng
phần 10 MB, phát có Range), bảng `tracks` trong `worker/schema.js`. Đổi ảnh showroom thì chỉnh lại `SPEAKERS`.
