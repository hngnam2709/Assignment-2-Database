USE lms;
-- Docker đã tạo lms_app từ mật khẩu riêng của máy. Chỉ cho web đọc dữ liệu đăng nhập và gọi routine.
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'lms_app'@'%';
GRANT SELECT ON lms.v_Login TO 'lms_app'@'%';
GRANT EXECUTE ON lms.* TO 'lms_app'@'%';
