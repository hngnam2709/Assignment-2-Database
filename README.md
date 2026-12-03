# LMS BTL2 · Khung code cho nhóm 5 người

Đăng nhập bằng tài khoản mẫu, mở form và điền các `TODO` trong phần SQL của từng người. Web đã truyền tham số đến đúng procedure/hàm. Khi gặp thông báo như `sp_Enrollment_Insert chờ T08 trong db/02_routines_enrollment.sql`, mở file đó và tìm `TODO(T08/TV02)`.

## Chạy lần đầu

Cần **Node.js 22 trở lên** và **Docker Desktop hoặc Docker Engine có Compose v2**. Trên Windows, bật Docker Desktop ở chế độ Linux containers. Giải nén ZIP và mở terminal ngay trong thư mục chứa `compose.yaml`.

```sh
node scripts/setup.mjs
docker compose up --build -d
docker compose ps
```

Khi `db` hiện `healthy` và `web` hiện `Up`, mở **http://localhost:3000**. Mật khẩu cho cả ba tài khoản mẫu là giá trị `DEMO_PASSWORD` trong file `.env` vừa tạo. Mỗi máy tạo mật khẩu riêng. Các thư mục `local/` và `.env` nằm trong `.gitignore`.

| Đăng nhập | Thử ngay | Khi viết xong SQL |
|---|---|---|
| `student@lms.test` | Xem bài tập 501 và hạn nộp của lớp L01 | Nộp, xem các lần nộp, xem điểm đã công bố |
| `staff@lms.test` | Mở danh sách bài cần chấm của lớp phụ trách | Chấm điểm và công bố |
| `admin@lms.test` | Mở form ghi danh và báo cáo | Thêm/sửa/xóa, tìm kiếm, lọc theo sĩ số, gọi hai hàm |

**ID mẫu**. Giảng viên `2`, sinh viên đã ghi danh `3`, sinh viên để thử ghi danh mới `4`, học kỳ `1`, lớp `101` và `102`, nhóm `1001`, bài tập `501`, ghi danh `701` và `702`. Thời gian hiển thị theo UTC.

## Chia file cho 5 người

| Người | Mở đầu tiên | Phần SQL tự viết |
|---|---|---|
| TV01 | [Schema](db/01_schema.sql), [ghi danh](db/02_routines_enrollment.sql), [trigger](db/04_triggers.sql), [workflow](db/06_workflows.sql) | Rà 22 bảng gốc và ràng buộc, `sp_Enrollment_Delete`, ISA/RB06/RB05/RB18, `sp_Admin_*`, đăng nhập và quản trị (`auth.cjs`, `admin.cjs`) |
| TV02 | [Ghi danh](db/02_routines_enrollment.sql) và [luồng nộp bài](db/06_workflows.sql) | `sp_Enrollment_Insert`, `sp_Enrollment_Update`, `sp_SubmitAssignment` |
| TV03 | [Dữ liệu mẫu](db/07_seed.sql) và [truy vấn](db/03_routines_reports.sql) | Hai procedure SELECT cho danh sách và báo cáo. Bổ sung ≥5 hàng mỗi bảng |
| TV04 | [Trigger](db/04_triggers.sql) | Kiểm tra bài nộp, tính `Assignment.SubmissionCount`, bổ sung các kiểm tra liên bảng |
| TV05 | [Hai hàm](db/05_functions.sql) và [chấm điểm](db/06_workflows.sql) | Hoàn thiện cursor, viết `sp_GradeSubmission`, tích hợp kiểm thử |

[Toàn bộ 30 việc, file và TestID](docs/PHAN_CONG.md) · [Hợp đồng tham số và cột trả về](docs/contracts.md) · [18 ràng buộc và quyết định thiết kế](docs/rb-matrix.md)

## Làm thử một việc

1. Chạy `node scripts/todo.mjs TV03` để lọc đầu việc. Trong SQL dùng `-- TODO(T14/TV03)` và trong JavaScript dùng `// TODO(T14/TV03)`.
2. Mở `db/03_routines_reports.sql`, viết truy vấn trong `sp_SearchEnrollments`. Thay câu `SIGNAL ... TODO:T14` khi đã viết đủ. Giữ nguyên tên, tham số và bí danh cột trong [hợp đồng](docs/contracts.md).
3. Chạy `node scripts/db.mjs 03` để nạp lại file vào DB đang chạy. File này cũng chứa T15, đồng bộ thay đổi của cả nhóm trước khi nạp.
4. Đăng nhập Admin, mở **Ghi danh**, lọc lớp `101` với MSSV `DEMO03`. Mong đợi một dòng **Chi** thuộc **L01**. Chạy `node tests/sql/run.mjs TC18` để kiểm tra kết quả.
5. Ghi commit và log vào task tương ứng trên Notion. Trạng thái phần việc ghi theo sản phẩm của nhóm.

## Lệnh thường dùng

| Lệnh ở thư mục gốc | Kết quả |
|---|---|
| `node scripts/todo.mjs TV04` | Hiện file, dòng và TODO của TV04 |
| `npm test` | Kiểm tra bộ khung, không cần DB hoặc cài npm phía host |
| `node scripts/db.mjs 04` | Nạp lại trigger, đối chiếu bộ đếm với dữ liệu đang có. Các mã nạp khác là 02, 03, 05, 06 |
| `node scripts/db.mjs demo` | Chạy các lệnh đọc mẫu trong `08_demo.sql` |
| `node tests/sql/run.mjs TC01` | Kiểm cấu trúc trên DB thật qua MySQL CLI trong Docker |
| `node tests/sql/run.mjs TV03` | Kiểm các case do TV03 phụ trách và xuất JSON vào `test-results/` |
| `npm run test:web` | Dùng HTTP đăng nhập thật vào web đang chạy, kiểm những trang theo vai trò |
| `docker compose logs --tail=60 db web` | Xem lỗi khởi động và lỗi SQL |
| `docker compose down` | Dừng app và giữ volume dữ liệu |

**Sửa code**. Node theo dõi thay đổi file JS trong `web/`. Tải lại trang sau khi sửa EJS/CSS. Thay đổi dependency cần build lại. Docker tự nạp các file SQL khởi tạo khi dùng volume mới. Khi đổi schema hoặc seed, dùng migration hoặc tạo một bản thực hành mới có volume và cổng riêng theo [hướng dẫn](docs/contracts.md#tạo-một-db-thực-hành-mới). Lệnh `db.mjs` chỉ nạp lại file được chọn và không tự xóa bảng.

**Dữ liệu mẫu**. `07_sample.sql` đủ mở các trang mẫu. `07_seed.sql` để nhóm điền tiếp ≥5 hàng mỗi bảng. TC02 trên bộ mẫu sẽ báo rõ bảng nào thiếu. Có 5 case đã có lệnh chạy và 39 case có hàm để điền; runner ghi `PASS / FAIL / TODO` và chỉ trả mã thoát 0 khi toàn bộ case đã chọn PASS. Xem [cách kiểm thử](tests/README.md).

**Phạm vi khung**. DDL đã có 22 bảng từ BTL1 và 2 bảng nhóm lớp đề xuất cho RB04. Các hàm/triggers chấm điểm còn `TODO`. D01–D06, trọng số tổng kết, ngoại lệ sĩ số/lịch và upload file thật chờ nhóm chốt. Form nộp mẫu nhận liên kết HTTPS và metadata tệp. Mã đăng nhập dùng session bộ nhớ phục vụ demo cục bộ.

**Tài liệu bài**. “Mô tả BTL2 (1).docx”, mục 1–3, và báo cáo BTL1 tr. 10–15. Kế hoạch, bài nộp và kết quả test của nhóm ở [Notion LMS BTL2](https://app.notion.com/p/41c79e9c5cb4811eb039d3e4fb87b2c6).

## Dựng sạch và nghiệm thu

**Phiên bản.** Node.js ≥ 22; MySQL 8.4 (image `mysql:8.4` trong Compose); Docker Compose v2. Múi giờ DB và web là UTC.

**Thứ tự nạp SQL** (Compose tự chạy khi volume còn trống): `00_database` → `01_schema` → `02_routines_enrollment` → `03_routines_reports` → `05_functions` → `06_workflows` → `070_sample` → `071_demo_accounts` (tạo cục bộ bởi `setup.mjs`) → `072_seed` → `080_triggers` → `09_permissions`. Trigger nạp sau dữ liệu mẫu, nên seed không bị trigger chặn; mọi dữ liệu thêm sau đó đều đi qua trigger.

**Từ máy sạch** (mật khẩu demo là `DEMO_PASSWORD` trong `.env` vừa sinh, mỗi máy một giá trị; `.env` và `local/` không đưa vào gói nộp):

```sh
node scripts/setup.mjs                  # tạo .env, hash tài khoản demo
docker compose down -v                  # chỉ khi muốn bỏ DB cũ; schema đổi thì bắt buộc dựng volume mới
docker compose up --build -d
docker compose ps                       # db healthy, web Up
npm test                                # kiểm khung, không cần DB
npm run test:db                         # toàn bộ 44 case; mã thoát 0 khi tất cả PASS
npm run test:web                        # HTTP đăng nhập thật theo vai trò
node tests/sql/run.mjs TV01             # case của TV01 (TC10 cần web đang chạy)
node scripts/evidence-tv01.mjs          # log hợp lệ/biên/lỗi trước–sau → docs/report/evidence-TV01.md
```

Thử theo từng bước: đăng nhập `admin@lms.test`, `staff@lms.test`, `student@lms.test`; Admin mở **Quản trị** để khóa/mở khóa tài khoản và tạo môn. Nếu `docker compose ps` báo `db` không healthy, xem `docker compose logs --tail=80 db` để biết file SQL nào lỗi.

**Nộp bài.** Gói nộp gồm SQL (`db/`), hướng dẫn này, báo cáo (`docs/report/README.md` và `docs/report/evidence-TV01.md`), log `test-results/*.json` và mã commit/PR ghi trong báo cáo. Kiểm trước khi nộp: `node tests/sql/run.mjs TC44` (không có secret trong gói, đủ 5/5 người trong `docs/contributions.md`, runner trả mã thoát đúng khi expected sai).
