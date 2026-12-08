# LMS BTL2

Hệ quản lý học tập cho Bài tập lớn 2 môn Hệ cơ sở dữ liệu. Ứng dụng dùng MySQL 8.4, Node.js 22, Express và EJS. Docker Compose khởi động web và cơ sở dữ liệu mẫu.

## Khởi động

Cần Node.js 22 trở lên và Docker Compose v2. Mở terminal tại thư mục chứa `compose.yaml` rồi chạy.

```sh
node scripts/setup.mjs
docker compose up --build -d --wait --wait-timeout 180
```

Mở [LMS](http://localhost:3000). Nếu đã đổi cổng, dùng giá trị `WEB_PORT` trong `.env`. Mật khẩu của các tài khoản mẫu là giá trị `DEMO_PASSWORD` mà lệnh cài đặt tạo trong cùng tệp.

| Vai trò | Tài khoản mẫu | Thao tác có thể thử |
|---|---|---|
| Sinh viên | `student@lms.test` | Mở môn đã ghi danh, xem thông báo, tài liệu, quiz và bài tập. Nộp bài, xem các lần nộp và điểm đã công bố. |
| Giảng viên | `staff@lms.test` | Mở lớp phụ trách ngay trên trang chính. Quản lý thông báo, tài liệu liên kết, quiz, bài tập, chấm và công bố điểm. |
| Admin | `admin@lms.test` | Quản lý tài khoản, danh mục và dữ liệu lớp, ghi danh theo nhóm, tra cứu lịch sử và xem báo cáo. |

Lớp mẫu `101` và `102` thuộc nhóm `1001`. Có thể thử nộp bài `501` bằng tên tệp, URL HTTPS và dung lượng. Mốc giờ trong LMS dùng UTC.

Admin có thể chuyển trạng thái tài khoản sang `DISABLED` để ngừng đăng nhập và giữ lịch sử. Giảng viên phụ trách lớp chấm và công bố điểm.

## Kiểm thử

Chạy kiểm thử khi web và MySQL đã sẵn sàng. Dùng môi trường demo hoặc môi trường kiểm thử vì các ca tích hợp tạo dữ liệu tạm.

```sh
npm test
npm run test:web
npm run test:db
```

`npm run test:db -- TC24` chạy riêng ca biên thời gian mở bài. Log SQL được ghi vào `test-results/`. GitHub Actions chạy cùng bộ kiểm thử trên MySQL mới. Xem [hướng dẫn kiểm thử](tests/README.md) và [dataset 1.000 tài khoản](docs/dataset-1000.md) nếu cần thử với quy mô lớn hơn.

## Mã nguồn và tài liệu

| Đường dẫn | Nội dung |
|---|---|
| [db/](db/) | Mô hình 24 bảng, khóa và ràng buộc, procedure, trigger, hàm thống kê, dữ liệu mẫu và truy vấn demo. |
| [web/](web/) | Giao diện EJS và các luồng HTTP theo vai trò. |
| [Báo cáo kỹ thuật](docs/report/README.md) | Mô hình dữ liệu, cơ chế giao dịch, phân quyền và cách minh họa kết quả. |
| [Hợp đồng SQL](docs/contracts.md) | Chữ ký routine và kết quả dành cho ứng dụng. |
| [Ràng buộc nghiệp vụ](docs/rb-matrix.md) | Chính sách, vị trí triển khai và mã ca kiểm thử. |

`docker compose down` dừng dịch vụ và giữ volume. Nếu cần xem lỗi, dùng `docker compose logs --tail=80 db web`.
