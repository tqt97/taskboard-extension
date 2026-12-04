# Quyền riêng tư và xử lý dữ liệu

Taskboard thiết kế local-first. Task, member, cài đặt, trạng thái nhắc và backup được lưu bằng `chrome.storage.local` trong profile extension. Source không gửi dữ liệu tới server, không có analytics, không truy cập nội dung tab, browsing history, cookie hoặc thông tin tài khoản.

Quyền `storage`, `alarms`, `notifications` dùng cho lưu dữ liệu, lịch nhắc và thông báo. Export tải Blob từ trang options, không cần quyền downloads.

JSON/CSV export chứa thông tin task và link do người dùng nhập. Hãy lưu file ở nơi phù hợp. Backup tự động giữ tối đa 10 bản trong extension, nhưng không thay thế bản export bên ngoài. Gỡ extension/xóa dữ liệu extension có thể làm mất dữ liệu.
