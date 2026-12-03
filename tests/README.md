# Cách kiểm thử

`npm test` chạy kiểm tra nhanh trên code của khung. `npm run test:web` cần web và MySQL đang chạy. Các check HTTP mẫu kiểm tra login, quyền theo vai trò và bài tập đã seed.

**44 case của nhóm** nằm trong [cases.json](cases.json). Mỗi mã có dữ liệu đầu vào, kết quả mong đợi, task và người phụ trách. Các hàm để điền nằm trong `sql/TV01.mjs` đến `sql/TV05.mjs`. Tìm TestID để mở đúng hàm.

- `node tests/sql/run.mjs TC01` xác nhận bảng và các loại constraint nền.
- `node tests/sql/run.mjs TC02` đếm hàng thực tế ở mọi bảng.
- `TC18` và `TC19` thử hai procedure truy vấn với tham số và kết quả cụ thể.
- `TC24` kiểm cả trước mở, đúng giờ mở và sau giờ mở. Test so khớp mã lỗi và chạy trong transaction riêng.
- 39 hàm còn lại gọi `pending(...)`. Thay bằng thao tác và assertion theo mô tả. Cần DB riêng để thử ghi/xóa và 2 kết nối cho TC13/TC26.

Hàm `queryRows(sql)` trả mảng các hàng, mỗi hàng là mảng chuỗi. `mysql(sql)` dùng một phiên MySQL cho **toàn bộ chuỗi SQL**. Muốn test transaction, gom setup/action/assert SQL cùng một lần gọi. Với procedure tự COMMIT, dùng fixture thử riêng và dọn dữ liệu có chủ đích. Với HTTP, gọi qua fetch và dùng session thật như ở [web.test.mjs](api/web.test.mjs).

`node tests/sql/run.mjs` không có tham số sẽ chạy cả danh mục. Mã thoát `0` khi tất cả case đã chọn PASS, `1` khi có FAIL/TODO, `2` khi DB/đối số chưa sẵn sàng. Mỗi lần chạy lưu JSON riêng trong `test-results/`. Người chạy tải log lên dòng Notion tương ứng sau khi kiểm tra.

## GitHub Actions

Workflow [LMS CI/CD](../.github/workflows/ci-cd.yml) dựng MySQL 8.4 và web trên volume mới, chạy unit test, test HTTP và `node tests/sql/run.mjs --ci`. Chế độ CI báo `TODO` cho nghiệp vụ đang làm và hoãn TC02 (đủ dữ liệu seed) cùng TC44 (gói nộp) đến bước phát hành. Ca `FAIL` khác làm workflow thất bại. Log SQL có mã commit trên GitHub Actions và được lưu trong artifact.

Khi một GitHub Release được công bố, workflow yêu cầu toàn bộ 44 ca SQL đạt trước khi đẩy Docker image web lên GHCR. Image dùng tag `sha-<commit>`. Tải image từ package của repo bằng tài khoản có quyền đọc. Thông tin tài khoản demo phục vụ kiểm thử được tạo trong runner.
