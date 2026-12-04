# Kiến trúc

## Thành phần

- `src/lib/types.ts`: domain types, trạng thái, ưu tiên, mốc và mặc định.
- `src/lib/storage.ts`: adapter `chrome.storage.local`, normalize schema và merge snapshot khi có nhiều surface ghi đồng thời; localStorage chỉ làm fallback cho preview web.
- `src/lib/transfer.ts`: kiểm tra JSON, xử lý ID trùng, sinh CSV có quote/UTF-8 BOM.
- `src/components/TaskEditor.tsx`, `TaskCard.tsx`: component dùng chung popup và options page.
- `src/popup`: màn hình thao tác nhỏ, giới hạn danh sách và phân trang.
- `src/options`: trang quản lý, overview, member, settings, transfer và backup history.
- `src/background/service-worker.ts`: tính lịch alarm, gửi notification, tạo backup.

## Luồng dữ liệu

UI tải snapshot từ `chrome.storage.local`, cập nhật state hiển thị và ghi snapshot mới. Storage change phát tín hiệu để service worker tính lại alarm. Mỗi task có ID ổn định; member tham chiếu qua `memberIds`. Khi member bị xóa, các tham chiếu tương ứng cũng được gỡ.

```text
Popup / Options → storage.ts → chrome.storage.local
                         ↓ onChanged
               MV3 service worker → alarm → notification
```

## Schema

`AppData` gồm `schemaVersion`, `tasks`, `members`, `settings`, `updatedAt`. Task có `id`, `title`, `description`, `note`, `taskSize`, thời gian thực hiện tùy chọn theo giờ, `level`, `checklist`, `comments`, `status`, `priority`, `memberIds`, ngày nhận task tùy chọn, ngày bắt đầu tùy chọn, deadline tùy chọn, milestone tùy chọn, links, archive/snooze state và timestamps. `taskSize` gồm Nhỏ, Trung bình và To; mặc định dữ liệu cũ là Trung bình. Status canonical gồm Todo, In progress, Review, Dev up, Devup review, Fix SR, Staging up, Staging up review, Fix bug, Release và Done. `waiting_jp_confirm` là alias legacy của `devup_review`. Active milestone được suy ra từ status và được dùng chung cho card, overview, filter overdue/due-soon và service-worker reminder. Xem [GLOSSARY.md](../GLOSSARY.md) và [ADR 0001](adr/0001-task-workflow-status.md) để biết state machine và compatibility contract.

## Tối ưu

- Popup chỉ lấy và render trang hiện tại; page size có thể cấu hình.
- Component editor/card chia sẻ để hành vi nhất quán.
- Không thêm dependency quản lý state lớn; dữ liệu một người dùng nhỏ và dùng snapshot.
- Service worker chỉ đặt alarm cho sự kiện kế tiếp, thay vì alarm cho mỗi task.
- Không có backend/network request.

## Lưu ý MV3

Service worker có thể bị trình duyệt dừng bất kỳ lúc nào. Không dựa vào timer trong bộ nhớ; dùng `chrome.alarms`, khôi phục lịch khi install/startup và mỗi lần storage đổi. Notification OS phụ thuộc quyền hệ thống và trạng thái thiết bị.

## Google Sheet sync

The sync path is one-way: `Google Sheet → JSON endpoint → service worker → validate → map by externalId → preview/confirm → local storage`. Mapping and merge rules live in [SHEET_SYNC.md](SHEET_SYNC.md). The endpoint is intentionally outside the extension; the extension rejects invalid schema, unsafe URLs, duplicate identity and malformed records before mutating local data.
