# Kiểm thử LMS

Khởi động web và MySQL theo [hướng dẫn cài đặt](../README.md#khởi-động), rồi chạy các lệnh sau trong thư mục gốc.

| Lệnh | Nội dung |
|---|---|
| `npm test` | Kiểm tra đầu vào, mật khẩu, ánh xạ lỗi và chữ ký procedure. |
| `npm run test:web` | Đăng nhập thật qua HTTP và kiểm tra quyền, thao tác theo vai trò và luồng nộp bài. |
| `npm run test:db` | Chạy toàn bộ 44 ca trên MySQL với dữ liệu mẫu. |
| `npm run test:db -- TC24` | Chạy riêng ca biên thời điểm mở bài. |
| `node scripts/db.mjs demo` | Minh họa truy vấn báo cáo và đối soát bộ đếm trước, sau khi nộp và xóa lượt nộp. |

[Dữ liệu và kết quả mong đợi của 44 ca](cases.json) được tra cứu theo mã `TC01` đến `TC44`. Các ca chạy trong [tests/sql/](sql/) được tổ chức theo nghiệp vụ.

Bộ kiểm thử cần cơ sở dữ liệu demo. Các ca cài đặt sạch đối chiếu bảng và dữ liệu mẫu, còn các ca tích hợp tạo dữ liệu riêng và dọn sau khi chạy. Các ca tranh chấp dùng hai kết nối MySQL.

Runner SQL ghi thời điểm, mã commit và kết quả của từng ca vào `test-results/run-*.json`. Mã thoát `0` nghĩa là tất cả ca đã chọn đạt, `1` nghĩa là có ca lỗi, `2` nghĩa là đối số hoặc cơ sở dữ liệu chưa sẵn sàng.

## Kiểm thử trên GitHub

[Workflow GitHub Actions](../.github/workflows/ci-cd.yml) dựng MySQL 8.4 trên volume mới và chạy cả ba bộ kiểm thử. Log SQL được lưu dưới dạng artifact. Khi công bố GitHub Release, workflow chỉ đẩy image web có tag theo commit lên GHCR sau khi kiểm thử thành công.

Có thể tạo một môi trường Compose riêng để thử giao diện với [dataset 1.000 tài khoản](../docs/dataset-1000.md).
