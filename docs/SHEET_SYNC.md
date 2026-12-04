# Google Sheet sync

Taskboard hỗ trợ đồng bộ một chiều `Google Sheet → local Taskboard`. Extension gọi endpoint JSON (thường là Google Apps Script Web App) được cấu hình trong Options → Đồng bộ Google Sheet.

## Endpoint contract

Endpoint phải trả về `schemaVersion: 1`, `source.provider: "google-sheets"`, metadata `spreadsheetId/sheetId/sheetName/timeZone`, `generatedAt` và `records`. Mỗi record có `rowNumber` và object `values` theo spec planning rules.

## Mapping

- `C / pjBacklog`: ticket key và identity chính; không có ticket thì dùng fallback hash ổn định.
- `H / taskNameVi`: title, description và nội dung URL `http/https` an toàn.
- `B, O, P, G`: `receivedAt`, `startAt`, `devup`, `release`; date-only mặc định `12:00` theo timezone response.
- `M`: `Low`, `Medium`, `High` → priority.
- `N`: `Translating → in_progress`, `Estimating → todo`, `In progress → in_progress`, `Dev up - Request SR → dev_up`, `Fix SR → fix_sr`, `QA → review`, `Fix request → fix_bug`, `STG-Release → staging_up`, `Waiting action plan/Pending → todo`, `JP confirm → devup_review`, `Done → done`.
- `R`: PIC phân tách bằng comma/semicolon/newline và match member exact sau normalize whitespace/case.
- `S`: `SMALL/MIDDLE/BIG → small/medium/large`; `All` không ép size.
- `T`: parse `160h`, `8 h` hoặc số; giữ `actualTimeRaw` để trace.
- `Q`: `sourceNote`, không ghi đè `note` local.
- `D/E/F/I/J/K/L`: `sourceReferences` và raw source fields.

## Identity and merge safety

Identity có dạng `gs:<spreadsheetId>:<sheetId>:<ticketKey>`. STT và row number chỉ dùng trace, không dùng identity. Duplicate identity trong cùng snapshot bị bỏ qua. Sync chỉ cập nhật field do Sheet sở hữu; `id`, checklist, comments, archive, snooze và local `note` được giữ lại. Giá trị rỗng hoặc date không hợp lệ trên task đã liên kết không xoá giá trị local cũ. Mỗi lần apply tạo backup trước đó.

## Vận hành

1. Deploy Apps Script endpoint theo contract.
2. Vào Options → Đồng bộ Google Sheet, nhập endpoint và token nếu cần.
3. Bấm Sync now để xem preview và xác nhận apply.
4. Có thể bật auto sync khi mở Options; popup không tự gọi endpoint.

Endpoint lỗi, sai schema hoặc HTTP non-2xx không làm thay đổi task local. Repo đã có parser/mapping và local storage; chưa có live endpoint nên chưa thể xác nhận dữ liệu Sheet thật, CORS/redirect hoặc quyền deploy Apps Script.
