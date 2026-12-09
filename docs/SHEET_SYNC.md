# Google Sheet sync

Taskboard hỗ trợ đồng bộ một chiều `Google Sheet → local Taskboard`. Extension gọi endpoint JSON (thường là Google Apps Script Web App) được cấu hình trong Options → Đồng bộ Google Sheet.

## Endpoint contract

Endpoint phải trả về `schemaVersion: 1`, `source.provider: "google-sheets"`, metadata `spreadsheetId/sheetId/sheetName/timeZone`, `generatedAt` và `records`. Mỗi record có `rowNumber` và object `values` theo spec planning rules.

## Mapping

- `C / pjBacklog`: ticket key và identity chính; rich-text URL trong ô được lấy làm `Task.links.spec`. Nếu không có ticket thì dùng fallback hash ổn định.
- `H / taskNameVi`: title, description và nội dung URL `http/https` an toàn.
- `B, O, P, G`: `receivedAt`, `startAt`, `devup`, `release`; date-only mặc định `12:00` theo timezone response.
- `M`: `Low`, `Medium`, `High` → priority.
- `N`: `Translating → in_progress`, `Estimating → todo`, `In progress → in_progress`, `Dev up - Request SR → dev_up`, `Fix SR → fix_sr`, `QA → review`, `Fix request → fix_bug`, `STG-Release/STG - Release → staging_up`, `Waiting action plan/Waiting Action plan/Pending → todo`, `JP confirm → devup_review`, `Done → done`. Casing và khoảng trắng quanh dấu `-` được normalize.
- `R`: PIC phân tách bằng comma/semicolon/newline và match member exact sau normalize whitespace/case. `all/All/ALL` gán toàn bộ member có status `active`; member `inactive` không được chọn.
- `S`: `SMALL/MIDDLE/BIG → small/medium/large`; `All` không ép size.
- `T`: parse `160h`, `8 h` hoặc số thành `actualTimeHours` (bỏ chữ `h`); giữ `actualTimeRaw` để trace.
- `Q`: đưa vào comment có author `Google Sheet`, không ghi đè `note` local; nếu sync lại sẽ cập nhật comment Sheet hiện có thay vì tạo duplicate.
- `D/E/F/I/J/K/L`: `sourceReferences` và raw source fields.

## Identity and merge safety

Identity có dạng `gs:<spreadsheetId>:<sheetId>:<ticketKey>`. STT và row number chỉ dùng trace, không dùng identity. Duplicate identity trong cùng snapshot bị bỏ qua. Sync chỉ cập nhật field do Sheet sở hữu; `id`, checklist, comments, archive, snooze và local `note` được giữ lại. Giá trị rỗng hoặc date không hợp lệ trên task đã liên kết không xoá giá trị local cũ. Mỗi lần apply tạo backup trước đó.

## Deploy Apps Script endpoint

### Tạo project

1. Mở [Google Apps Script](https://script.google.com) và chọn **New project**.
2. Đổi tên project, ví dụ `Taskboard Sheet Sync`.
3. Mở file `Code.gs` mặc định, xoá nội dung cũ và copy toàn bộ nội dung từ [apps-script/Code.gs](../apps-script/Code.gs) vào.
4. Bật **Project Settings → Show appsscript.json manifest file in editor**.
5. Mở file `appsscript.json`, xoá nội dung cũ và copy nội dung từ [apps-script/appsscript.json](../apps-script/appsscript.json) vào. Đây là file riêng, không dán chung vào `Code.gs`.
6. Lưu project.

### Cấu hình Spreadsheet và token

Vào **Project Settings → Script properties → Add script property**.

Bắt buộc: endpoint không có Spreadsheet ID mặc định trong source code:

```text
Property: TASKBOARD_SPREADSHEET_ID
Value: <spreadsheet-id>
```

Spreadsheet ID là phần giữa `/d/` và `/edit` trong URL:

```text
https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit
```

Bắt buộc thêm token để endpoint không bị public unauthenticated:

```text
Property: TASKBOARD_SYNC_TOKEN
Value: <long-random-secret>
```

Nếu đã đặt token, extension gửi token qua query parameter `token`. Token không được ghi vào log hoặc source code extension.

Không commit giá trị thật của hai property vào Git. Nếu credential đã từng xuất
hiện trong repository hoặc lịch sử Git, hãy tạo token mới và kiểm tra quyền truy
cập Spreadsheet trước khi deploy lại.

### Deploy Web app

1. Chọn **Deploy → New deployment**.
2. Chọn loại **Web app**.
3. `Execute as`: **Me**.
4. `Who has access`: chọn **Anyone** nếu extension phải gọi endpoint mà không dùng Google login. Không chọn **Anyone with Google account** cho trường hợp này: browser có thể mở được vì đang đăng nhập, nhưng service worker của extension không có Google session. Khi mở anonymous, luôn dùng `TASKBOARD_SYNC_TOKEN`.
5. Bấm **Deploy** và cấp quyền Google khi được hỏi.
6. Copy URL kết thúc bằng `/exec`. Không dùng URL `/dev` vì đó là URL thử nghiệm dành cho editor.

Kiểm tra endpoint bằng browser:

```text
https://script.google.com/macros/s/DEPLOYMENT_ID/exec?token=YOUR_TOKEN
```

Response hợp lệ phải có tối thiểu:

```json
{
  "schemaVersion": 1,
  "source": { "provider": "google-sheets" },
  "records": []
}
```

### Kết nối extension

1. Mở Taskboard → trang quản lý → **Đồng bộ Google Sheet**.
2. Nhập URL `/exec` vào `Endpoint URL`.
3. Nhập đúng giá trị `TASKBOARD_SYNC_TOKEN` vào `Access token`.
4. Bấm **Sync now**, xem preview và xác nhận apply.
5. Có thể bật auto sync khi mở Options; popup không tự gọi endpoint.

### Lỗi thường gặp

- `Unauthorized`: token trong Options không trùng `TASKBOARD_SYNC_TOKEN`.
- `Không tìm thấy tab Task 2026`: sai Spreadsheet ID hoặc tên tab không đúng.
- Response có `schemaVersion/source/records` sai: Apps Script đang chạy code cũ hoặc deploy chưa tạo version mới.
- URL `/dev` không truy cập được: dùng URL `/exec` của deployment.

Endpoint lỗi, sai schema hoặc HTTP non-2xx không làm thay đổi task local. Repo đã có parser/mapping và local storage; chưa có live endpoint nên chưa thể xác nhận dữ liệu Sheet thật, CORS/redirect hoặc quyền deploy Apps Script.
