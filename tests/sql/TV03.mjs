import { assert, queryRows, pending } from './harness.mjs';

export default {
  // TC02 · Mỗi bảng có ít nhất 5 hàng
  TC02() {
    const tables = queryRows("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'").flat();
    const counts = tables.map(t => {
      const escaped = t.replaceAll('\u0060', '\u0060\u0060');
      return "SELECT '" + t.replaceAll("'", "''") + "' AS tbl, COUNT(*) AS n FROM \u0060" + escaped + "\u0060";
    });
    const rows = queryRows(counts.join(' UNION ALL ') + ';');
    const missing = rows.filter(([, n]) => Number(n) < 5).map(([t, n]) => t + '=' + n);
    assert.equal(missing.length, 0, 'Bảng dưới 5 hàng: ' + missing.join(', '));
  },

  // TC18 · Search từ JOIN với WHERE và ORDER BY
  TC18() {
    const populated = queryRows("CALL sp_SearchEnrollments(101,'DEMO03','ACTIVE');");
    assert.equal(populated.length, 1, 'Ghi danh DEMO03 ở L01 là duy nhất');
    assert.deepEqual(populated[0], ['701','DEMO03','Chi • Sinh viên','L01','ACTIVE']);
    assert.deepEqual(queryRows("CALL sp_SearchEnrollments(101,'NoStudent913248','ACTIVE');"), []);
    const inClass = queryRows("CALL sp_SearchEnrollments(101,NULL,'ACTIVE');");
    const rank = inClass.map(row => Number(row[0]));
    assert.deepEqual(rank, [...rank].sort((a,b) => a-b), 'Thứ tự mặc định theo EnrollmentID tăng dần');
  },

  // TC19 · Aggregate GROUP BY HAVING không nhân đếm
  TC19() {
    const [[actual]] = queryRows("SELECT COUNT(*) FROM Enrollment WHERE SectionID=101 AND EnrollmentStatus='ACTIVE';");
    const atThreshold = queryRows("CALL sp_SectionProgress(1,101," + Number(actual) + ");");
    assert.equal(atThreshold.length, 1);
    assert.equal(atThreshold[0][0], '101');
    assert.equal(Number(atThreshold[0][2]), Number(actual));
    const above = queryRows("CALL sp_SectionProgress(1,101," + (Number(actual)+1) + ");");
    assert.deepEqual(above, []);
  },

  // TC36 · Tài liệu chia sẻ đúng giáo viên phụ trách
  TC36() {
    // TODO(T16/TV03) Gắn resource vào hai lớp uploader phụ trách; gắn lớp thứ3 sai; đổi uploader/teacher.
    // Mong đợi: Chỉ liên kết đúng quyền được giữ; đường UPDATE cũng được kiểm.
    pending('TC36');
  },

  // TC43 · Input WHERE HAVING và lỗi dễ hiểu
  TC43() {
    // TODO(T17/TV03) Đổi textbox/combo/ngưỡng; nhập chuỗi chứa ký tự SQL; search rỗng; thử delete invalid.
    // Mong đợi: Input tham số hóa; kết quả lọc đúng; lỗi nghiệp vụ rõ; UI không crash hoặc lộ lỗi stack/secret.
    pending('TC43');
  }
};
