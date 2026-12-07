# TV05 · Bằng chứng triển khai và kiểm thử

Ngày chạy: 04/12/2026 (Asia/Saigon). Các log kiểm thử được tạo từ working tree trên commit nền `de15ab8`, trước khi commit phần TV05 vào nhánh `codex/tv05-grading-tests`. Các JSON mới có `commit`, `workingTreeDirty`, `scope`, `databaseVersion`; commit nền không có nghĩa đã chứa các thay đổi này. Đối chiếu commit triển khai qua lịch sử nhánh/PR TV05.

## Phạm vi đã làm

| Việc | Đối tượng / hành vi | Ca kiểm tra |
|---|---|---|
| T25 | `fn_AvgPublishedScore`: cursor, chuẩn hóa từng điểm rồi lấy trung bình, chỉ điểm công bố; NULL khác 0 | TC20, TC22 |
| T26 | `fn_LateSubmissionRate`: cursor, đếm lượt SUBMITTED đúng người/lớp, `SubmittedAt > DueDate`, làm tròn kết quả cuối | TC21, TC22 |
| T27 | `sp_GradeSubmission`, `sp_TV05_ValidateGrade`, bốn trigger `tr_TV05_*`: quyền giảng viên, ghi danh, miền điểm, D06, một Grade và rollback nguyên tử | TC37 |
| T28 | `/grades`, `sp_MyPublishedGrades`, hướng dẫn form: điểm chưa công bố không lộ; sinh viên khác/giảng viên khác không được xem/chấm | HTTP `TV05 T28`, phần chấm điểm của TC40 |
| T29 | Runner và fixture riêng từng ca; lưu phạm vi/môi trường/commit; kiểm chứng expected sai thực sự FAIL | TC20–TC22, TC37, negative control |
| T30 | TC40 dùng HTTP/session/CSRF thật; kiểm DB xuyên suốt và dọn fixture; dùng chung kịch bản với bộ HTTP | TC40, `tests/api/tv05-flow.mjs` |

Không hiện thực lại T08/T09/T10, truy vấn TV03 hoặc trigger Submission/Quiz của TV04. Trong file SQL chung, thay đổi giới hạn ở khối TV05 và đường đọc điểm phục vụ T28. Không sửa test SQL TV01–TV04.

## D06 đang dùng

Lấy lượt SUBMITTED có AttemptNo cao nhất, bỏ DRAFT. Từ chối chấm lượt cũ bằng `E_INVALID_TRANSITION`. Chấm lại/công bố giữ GradeID. Điểm và StaffID của Submission cùng Grade commit/rollback chung.

Khi có lượt SUBMITTED mới chưa chấm, Grade cũ vẫn giữ trong DB nhưng không được hiển thị hoặc tính trung bình như điểm hiện hành. Chấm/công bố lượt mới khôi phục điểm hiện hành. Grade của hoạt động không có Submission vẫn theo hợp đồng Grade công bố, phục vụ quiz. Luồng ghi quiz thuộc phần phụ thuộc, chưa nghiệm thu tích hợp.

## Môi trường và cách hiểu kết quả

Node.js `24.22.1`; MySQL **8.0.46 native Windows**, UTC. Docker CLI có nhưng không có Docker engine chạy, nên chưa kiểm chứng trên MySQL **8.4** của Compose/CI.

DB thử là instance riêng trong `local/tv05-mysql`, cổng `33317`; web thử cổng `33318` (và cổng mặc định cho regression TV01). Không dùng DB có sẵn của người dùng. `LMS_MYSQL_DEFAULTS`/`LMS_MYSQL_BIN` trỏ instance này; `LMS_WEB_BASE` trỏ web thử. File local và secret không đưa vào Git.

Sau khi kiểm thử đã dọn hết user/course fixture TV05 và dừng các tiến trình MySQL/web thử do phiên này tạo. Dữ liệu instance thử còn trong `local/` (Git bỏ qua).

**Kiểm thử riêng (component)** dùng schema, routine, fixture và guard TV01/TV05. Trigger Submission chưa hiện thực của TV04 được loại khỏi cấu hình DB component. Các ca này chứng minh phần TV05 trong phạm vi riêng, **không chứng minh E2E toàn nhóm PASS**. Kiểm thử tích hợp nạp lại đầy đủ `db/04_triggers.sql`, bao gồm stub của TV04.

## Kết quả thực chạy

| Phạm vi | Kết quả | Bằng chứng |
|---|---|---|
| Component TC20 | PASS: 5/10 và 15/20 → 62.50; thêm điểm chưa công bố không đổi; công bố 10/10 → 75.00; ghi danh khác NULL | `test-results/run-2026-12-04T04-27-28-467Z.json` |
| Component TC21 | PASS: trước/đúng hạn → 0.00; 1/3 trễ → 33.33; bỏ DRAFT/lớp khác/người khác; thêm lượt trễ bài khác cùng lớp → 50.00 | `test-results/run-2026-12-04T04-27-29-002Z.json` |
| Component TC22 | PASS: NULL/0/ID thiếu/sai subtype → E_INVALID_INPUT; tập rỗng và chỉ DRAFT → NULL; điểm 0/tỷ lệ 0 → 0.00 | `test-results/run-2026-12-04T04-27-29-637Z.json` |
| Component TC37 | PASS: sai quyền/khóa tài khoản, ghi danh thiếu/rút, điểm biên, D06, sửa điểm, trigger Grade/cha và rollback khi cố ý lỗi bước ghi Grade; lượt mới chưa chấm ẩn điểm cũ | `test-results/run-2026-12-04T04-27-30-567Z.json` |
| HTTP component T28 | PASS: 1 test, 0 TODO; đăng nhập tài khoản fixture thật, kiểm quyền, chưa công bố/công bố, chỉ chủ bài thấy, chặn chấm lượt cũ và xóa lịch sử | `node --test --test-name-pattern='TV05 T28' tests/api/web.test.mjs` |
| Runner negative control | PASS: tạm đổi expected 62.50 → 62.51, runner báo FAIL TC20 / exit 1; khôi phục source, PASS TC20 / exit 0 | `test-results/tv05-runner-check.json` |
| Tích hợp TV05 đầy đủ SQL repo | **1 PASS, 4 TODO, exit 1**: TC20 PASS; TC21/TC22/TC37 bị `TODO:T19:tr_Submission_Validate_BI`; TC40 bị T08 ở POST /enrollments | `test-results/run-2026-12-04T04-29-24-946Z.json` |
| HTTP đầy đủ SQL repo | 3 PASS, 2 TODO, 0 FAIL; T28 bị T19, TC40 bị T08; TODO không được tính là PASS | `local/tv05-http-full.log` |
| Unit test | 5/5 PASS | `npm test` |
| Danh sách việc TV05 | 0 vị trí TODO(Txx/TV05) trong code | `node scripts/todo.mjs TV05` |
| Regression toàn bộ 44 ca | 11 PASS, 30 TODO, 3 FAIL; exit 1 | `test-results/run-2026-12-04T04-26-19-300Z.json` |

Ba FAIL của regression: TC01 so tên bảng phân biệt hoa/thường trong khi instance MySQL Windows trả tên bảng chữ thường; TC02 dữ liệu mẫu chưa đủ ≥5 dòng/bảng; TC44 thiếu họ tên/PR-commit của các dòng đóng góp. Không sửa các phần của thành viên khác hoặc điền kết quả giả để làm PASS. Regression là ảnh chụp trước lượt kiểm TV05 cuối; dùng JSON tích hợp TV05 và component ở trên để đối chiếu phần TV05 sau cùng.

## Chạy lại khi các phần phụ thuộc đã sẵn sàng

Trên Node ≥22, Compose với MySQL 8.4 và DB thử mới:

```sh
node scripts/setup.mjs
docker compose up --build -d
docker compose ps
node tests/sql/run.mjs TV05
npm run test:web
npm run test:db
```

Nếu dùng DB thử đang có, đồng bộ các khối SQL chung trước khi nạp lại: `node scripts/db.mjs 05`, `06`, `04`. Không nạp đè định nghĩa thành viên khác từ bản chưa merge. `npm test` là kiểm khung, không thay thế test DB thật.

`test-results/` bị Git bỏ qua theo quy ước repo; đính JSON/log thật vào bài nộp cùng commit/PR sau khi commit. Chưa đánh dấu E2E TC40 PASS cho đến khi toàn bộ luồng chạy thành công trên DB/stack tích hợp.

## Kết quả tích hợp ngày 07/12/2026

Đã chạy trên volume Docker Compose mới với MySQL 8.4.13. Toàn bộ 44 ca SQL, 5 ca HTTP và 5 unit test đều đạt. TC40 kiểm luồng ghi danh, nộp hai lượt, chấm và công bố điểm qua HTTP. TC44 kiểm bảng đóng góp, thông tin nhạy cảm và mã thoát của runner. Demo cũng xác nhận cả bài nộp, tệp và bộ đếm đi qua các mốc 0 → 1 → 0.

Mở artifact SQL của GitHub Actions tương ứng với lần push để xem báo cáo JSON.
