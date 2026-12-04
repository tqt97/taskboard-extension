# Hướng dẫn sử dụng Taskboard

## 1. Cài extension

1. Giải nén ZIP vào thư mục dễ tìm.
2. Mở `chrome://extensions` hoặc `edge://extensions`.
3. Bật **Developer mode** ở góc trên.
4. Chọn **Load unpacked** và chọn thư mục `dist`.
5. Ghim icon Taskboard để mở popup bằng một lần bấm.

Trên Chrome/Edge, extension chạy hoàn toàn cục bộ trên profile trình duyệt hiện tại. Nếu dùng nhiều máy hoặc nhiều profile, hãy tự export/import dữ liệu.

## 2. Popup và trang quản lý

Popup dành cho thao tác nhanh: xem số task đang mở, sắp đến hạn, đã xong; tìm kiếm; lọc member/trạng thái và sort theo ngày; tạo/sửa/xóa task; chuyển trang. Chọn icon mở trang quản lý để vào trang rộng với tổng quan, lọc theo member, cấu hình và backup.

## 3. Tạo task

1. Chọn **Tạo task**.
2. Nhập tiêu đề; chọn status, ngày nhận task; deadline có thể để trống và bổ sung sau.
3. Chọn trạng thái theo workflow và một hoặc nhiều member.
4. Có thể thêm mô tả nhiều dòng, ngày bắt đầu, Devup, Staging up, Release và các URL PR/Spec/Design/Bug.
5. Chọn độ khó, nhập checklist/comment nếu cần rồi lưu task. Có thể sửa bằng cách chọn tiêu đề/task; xóa luôn hỏi xác nhận và có thể **Hoàn tác** trong vài giây.

Mốc ngày giờ được lưu theo ISO 8601. Trường nhập, hiển thị và lập lịch thông báo đều dùng timezone đã chọn trong cài đặt.

### Workflow status và thời gian

Status đi theo quy trình:

```text
Todo → In progress → Review → Dev up → Devup review → Fix SR
                                  ↓                  ↘
                              Staging up → Staging up review → Fix bug
                                                ↓                 ↘
                                             Release → Done
```

Task chưa `dev_up` sẽ được so với lịch Devup; nếu chưa nhập lịch Devup thì
dùng Deadline. Sau `dev_up`, hệ thống kiểm tra Staging up; sau `staging_up`,
hệ thống kiểm tra Release. Quá hạn chỉ xảy ra khi mốc kế tiếp bị trễ, không
phải vì một mốc đã hoàn thành nằm trong quá khứ.

## 4. Member

Trong tab **Members**, thêm member bằng tên. Một task có thể được gán cho nhiều member. Khi xóa member, extension hỏi xác nhận và gỡ member đó khỏi các task liên quan; task vẫn được giữ lại.

## 5. Tìm kiếm và bộ lọc

Tìm kiếm theo tiêu đề/mô tả/note. Bộ lọc task hỗ trợ trạng thái, ưu tiên,
member, độ khó và task đang dùng/lưu trữ; popup giữ bộ lọc gọn theo member và
trạng thái, kèm sort theo các ngày. Số lượng mỗi trang chỉnh trong **Cài đặt
nhắc nhở → Số task mỗi trang**.

## 6. Nhắc việc

Trong **Cài đặt nhắc nhở**, bật/tắt và nhập số giờ/ngày cần báo trước độc lập
cho Deadline, Devup, Staging up, Release. Service worker chỉ nhắc mốc đang
active theo workflow; không nhắc lại mốc đã hoàn thành. Quy tắc áp dụng cho
task chưa Release/Done và chưa archive. Có thể snooze một task 1 giờ; click
notification sẽ mở editor của task đó.

Timezone mặc định `Asia/Ho_Chi_Minh`; thay đổi timezone sẽ ảnh hưởng định dạng ngày giờ, thời điểm nhắc và ngày ghi backup.

## 7. Backup, import và export

- **Export JSON đầy đủ:** task, member, settings; dùng để sao lưu/khôi phục.
- **Export CSV:** xuất danh sách task cho Excel/Google Sheets. CSV không chứa cấu hình và thông tin member đầy đủ như JSON.
- **Import JSON – Gộp:** giữ dữ liệu đang có; task/member trùng ID được xử lý an toàn, task trùng ID nhận ID mới.
- **Import JSON – Thay thế:** thay toàn bộ task/member/settings bằng dữ liệu đọc được. Xác nhận trước khi ghi.
- Status cũ `waiting_jp_confirm` khi import hoặc đọc dữ liệu local sẽ được map
  sang `devup_review`; các task cũ không bị xóa.
- Dòng thiếu tên task hoặc deadline hợp lệ bị bỏ qua và được ghi vào thông báo import. JSON sai cú pháp bị từ chối.
- **Backup tự động:** một phiên bản mỗi ngày, lưu tối đa 10 bản trong storage của extension. Chọn **Khôi phục** để thay dữ liệu hiện tại; ứng dụng hỏi xác nhận.

Backup nội bộ đi theo profile trình duyệt và có thể mất nếu xóa dữ liệu extension. Nên tải JSON định kỳ ra ổ đĩa/cloud mà bạn tin cậy.

## 8. Gỡ cài đặt

Trước khi gỡ extension, export JSON nếu cần giữ dữ liệu. Xóa extension hoặc xóa dữ liệu extension sẽ xóa dữ liệu local.

## Khắc phục nhanh

**Không thấy notification:** kiểm tra notification của Chrome/Edge trong OS, kiểm tra mốc và rule đã bật, kiểm tra task chưa Done, xác nhận thời điểm nhắc chưa trôi qua. Sau khi sửa task/settings, service worker sẽ tính lại lịch.

**Extension không cập nhật sau khi build:** tại trang Extensions nhấn nút Reload cho Taskboard. Dùng đúng thư mục `dist`, không nạp thư mục source.

**Import báo lỗi:** file JSON cần là export Taskboard có key `tasks` dạng mảng; kiểm tra cú pháp, deadline ISO hợp lệ và tạo file export mới nếu cần.
