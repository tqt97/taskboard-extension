# Đóng góp

Cảm ơn bạn quan tâm đến Taskboard. Hãy giữ mục tiêu local-first, nhỏ gọn và dễ bảo trì.

## Quy trình

1. Fork repo và tạo branch ngắn gọn, ví dụ `feat/task-tags` hoặc `fix/reminder-timezone`.
2. Cài Node.js 20+; chạy `npm install`.
3. Thực hiện thay đổi theo trách nhiệm từng module; tránh gom logic nghiệp vụ vào JSX.
4. Chạy `npm run typecheck` và `npm run build`.
5. Mở `dist` bằng Chrome/Edge để kiểm tra tương tác, responsive, storage và notification liên quan.
6. Mở Pull Request với mục tiêu, giải pháp, ảnh chụp UI nếu có, cách kiểm tra và thay đổi quyền/ dữ liệu.

## Quy tắc source

- TypeScript strict, đặt tên rõ ràng, component nhỏ có một trách nhiệm.
- Giữ domain types trong `src/lib/types.ts`; xử lý import/export trong `transfer.ts`.
- Dữ liệu lưu bền phải có schema và hướng migration khi đổi cấu trúc.
- Không đưa secrets, telemetry, backend hoặc quyền extension mới nếu không có lý do rõ ràng.
- Permission mới phải được mô tả trong manifest, README và docs/PRIVACY.md.
- UI cần hoạt động với keyboard, trạng thái rỗng, lỗi, màn hình nhỏ và reduced motion.
- Không lưu dữ liệu task vào console/log.

## Commit và báo lỗi

Commit message theo Conventional Commits, ví dụ `feat: add task tags` hoặc `fix: reschedule reminders after import`. Bug report nên có trình duyệt/OS, các bước tái hiện, kết quả mong đợi và thực tế; xóa thông tin nhạy cảm khỏi file export trước khi đính kèm.
