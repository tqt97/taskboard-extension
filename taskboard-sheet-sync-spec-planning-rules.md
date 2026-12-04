# Taskboard ↔ Google Sheets: Đồng bộ tab Task 2026

**Loại tài liệu:** Planning + Specification + Implementation Rules + Acceptance Criteria  
**Trạng thái:** Draft trước triển khai  
**Tác giả:** TuanTQ  
**Phiên bản:** 0.1.0  
**Ngày:** 2026-12-04  
**Repository:** `tqt97/taskboard-extension`

---

## 1. Mục tiêu

Tài liệu này chốt phạm vi và quy tắc để triển khai luồng kéo task từ tab Google Sheets **Task 2026** về Taskboard Extension, hiện lưu dữ liệu trong `chrome.storage.local`.

Giai đoạn hiện tại chỉ làm:

- Đồng bộ một chiều: **Google Sheet → Taskboard local**.
- Đồng bộ thủ công từ trang quản lý extension.
- Tự đồng bộ khi mở trang quản lý, có bật/tắt trong Settings.
- Chuẩn hóa field Sheet, ghép record ổn định, cập nhật task local mà không làm mất dữ liệu do Taskboard sở hữu.
- Preview thay đổi, báo kết quả, xử lý lỗi an toàn.

**Chưa làm trong giai đoạn này:** Chatwork notification/GAS trigger gửi Chatwork, ghi dữ liệu ngược lên Sheet, tab 2025, `Sheet6`, đăng nhập đa người dùng hoặc đồng bộ giữa nhiều thiết bị.

## 2. Bối cảnh và hiện trạng

### 2.1 Taskboard hiện tại

Repository hiện tại là Chrome/Edge Manifest V3 extension, React + TypeScript. Dữ liệu được lưu cục bộ bằng `chrome.storage.local`; model hiện gồm task, members, settings, task checklist/comments, status, priority, start/deadline/devup/staging/release và links. Extension hiện không cần quyền mạng để hoạt động.

Schema task chưa có contract nguồn ngoài như `sourceSystem`, `sourceRecordId`, raw source fields, source hash, hoặc quyền sở hữu từng field. Phần đồng bộ phải bổ sung các trường tương thích ngược, không thay thế toàn bộ schema hiện có.

### 2.2 Google Sheet được chốt

- Spreadsheet: `Copy of MENSQZIN Management`
- Tab phạm vi: **Task 2026**
- Tab ID (gid): `0`
- Locale: `en_US`
- Timezone: `Asia/Saigon`
- Header chính ở hàng 5; header phụ `Start`, `DEV UP EST` ở hàng 6.
- Sheet có 87 record dữ liệu được đọc trong vùng dữ liệu hiện tại; một số hàng trống hoặc chỉ có STT cần bỏ qua.
- Dữ liệu đang dùng có ngày ở định dạng `YYYY/MM/DD`, `MM/DD/YYYY`, và có thể cả date cell/serial. Các ô cũng có nội dung tự do như `Chưa xác định`, `Không`, `All`, link, multiline note.

### 2.3 Cấu trúc cột quan sát được

| Cột | Tên | Ý nghĩa / lưu ý |
|---|---|---|
| A | STT | Số thứ tự thay đổi được; tuyệt đối không làm khóa định danh |
| B | Received date | Ngày nhận task |
| C | PJ backlog Menqzin | Mã/tiêu đề Backlog, trường tốt nhất để nhận diện task |
| D | Spec JP | Tham chiếu Spec phía Nhật |
| E | QA/Fix request JP | Tham chiếu QA/Fix Request |
| F | Source review JP | Tham chiếu Source Review |
| G | Release | Ngày release mục tiêu hoặc nội dung như `Chưa xác định` |
| H | Task name (Link task tiếng Việt) | Tên task VN, đôi khi kèm URL/nội dung nhiều dòng |
| I | Design | Tham chiếu design |
| J | QA nội bộ | Tham chiếu QA nội bộ |
| K | Test case | Tham chiếu test case |
| L | Release | Tham chiếu/nội dung release note, không phải ngày mốc |
| M | Priority | Low / Medium / High quan sát được |
| N | Status | Workflow status nghiệp vụ của Sheet |
| O | Schedule / Start | Ngày bắt đầu |
| P | Schedule / DEV UP EST | Ngày dự kiến Devup |
| Q | Note | Ghi chú tự do, multiline; có thể chứa ngày và URL không có cấu trúc |
| R | PIC-Dev | Một hoặc nhiều tên, ví dụ phân cách bằng dấu phẩy |
| S | Loại task | SMALL / MIDDLE / BIG / All quan sát được |
| T | Actual time | Ví dụ `160h`; có thể thiếu hoặc có định dạng khác |

## 3. Nguyên tắc thiết kế

1. **Sheet là nguồn dữ liệu chuẩn** cho các field đã công bố là Sheet-owned.
2. Đồng bộ một chiều và có thể chạy lặp lại: kết quả phải idempotent.
3. Dùng external ID bền vững, không dùng STT, row number, title làm khóa chính.
4. Merge có chọn lọc theo field ownership; không replace toàn bộ `AppData` hoặc object task.
5. Lỗi kết nối, xác thực, JSON/schema hoặc dữ liệu bất thường không được làm mất dữ liệu local.
6. Người dùng có thể xem preview trước khi áp dụng; auto-sync dùng cùng engine và rule với manual sync.
7. Mọi giá trị Sheet gốc cần giữ lại để điều tra và cải tiến mapping.
8. Chỉ cấp quyền extension tối thiểu cần thiết. Không đưa Chatwork token hoặc credential quyền cao vào extension.
9. Không suy diễn mốc ngày từ ghi chú tự do.
10. Chatwork là phase riêng sau khi đồng bộ task ổn định.

## 4. Phạm vi chức năng

### 4.1 Trong phạm vi

- Cấu hình URL endpoint đọc JSON và access token chỉ đọc.
- Nút **Kiểm tra kết nối**.
- Nút **Đồng bộ ngay**.
- Tự động đồng bộ khi mở Options page, bật/tắt được.
- Preview: tổng số record, tạo mới, cập nhật, không đổi, bỏ qua, cảnh báo/lỗi.
- Chọn xác nhận áp dụng trong manual sync; auto-sync tự áp dụng các record hợp lệ theo cùng mapping sau khi cài đặt đã được xác nhận.
- Ghi trạng thái lần sync gần nhất, kết quả gần nhất và lỗi thân thiện (không ghi token).
- Tạo task mới hoặc cập nhật Sheet-owned fields ở task đã liên kết.
- Cập nhật local model/type, normalize, backup/rollback phù hợp.

### 4.2 Ngoài phạm vi

- Chatwork thông báo, GAS trigger/time-driven notification, dedupe notification.
- Ghi sửa task từ Taskboard lên Sheet.
- Đồng bộ nhiều sheet/tab hoặc nhiều spreadsheet.
- Tự xóa task local khi row bị xóa khỏi Sheet.
- Tự suy diễn ngày trong note, tự tạo member không kiểm soát.
- Background polling liên tục khi extension đóng.
- Đồng bộ xuyên máy; `chrome.storage.local` là theo browser profile.

## 5. Data contract cho GAS endpoint

GAS ở giai đoạn này chỉ là **read-only JSON adapter**; Chatwork không thuộc deliverable hiện tại.

### 5.1 Response mẫu

```json
{
  "schemaVersion": 1,
  "source": {
    "provider": "google-sheets",
    "spreadsheetId": "1XifN1cmwS91n-KFEzbla1PH85B3WvHFba80wGhqIzYs",
    "sheetId": 0,
    "sheetName": "Task 2026",
    "timeZone": "Asia/Saigon"
  },
  "generatedAt": "2026-12-04T04:07:24.263Z",
  "records": [
    {
      "rowNumber": 8,
      "values": {
        "stt": "4",
        "receivedDate": "2025/12/16",
        "pjBacklog": "MENSQZIN-1192 【超全権】リアル給与明細 設定数の表示について",
        "specJp": "Backlog",
        "qaFixRequestJp": "QAFR 1192",
        "sourceReviewJp": "SR 1192",
        "releaseTarget": "03/03/2026",
        "taskNameVi": "MENSQZIN-1192 【Super admin】Hiển thị lương chi tiết",
        "design": "Không",
        "internalQa": "Không",
        "testCase": "TC 1992",
        "releaseDocument": "RN 1192",
        "priority": "Medium",
        "status": "Done",
        "scheduleStart": "2025/12/17",
        "devUpEstimate": "2026/02/06",
        "note": "",
        "picDev": "Kiều",
        "taskType": "MIDDLE",
        "actualTime": ""
      }
    }
  ]
}
```

### 5.2 Contract requirements

- GAS đọc tab bằng `sheetId=0` hoặc tên tab đã cấu hình, không hard-code last row.
- Header recognition dựa vào hàng 5 và 6, với schema mapping được đặt trong một hằng số/versioned config.
- Trả một record theo mỗi hàng dữ liệu có nội dung; bỏ hàng trống/STT-only hoặc đánh warning rõ.
- Trả raw values dạng string/ISO có quy tắc rõ; tránh phụ thuộc locale trình duyệt.
- Có `schemaVersion`, `source`, `generatedAt`, `records`; trường thiếu trả `null` hoặc chuỗi rỗng nhất quán.
- Có thể trả `warnings` theo row/field; không đưa nội dung nhạy cảm không cần thiết vào lỗi.
- Endpoint chỉ read-only cho extension. Không dùng query tùy ý để đọc sheet khác.
- Kiểm tra response status, content type, kích thước và timeout phía extension.
- Nếu endpoint yêu cầu token, token chỉ cấp quyền đọc hạn chế, có thể thu hồi; credential không được là Chatwork token.

## 6. Schema Taskboard cần bổ sung

Bổ sung optional fields, tương thích với task hiện có:

```ts
interface TaskSource {
  system: "google_sheets";
  spreadsheetId: string;
  sheetId: number;
  externalId: string;
  rowNumber?: number;          // chỉ để trace, không phải identity
  sourceHash?: string;
  syncedAt?: string;
  rawStatus?: string;
  rawPriority?: string;
  rawTaskType?: string;
  sourceFields?: Record<string, string | null>;
  mappingVersion: 1;
}
interface Task {
  // existing fields...
  source?: TaskSource;
  actualTimeHours?: number;
  actualTimeRaw?: string;
  receivedAt?: string;
  sourceReferences?: Array<{ label: string; value: string }>;
  // Sheet-managed note should not collide with the local-only personal note.
  sourceNote?: string;
}
```

### 6.1 Model decisions

- `source.externalId` là khóa external; `rowNumber` chỉ hỗ trợ báo lỗi/trace vì sheet có thể sort/insert rows.
- Existing `note` được xem là local/personal field để không ghi đè note cá nhân. Note Sheet lưu trong `sourceNote`. UI có thể hiển thị riêng “Note từ Sheet”.
- `sourceFields` lưu các cột tài liệu/raw field để không mất thông tin; không cố biến `Không` hoặc mã tham chiếu thành URL.
- `actualTimeHours` parse được số + đơn vị giờ; `actualTimeRaw` luôn giữ bản gốc khi có giá trị.
- `description` có thể nhận phần text của Task name ngoài title, nhưng source raw vẫn được giữ để mapping có thể sửa sau.
- Mỗi field bổ sung cần được normalize, serialize JSON export/import và xử lý schema upgrade.

## 7. Mapping Sheet → Taskboard

| Sheet field | Taskboard target | Mapping / validation | Ownership |
|---|---|---|---|
| PJ backlog Menqzin | `source.externalId`, `title` fallback, raw source field | Extract mã task; giữ nguyên raw text. Nếu title tiếng Việt trống, derive title từ phần sau mã. | Sheet |
| Task name (Link task tiếng Việt) | `title`, `description`, parsed `links` | Trim; giữ newline; URL được trích an toàn; không parse HTML. Nếu trống dùng fallback từ PJ backlog. | Sheet |
| Received date | `receivedAt` | Normalize ngày; invalid/ambiguous → warning, không tự đoán. | Sheet |
| Schedule / Start | `startAt` | Date-only → định dạng chuẩn timezone Sheet; trống không xóa local value nếu field absent; empty-cell behavior theo §8. | Sheet |
| Schedule / DEV UP EST | `devup` | Ngày dự kiến; không suy từ Note. | Sheet |
| Release (G) | `release` | Chỉ ngày hợp lệ mới map; `Chưa xác định`/text khác giữ raw source field, không đặt deadline giả. | Sheet |
| Priority | `priority` | Low→low, Medium→medium, High→high; Unknown→warning và giữ giá trị cũ hoặc default cho task mới theo chính sách. | Sheet |
| Status | `status`, `source.rawStatus` | Dùng bảng §9; unknown không âm thầm biến thành Todo. | Sheet |
| PIC-Dev | `memberIds` | Split comma/semicolon/newline; trim, normalize tên; match member không phân biệt hoa thường. Ambiguous → warning; không tự merge hai member gần tên. | Sheet-derived |
| Loại task | `taskSize`, `source.rawTaskType` | SMALL→small; MIDDLE→medium; BIG→large; All→không map size, giữ raw. | Sheet |
| Actual time | `actualTimeHours`, `actualTimeRaw` | Parse `160h`, `8 h`, số thuần theo rule; giá trị khác giữ raw + warning. | Sheet |
| Note | `sourceNote` | Giữ multiline nguyên gốc; URL có thể clickable nhưng không suy diễn. | Sheet |
| Spec JP / QA-Fix / SR / Design / QA nội bộ / Test case / Release tài liệu | `sourceReferences[]` + `source.sourceFields` | Giữ label/value; `Không` là giá trị text, không phải URL. | Sheet |
| STT | `sourceFields.stt` (optional) | Chỉ tham khảo, không dùng ID. | Sheet metadata |
| Row number | `source.rowNumber` | Chẩn đoán/trace; thay đổi không được tạo task mới. | Metadata |

### 7.1 URL parsing từ Task name

- Chỉ nhận URL `http:` hoặc `https:` qua helper safe URL hiện có.
- Không biến `javascript:`, `data:`, `file:` thành link.
- Link được lưu trong `links` nếu phân loại được rõ; nếu không thì giữ trong description/source raw.
- Không loại bỏ URL khỏi source raw.
- Multiline text được giữ nguyên thứ tự và line break.

## 8. External ID và matching

### 8.1 Khóa ưu tiên

Tạo external ID theo thứ tự:

1. Trích toàn bộ mã ticket từ cột C theo pattern được kiểm tra trên dữ liệu thật: ví dụ `MENSQZIN-1207`, `MENSQZIN_IN-180`, `EST_IN-300`. Pattern cần cho phép ticket kết hợp/nhiều mã trong cùng một ô.
2. Với một row có nhiều mã, spec cần quyết định một row đại diện một task hay nhiều task. MVP mặc định **mỗi row là một Taskboard task**; chọn mã đầu tiên phù hợp làm `externalId`, giữ các mã còn lại trong `sourceFields` và warning nếu nhiều mã.
3. External ID đầy đủ: `gs:<spreadsheetId>:<sheetId>:<ticketKey>`.
4. Không có ticket key: tạo deterministic fallback từ spreadsheet ID + sheet ID + canonicalized raw task name + received date. Đánh dấu `identityConfidence: "low"`; preview yêu cầu chú ý. Không dùng row number vì sort/insert làm thay đổi identity.
5. Nếu thiếu cả backlog và task name: không import, báo row lỗi.

### 8.2 Trùng mã

- Hai row cùng ticket key: không tự ghi đè một cách tùy ý. Đánh dấu cả hai là duplicate conflict, yêu cầu người dùng xử lý/loại trừ.
- Nếu mã ticket chứa nhiều task logic nhưng trong sheet đại diện cùng một task, identity vẫn chỉ một record theo row; thực tế cần xác nhận ở spec trước coding.
- Existing local task trùng source external ID được upsert vào một task.
- Task local thủ công không có `source` không bị match theo title.

## 9. Status mapping

Status Taskboard hiện có: `todo`, `in_progress`, `review`, `dev_up`, `devup_review`, `fix_sr`, `staging_up`, `staging_review`, `fix_bug`, `release`, `done`.

| Status Sheet | Taskboard | Ghi chú |
|---|---|---|
| Translating | `in_progress` | Raw status được giữ |
| Estimating | `todo` | Cần status label riêng trong UI nếu muốn phân biệt estimating |
| In progress | `in_progress` |  |
| Dev up - Request SR | `dev_up` | Đã dev up, yêu cầu source review |
| Fix SR | `fix_sr` |  |
| QA | `review` |  |
| Fix request | `fix_bug` |  |
| STG-Release | `staging_up` | Đã lên staging, chờ release |
| Waiting action plan | `todo` | Cần phân biệt nguyên nhân bằng `rawStatus` |
| JP confirm | `devup_review` | Mô tả sheet nói JP confirm QA/SR/fix request; mapping gộp có mất phân biệt |
| Pending | `todo` | Đánh dấu raw status; không archive tự động |
| Done | `done` |  |
| Trống/không biết | Giữ status hiện tại nếu task đã có; task mới → `todo` kèm warning | Không âm thầm tuyên bố đây là mapping nghiệp vụ chính thức |

**Approval gate trước khi code:** Chủ task xác nhận bảng này hoặc chỉnh sửa. Mapping chỉ là tương thích model hiện tại; thông tin raw status luôn còn để khôi phục nghĩa. Có thể thêm `sourceStatusLabel` UI sau MVP nếu người dùng cần nhìn status chính xác của Sheet.

## 10. Field ownership và merge semantics

### 10.1 Sheet-owned

`title`, `description` được dẫn từ Sheet, `receivedAt`, `startAt`, `devup`, `release`, `priority`, `status`, `memberIds` (phần đồng bộ), `taskSize` khi giá trị không phải All, `actualTime*`, `sourceNote`, `sourceReferences`, `source`.

### 10.2 Taskboard-owned

Giữ nguyên khi upsert: `id` local, `createdAt`, `checklist`, `comments`, `archivedAt`, `snoozedUntil`, settings, local-only `note`, field UI/user chưa nằm trong mapping, reminder history.

### 10.3 Empty-cell behavior

Để tránh clear dữ liệu vì ô tạm thời bị bỏ trống:

- Field có giá trị hợp lệ từ Sheet → cập nhật field Sheet-owned.
- Field trống/null/invalid ở row đã liên kết → **không xóa giá trị local đã đồng bộ trước đó** trong MVP; báo field blank/invalid nếu có ý nghĩa.
- Nếu cần chủ ý xóa field trên Taskboard, cần cơ chế riêng (ví dụ sentinel `CLEAR`) hoặc quyết định product sau; không coi cell trống là lệnh xóa.
- Task mới không có dữ liệu cho field optional → để undefined/default hợp lệ.
- Giá trị dạng text `Chưa xác định` không phải ngày, giữ raw và không xóa mốc hiện có theo empty-cell rule.

### 10.4 Member handling

- Parse nhiều tên theo `,`, `;`, newline, bỏ whitespace.
- So khớp exact sau normalize Unicode/whitespace/lowercase với members local.
- Nếu không thấy member, không tự tạo member trừ khi user bật tùy chọn rõ ràng; MVP mặc định tạo placeholder member có tên chính xác, màu mặc định, và báo số member tạo mới trong preview, hoặc chặn row nếu có nhiều cách hiểu. (Quyết định cuối cần chốt trước khi code.)
- Không xóa member local khi không còn xuất hiện trong sheet.
- Gán nhiều PIC tương ứng nhiều member IDs.

## 11. Đồng bộ tự động và thủ công

### 11.1 Manual

1. Người dùng vào Options → Integrations/Sync.
2. Chọn **Kiểm tra kết nối** nếu cấu hình mới.
3. Bấm **Đồng bộ ngay**.
4. Extension lấy JSON, kiểm tra schema và normalize trước khi ghi.
5. Hiển thị preview: created/updated/unchanged/skipped/warnings/conflicts.
6. User xác nhận áp dụng; lưu backup snapshot trước lần ghi đầu và trước batch thay đổi lớn.
7. Hiển thị hoàn tất và timestamp.

### 11.2 Auto khi mở

- Cấu hình bật/tắt riêng; sau setup mặc định bật theo yêu cầu đã chốt.
- Auto-sync khi Options page được mở sau khi tải storage/configuration.
- Chống chạy chồng bằng `syncLock`/in-memory guard và cooldown; mở nhiều cửa sổ không gửi đồng thời.
- Dùng cùng fetch, validate, mapping, merge và log như manual.
- Có thể auto-apply record hợp lệ; cảnh báo/duplicate identity không apply tự động, chờ manual review.
- Nếu request fail, giữ local, hiển thị “Lần đồng bộ gần nhất…; hiện không kết nối được” và không lặp request liên tục.
- Popup mở không nhất thiết trigger full sync để tránh chậm UI; chỉ Options page trong MVP.
- Service worker không polling khi extension đóng.

### 11.3 Sync result model

```ts
interface SyncRunSummary {
  startedAt: string;
  finishedAt?: string;
  status: "success" | "partial" | "failed";
  created: number;
  updated: number;
  unchanged: number;
  skipped: number;
  warnings: number;
  errors: number;
  sourceGeneratedAt?: string;
  message?: string;
}
```

Chỉ lưu summary cuối và một số cảnh báo gần nhất, giới hạn kích thước; không lưu token, full response vô thời hạn hoặc nội dung nhạy cảm không cần thiết.

## 12. Kiến trúc và kỹ thuật

```text
Google Sheet: Task 2026
        ↓ read-only
Google Apps Script Web App JSON endpoint
        ↓ HTTPS (extension service worker)
validate response → map/normalize → diff/preview
        ↓ user confirm / safe auto apply
upsert by source.externalId → chrome.storage.local
        ↓
Options UI: last sync, counts, warnings, controls
```

### 12.1 GAS adapter

- Giai đoạn đầu chỉ GET/read; không cài Chatwork trigger.
- Dùng `SpreadsheetApp.openById` và chọn đúng tab theo `sheetId`/tên cấu hình.
- Parse header row 5–6. Cột P cần nhận sub-header DEV UP EST dù parent header bị merge/blank.
- Convert values một cách thống nhất; date cell dùng timezone của Sheet và trả `YYYY-MM-DD` cho date-only hoặc ISO datetime nếu có giờ.
- Endpoint chỉ trả các field whitelist; không trả hết 48 cột hay tabs khác.
- Có kiểm soát quyền truy cập phù hợp. Nếu web app public để extension đọc, dữ liệu có thể bị người có URL truy cập; cần chấp nhận rủi ro hoặc chọn cơ chế auth riêng.

### 12.2 Manifest V3 extension

- Network call qua background service worker; Options UI gửi message yêu cầu sync.
- Bổ sung host permission cụ thể cho endpoint GAS nếu kiến trúc fetch cần permission; tránh quyền `https://*/*` rộng.
- Nếu URL web app redirect sang `script.googleusercontent.com`, xử lý permission/CORS/redirect thực nghiệm trước khi chốt; không giả định fetch chạy chỉ vì endpoint mở được trên browser.
- Không đặt access token trong source code; settings lưu token user-provided trong `chrome.storage.local` là có thể đọc bởi người có profile access, nên token phải giới hạn/rotate được.
- Request timeout, response-size cap, retry tối đa có backoff cho lỗi transient; không retry 4xx auth/permission.
- UI không block thao tác local khi sync đang chạy.

### 12.3 Storage và concurrency

- Dùng storage adapter hiện có; gọi `loadData`/`saveData` hoặc API chuyên biệt không bypass normalize/merge logic.
- Upsert cần kiểm tra snapshot mới nhất trước commit, tránh ghi đè thay đổi người dùng đồng thời.
- Ghi theo một transaction logic trên chrome.storage API: đọc latest → merge → validate → backup nếu cần → set.
- Không cho hai sync chạy đồng thời; không chạy sync khi import/restore/replace đang diễn ra.
- Giữ compatibility với JSON export/import cũ; task không có `source` tiếp tục hoạt động bình thường.

## 13. Security, privacy, reliability

- Sheet là dữ liệu nội bộ; chia sẻ public endpoint đồng nghĩa người biết URL có thể đọc dữ liệu. Nêu rõ trong hướng dẫn deploy.
- Chỉ whitelist các trường dùng cho Taskboard; không expose tab khác hoặc toàn bộ spreadsheet.
- Token endpoint không phải Chatwork token; không ghi token vào logs, changelog, screenshot, ZIP mẫu hoặc Git.
- Escape/render mọi giá trị Sheet như text; không dùng `dangerouslySetInnerHTML`.
- Validate URLs; giới hạn độ dài title/description/note/references theo model.
- On invalid schema, abort entire run before mutation. On row-level invalid data, isolate row; valid rows may be applied only per stated confirmation policy.
- Export JSON backup trước lần sync đầu; có hướng dẫn restore.
- Ghi lỗi rõ: network, auth, schema version, invalid row, duplicate ticket key, ambiguous date, missing identity.

## 14. Kế hoạch triển khai

### Phase 0 — Chốt quyết định nghiệp vụ

- Xác nhận mapping status.
- Xác nhận row có nhiều ticket key xử lý như một task hay nhiều task; MVP đề xuất một row = một task, mã đầu tiên làm identity.
- Chốt behavior cho PIC chưa có trong Members.
- Chốt blank-cell giữ giá trị cũ; sentinel clear nếu cần để phase sau.
- Chốt auto-sync khi mở Options tự apply valid rows; conflict rows cần review.

**Deliverable:** spec được phê duyệt, sample fixtures đại diện.

### Phase 1 — GAS read-only JSON endpoint

- Implement reader tab 2026, header 5/6, field whitelist, row filtering, date serialization.
- Return `schemaVersion: 1` response.
- Thử bằng dữ liệu thật với các case multiline, link, blank, unknown status, date text.
- Không triển khai Chatwork.

**Deliverable:** deployed test endpoint và JSON fixture.

### Phase 2 — Domain model + parser/mapping

- Thêm source metadata, receivedAt, references, actual time fields vào types/normalizer.
- Tách module `sheet-sync` cho validation, canonical ID, date parsing, status/priority/taskSize/PIC mapping, diff.
- Viết fixtures và unit tests cho dữ liệu Sheet thực đã ẩn credential.
- Schema migration/export-import compatibility.

**Deliverable:** parser thuần, deterministic, không gọi mạng.

### Phase 3 — Safe upsert/storage

- Implement merge theo source ownership và local ownership.
- Chống duplicate ID, duplicate rows, stale writes, empty-cell clearing.
- Tạo backup trước apply; đảm bảo fail không mutate.
- Chạy kiểm thử idempotence và preserve-local-fields.

**Deliverable:** sync engine từ JSON fixture vào local data model.

### Phase 4 — Endpoint connection + manual sync UI

- Cấu hình endpoint/token, test connection, manual fetch/preview/apply.
- UI result counts/warnings/error; logs giới hạn.
- Error boundaries, timeout và retry phù hợp.

**Deliverable:** người dùng chạy manual sync và kiểm tra kết quả.

### Phase 5 — Auto-sync on Options open

- Thêm toggle, debounce/cooldown, single-flight lock.
- Auto-apply valid non-conflicting rows; báo các row cần review.
- Giữ UI usable khi lỗi/offline.

**Deliverable:** auto sync có thể bật/tắt và không tạo duplicate.

### Phase 6 — Documentation and release

- Cập nhật README, USER_GUIDE, ARCHITECTURE, PRIVACY, CHANGELOG.
- Hướng dẫn tạo/deploy GAS endpoint, lấy URL, cấu hình extension, hiểu quyền riêng tư, backup/restore, revoke token.
- Build/typecheck/test/format; kiểm thử nạp unpacked trên Chrome/Edge nếu môi trường cho phép.
- Đóng gói ZIP/release theo quy trình repo.

**Deliverable:** release candidate được nghiệm thu. Chatwork được lên kế hoạch riêng sau.

## 15. Implementation rules

1. Không chỉnh sửa Sheet trong sync.
2. Không chạm tab 2025 hoặc Sheet6.
3. Không gửi Chatwork trong phase hiện tại.
4. Không dùng STT/row number/title làm khóa ổn định.
5. Không clear local field bởi blank/invalid cell.
6. Không replace snapshot `AppData` bằng response remote.
7. Không làm mất comments/checklist/archive/snooze/local note/settings.
8. Không thay status unknown thành Todo mà không warning.
9. Không đoán format ngày ambiguous; báo để xử lý.
10. Không parse ngày trong Note làm milestone.
11. Không tự động xóa task local khi sheet row bị xóa.
12. Không expose secret/token; không commit URL có secret.
13. Mọi mapping phải tập trung trong module/config versioned, không rải điều kiện trong UI.
14. Parser phải thuần, deterministic, không phụ thuộc DOM/chrome APIs.
15. UI chỉ gọi sync service; business rules nằm trong domain modules.
16. Mỗi sync run phải có summary và outcome có thể đọc được.
17. Snapshot/schema lỗi → abort trước khi ghi storage.
18. Partial row errors → cách ly row, không làm thất bại các row hợp lệ ngoài policy đã chốt.
19. Backup/restore và legacy import/export phải tương thích.
20. Không thêm quyền extension rộng hơn nhu cầu và không có căn cứ.

## 16. Test strategy

### Parser/mapping tests

- Header hai hàng; parent header blank ở cột P.
- Empty row, STT-only row, missing backlog, missing task name.
- Ticket patterns: `MENSQZIN-1207`, `MENSQZIN_IN-180`, `EST_IN-300`, nhiều ticket trong một cell.
- Duplicate ticket key.
- Date-only các dạng quan sát được; actual Google Date; serial; invalid/ambiguous value.
- URL an toàn và URL scheme không an toàn.
- Multiline Task name và Note.
- Mọi priority, status biết được, unknown status.
- SMALL/MIDDLE/BIG/All và Actual time có/không có `h`.
- PIC một người, nhiều người, separator khác nhau, member ambiguous.

### Sync/storage tests

- First sync creates đúng số task hợp lệ.
- Repeated sync không tạo duplicate và phân loại unchanged.
- Changed source-owned field cập nhật.
- Blank source cell không xóa dữ liệu cũ.
- Taskboard-owned checklist/comments/archive/snooze/note vẫn nguyên.
- Manual local task không bị match theo title.
- Duplicate identity không tự ghi đè.
- Network/auth/JSON/schema error không mutate.
- Concurrent local update được giữ hoặc sync báo conflict.
- Export/import legacy task không có metadata nguồn vẫn hợp lệ.

### Integration/UI tests

- Endpoint success, timeout, 401/403, 500, invalid JSON, schema mismatch.
- Preview counts chính xác; confirmation apply đúng diff.
- Auto-sync toggle on/off; mở nhiều Options không chạy đúp.
- Lỗi hiển thị có hướng xử lý; local task CRUD dùng được khi endpoint down.

## 17. Acceptance criteria — Definition of Done

### Spec/data

- [ ] Chỉ tab `Task 2026` được đọc.
- [ ] Endpoint trả contract versioned và chỉ field whitelist.
- [ ] Mọi field mapping có rule, validation, ownership và fallback.
- [ ] Status mapping, multi-ticket identity, PIC-missing behavior được người dùng chốt.

### Correctness

- [ ] Hàng trống/STT-only bị bỏ qua.
- [ ] External ID ổn định qua sort/insert row.
- [ ] Sync lặp không tạo task trùng.
- [ ] Date invalid/ambiguous và status unknown được báo, không âm thầm đoán.
- [ ] Sheet blank không xóa field local.
- [ ] Sheet-owned fields cập nhật được, local-owned fields được bảo toàn.
- [ ] Task không còn trong Sheet không bị xóa.
- [ ] Duplicate identity được cách ly.

### UX/reliability

- [ ] Có manual sync và auto-sync on open bật/tắt được.
- [ ] Có preview/summary created, updated, unchanged, skipped, warnings, errors.
- [ ] Network/schema lỗi giữ nguyên local data.
- [ ] Auto-sync không block CRUD và chống chạy chồng.
- [ ] Có last-sync time, backup và hướng dẫn khôi phục.

### Security/docs/release

- [ ] Không có Chatwork token/secret trong extension hoặc repo.
- [ ] GAS chỉ expose dữ liệu cần thiết và được tài liệu hóa rủi ro truy cập.
- [ ] Quyền Manifest V3 tối thiểu, host permission cụ thể.
- [ ] README, architecture, privacy, user guide, changelog cập nhật.
- [ ] Build, typecheck, unit/integration tests và package/load thủ công hoàn thành.

## 18. Quyết định cần xác nhận trước coding

Đây là các điểm ảnh hưởng trực tiếp đến kết quả sync; đề xuất mặc định được ghi kèm để có thể chốt nhanh:

1. **Một row chứa nhiều mã task:** mặc định một row = một Taskboard task, mã ticket đầu tiên làm identity, các mã khác được giữ raw và cảnh báo.
2. **Status mapping:** dùng bảng §9, nhưng các status gộp (`Estimating`, `Waiting action plan`, `Pending`, `JP confirm`) sẽ giữ raw label và hiển thị warning/metadata.
3. **PIC chưa có trong Members:** đề xuất tự tạo member placeholder theo exact name và cho xem trước số member mới; không fuzzy-merge.
4. **Auto-sync:** đề xuất bật mặc định sau khi người dùng cấu hình endpoint và bấm test connection lần đầu; các record hợp lệ tự áp dụng, conflicts/errors không tự áp dụng.
5. **Xóa dữ liệu nguồn:** ô trống và row bị xóa không xóa task/field local; muốn clear phải dùng hành động riêng ở phase sau.

Sau khi các quyết định này được chốt, tài liệu đủ để triển khai parser → local upsert → manual sync → auto-sync. Chatwork được tách thành phase sau và không làm thay đổi contract sync ngoài phần trigger/notification.
