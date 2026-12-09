# Taskboard — Local Task Manager

Chrome và Edge extension quản lý task cá nhân/nhóm nhỏ. Taskboard mở nhanh từ popup, có trang quản lý riêng, lưu toàn bộ dữ liệu trên thiết bị và nhắc các mốc công việc theo lịch.

## Tính năng

- CRUD task với deadline tùy chọn; Devup, Staging up và Release tùy chọn.
- Workflow status Todo, In progress, Review, Dev up, Devup review, Fix SR, Staging up, Staging up review, Fix bug, Release, Done; thời gian được so với milestone kế tiếp theo status.
- Mô tả nhiều dòng, note/comment trạng thái và link Pull request, Spec, Design, Bug.
- Độ khó task theo 4 level: Dễ, Trung bình, Khó, Rất khó; checklist và comment history.
- Archive/restore, undo khi xóa, snooze reminder 1 giờ và click notification để mở task.
- Tìm kiếm nhanh, lọc theo trạng thái/ưu tiên/member/độ khó, archive và bộ lọc nhanh; popup lọc member/trạng thái và sort theo ngày; có phân trang.
- Shortcut `Ctrl/Cmd + K` để tìm, `N` để tạo task, `Esc` để đóng editor.
- Popup tổng quan nhỏ gọn; trang quản lý có overview, danh sách task và member.
- Notification từ Manifest V3 service worker. Cấu hình nhắc chung theo từng loại mốc, chọn giờ/ngày.
- Cài múi giờ, mặc định `Asia/Ho_Chi_Minh`; đặt kích thước trang, tên hiển thị và giao diện sáng/tối.
- Import JSON kiểu gộp/thay thế, kiểm tra dữ liệu, báo dòng lỗi và cấp ID mới khi trùng.
- Export JSON đầy đủ hoặc CSV task (UTF-8 BOM, dùng tốt với Excel).
- Backup tự động hằng ngày, tối đa 10 bản; xem và khôi phục trong trang Import / Export.
- Theo dõi release readiness theo task: Staging + Done + QA đã xác nhận + release note; lưu người/thời điểm QA và release, hiển thị điều kiện còn thiếu trên task Done.
- Không có server, tài khoản, analytics hoặc phụ thuộc mạng để dùng. Dữ liệu nằm trong `chrome.storage.local`.

## Tải bản cài đặt sẵn (không cần Node.js)

Tải ZIP đã build sẵn tại [Releases – bản mới nhất](https://github.com/tqt97/taskboard-extension/releases/tag/latest) rồi:

1. Tải file **taskboard-extension.zip** trong mục Assets.
2. Giải nén ZIP vào một thư mục.
3. Mở `chrome://extensions` (Chrome) hoặc `edge://extensions` (Edge).
4. Bật **Developer mode**.
5. Chọn **Load unpacked** và chọn thư mục vừa giải nén (thư mục có `manifest.json`).

Mỗi lần có cập nhật trên nhánh `main`, GitHub Actions sẽ tự build và cập nhật ZIP trong Release này. Nếu link báo chưa có bản phát hành, đợi workflow **Build and package extension** chạy xong trong tab **Actions**.

## Cài đặt từ source

### Dành cho người dùng

1. Tải và giải nén `taskboard-extension.zip`.
2. Mở `chrome://extensions` (Chrome) hoặc `edge://extensions` (Edge).
3. Bật **Developer mode**.
4. Chọn **Load unpacked** và trỏ tới thư mục `dist` bên trong thư mục đã giải nén.
5. Ghim Taskboard lên toolbar. Mở popup hoặc vào **Tùy chọn / Options** để dùng trang quản lý.

### Dành cho phát triển

Cần Node.js 20+ và npm.

```bash
npm install
npm run typecheck
npm run build
npm run test
npm run format:check
```

Nạp thư mục `dist` vào trình duyệt theo hướng dẫn bên trên. `npm run dev` chỉ dùng xem UI trong trình duyệt thường; các API extension và thông báo cần chạy bản build trong Chrome/Edge.

## Cấu trúc dự án

```text
public/                 Manifest và icon extension
src/background/         Service worker: reminders, alarms, daily backup
src/components/         TaskEditor, TaskCard dùng chung
src/lib/                Types, storage, date format, import/export
src/popup/              Giao diện popup
src/options/            Trang quản lý đầy đủ
src/styles/             Design tokens và responsive styles
docs/                   Hướng dẫn sử dụng, kiến trúc, bảo mật, QA
```

## Quyền extension

| Quyền           | Lý do                                                                  |
| --------------- | ---------------------------------------------------------------------- |
| `storage`       | Lưu task, member, cài đặt, trạng thái notification và 10 backup local. |
| `alarms`        | Lên lịch nhắc và backup mỗi ngày.                                      |
| `notifications` | Hiển thị nhắc việc hệ điều hành.                                       |

Extension không yêu cầu quyền đọc trang web, lịch sử duyệt web hay truy cập mạng. Có thể xóa dữ liệu bằng cách gỡ extension hoặc xóa storage của extension; hãy export JSON trước khi gỡ nếu muốn giữ dữ liệu.

## Mô hình nhắc việc và backup

Service worker tạo alarm tiếp theo từ các milestone đang bật, chỉ nhắc task chưa Done và không lặp lại cùng một lần nhắc. Backup được gắn ngày theo timezone đã chọn, chạy khi cài/khởi động và kiểm tra theo alarm định kỳ, sau đó giữ 10 phiên bản gần nhất. Đây là bản backup trong storage extension; người dùng vẫn nên export JSON ra nơi khác khi cần bản sao độc lập.

## Release readiness

Trong form task, thêm từng câu hỏi QA bắt buộc, xác nhận từng câu sau khi kiểm tra và ghi release note dưới dạng nội dung hoặc link. Task chỉ sẵn sàng release khi đã ở bước Staging trở đi, status là **Done**, có ít nhất một câu QA và mọi câu đã xác nhận, đồng thời có release note. Có thể đánh dấu **Đã release** khi đủ điều kiện; thời gian và người xác nhận được lưu cùng task. Export JSON giữ đầy đủ dữ liệu tracking; CSV có các cột release note, QA, mức sẵn sàng và thông tin release. Với task cũ, câu hỏi QA/release note bắt đầu trống và cần nhập để đánh giá readiness.

## Tài liệu

- [PDF hướng dẫn cài đặt và sử dụng](output/pdf/Taskboard-Huong-dan-cai-dat-su-dung.pdf)
- [Google Sheet sync và mapping](docs/SHEET_SYNC.md)

- [Hướng dẫn sử dụng chi tiết](docs/USER_GUIDE.md)
- [Kiến trúc và dữ liệu](docs/ARCHITECTURE.md)
- [Quyền riêng tư và dữ liệu](docs/PRIVACY.md)
- [Đóng góp](CONTRIBUTING.md)
- [Lịch sử thay đổi](CHANGELOG.md)

## Tác giả

**TuanTQ** · [github.com/tqt97](https://github.com/tqt97)

Phát hành theo giấy phép MIT. Xem [LICENSE](LICENSE).
