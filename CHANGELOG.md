# Changelog

## Unreleased

### Changed

- Chuẩn hóa workflow status từ Todo đến Release/Done, bổ sung Devup review và
  Staging up review, giữ Fix SR/Fix bug như các nhánh quay lại review.
- Overdue, due-soon và reminder dùng milestone kế tiếp theo status; dữ liệu cũ
  `waiting_jp_confirm` được map sang `devup_review`.
- Popup giữ filter theo member/trạng thái và sort theo ngày.
- Thêm đồng bộ một chiều Google Sheet với stable identity, mapping field, preview/apply, backup local và auto-sync trong Options.
- Lưu source metadata/raw fields để điều tra dữ liệu Sheet mà không ghi đè field do Taskboard sở hữu.
- Bổ sung contract và mapping tại `docs/SHEET_SYNC.md`.

## [1.0.0] - 2026-12-03

### Added

- Chrome/Edge Manifest V3 extension với popup và trang quản lý riêng.
- CRUD task, deadline tùy chọn, milestone tùy chọn, priority/status/member và liên kết.
- Overview, tìm kiếm, lọc, phân trang và CRUD member.
- Nhắc việc qua service worker, cài timezone và quy tắc báo trước.
- Backup hằng ngày tối đa 10 phiên bản; import JSON, export JSON/CSV, khôi phục backup.
- Hướng dẫn sử dụng, kiến trúc, quyền riêng tư, đóng góp và icon extension.
