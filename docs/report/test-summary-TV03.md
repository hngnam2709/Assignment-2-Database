# Kết quả kiểm thử TV03

Kiểm riêng trên MySQL 8.4 với volume mới. Cả 5 ca đạt.

| Ca | Kết quả |
|---|---|
| TC02 | Mỗi bảng có ít nhất 5 dòng. Ghi danh seed đủ lớp theo nhóm và lượt quiz nằm trong thời lượng. |
| TC18 | Tìm đúng theo lớp, mã sinh viên và trạng thái, theo thứ tự EnrollmentID. |
| TC19 | Đếm ghi danh active, giữ lớp rỗng và áp ngưỡng sau khi nhóm. |
| TC36 | Chặn liên kết tài liệu sai giảng viên và cập nhật cha làm sai liên kết. |
| TC43 | Form gửi đúng bộ lọc, kiểm ngưỡng và xử lý chuỗi ký tự SQL như dữ liệu. |

Seed có một lớp rỗng, một lớp đầy, một lượt nộp trễ hợp lệ và điểm chưa công bố. Sinh viên demo 4 vẫn dùng được cho thao tác thử ghi danh mới.
