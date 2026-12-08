# Dataset kiểm thử LMS

Bộ mẫu có 1.000 tài khoản giả lập. Mỗi tài khoản có một vai trò. Môn học, lớp, hoạt động và lịch sử liên kết bằng khóa trong schema MySQL của dự án. Ngày mở, hạn nộp và lịch sử được tính tương đối theo giờ UTC của DB lúc sinh dữ liệu.

## Nguồn tham khảo

- **Moodle** phân biệt hoạt động mà sinh viên tham gia với tài liệu do giảng viên cung cấp. Dataset có quiz, bài tập, thông báo và tài liệu liên kết theo lớp. [Tổng quan hoạt động](https://docs.moodle.org/503/en/Activities_overview)
- **Canvas** gắn vai trò và trạng thái ghi danh với khóa học hoặc lớp học phần. Dataset dùng các trạng thái `ACTIVE`, `COMPLETED` và `WITHDRAWN` của LMS BTL2. [Tài liệu Canvas Enrollments](https://developerdocs.instructure.com/services/canvas/resources/enrollments)
- **OULAD** cung cấp mô hình dữ liệu tách học phần, đợt mở lớp, đăng ký và kết quả đánh giá. Cấu trúc đó làm mẫu cho lịch sử giả lập. Tỷ lệ trong bộ QA được chọn để phủ nhiều ca kiểm thử. [Bài báo của nhóm OULAD](https://doi.org/10.1038/sdata.2017.171)
- **OpenLearn** cung cấp các trang đọc công khai dùng làm đích thật cho loại tài liệu `LINK`. Script tự sinh tên tài khoản, điểm, bài nộp và phản hồi. [Nhập môn CNTT](https://www.open.edu/openlearn/digital-computing/introducing-computing-and-it) · [Dữ liệu và thông tin](https://www.open.edu/openlearn/digital-computing/an-introduction-data-and-information/content-section-0) · [Quản lý dự án](https://www.open.edu/openlearn/mod/oucontent/view.php?id=2796&intro=1&section=0) · [Thiết kế học tập](https://www.open.edu/openlearn/education-development/learning/teaching-and-learning-tricky-topics/content-section-0)

## Số lượng lúc nạp sạch

| Hạng mục | Số dòng |
| --- | ---: |
| Tài khoản sinh viên / giảng viên / quản trị viên | 900 / 80 / 20 |
| Khoa / học kỳ / môn học | 4 / 2 / 24 |
| Nhóm lớp / lớp học phần | 73 / 146 |
| Ghi danh theo lớp học phần | 4.488 |
| Thông báo / tài liệu | 292 / 292 |
| Bài tập / quiz | 341 / 146 |
| Lượt nộp / tệp bài nộp | 4.559 / 5.040 |
| Lượt quiz / đầu điểm / phản hồi | 2.301 / 3.273 / 720 |

URL tệp nộp và tài liệu `DOCUMENT` dùng miền `example.org` để kiểm thử metadata. Những hàng `LINK` mở nội dung công khai tương ứng.

## Dữ liệu thử theo vai trò

Dùng giá trị `DEMO_PASSWORD` trong `.env` tại thời điểm nạp.

| Tài khoản | Dữ liệu và thao tác thử |
| --- | --- |
| `student001@dataset.lms.test` | Mở Môn học của tôi, chọn môn Hệ cơ sở dữ liệu trong nhóm `1000001`, xem bốn tab, lịch sử nộp và điểm đã công bố. |
| `student900@dataset.lms.test` | Mở trạng thái chưa có môn. Lớp ngoài ghi danh trả `404`. Ghi danh nhóm `1000001` bị từ chối do đủ sĩ số. |
| `staff001@dataset.lms.test` | Chọn lớp giảng dạy ngay trên trang chính. Mở tab **Bài nộp** để xem, ghi điểm và công bố. |
| `admin001@dataset.lms.test` | Tìm `QA-SV001` trong danh sách ghi danh. Mở báo cáo sĩ số cho lớp `1000001`. Dùng nhóm trống `1000073` để thử ghi danh, rút và xóa khi chưa có lịch sử. |
| `student895@dataset.lms.test` / `student896@dataset.lms.test` | Thử tài khoản đã khóa và tài khoản đã vô hiệu hóa. Cả hai bị từ chối khi đăng nhập. |

## Nạp và đối soát

Chạy trong shell có Node.js 22 trở lên và Docker Compose, tại thư mục dự án. Cổng dưới đây dành riêng cho dataset.

```bash
node scripts/setup.mjs
export COMPOSE_PROJECT_NAME=lms-dataset1000 WEB_PORT=34365 MYSQL_PORT=34372
docker compose up -d --wait
node scripts/seed-dataset.mjs
node scripts/seed-dataset.mjs --verify
```

Mở ứng dụng kiểm thử sau khi nạp. [LMS QA](http://127.0.0.1:34365/login)

Script nạp trong một transaction với trigger và khóa ngoại đang bật. Lần nạp đầu xuất `local/lms-dataset-1000.sql` với hash mật khẩu để tái sử dụng nội bộ. Lần chạy sau đối soát dataset đã có và giữ dữ liệu đang dùng. Chế độ `--verify` báo số lượng theo vai trò, số dòng theo bảng, số bài lệch bộ đếm nộp và số lớp vượt sĩ số.
