async function readRows(query) {
  try { return await query(); }
  catch (error) {
    console.error('Dashboard:', error.code ?? error.name);
    return null;
  }
}

async function loadDashboard(db, { UserID, RoleName }) {
  if (RoleName === 'STAFF') {
    const [inbox, sections] = await Promise.all([
      readRows(() => db.staffInbox(UserID)),
      readRows(() => db.teachingSections(UserID))
    ]);
    return {
      sections,
      stats: [
        ['Lượt nộp đã nhận', inbox?.length, '/grades'],
        ['Lượt nộp chưa có điểm', inbox?.filter(row => row.Score == null).length, '/grades#ghi-diem'],
        ['Lượt nộp đã có điểm', inbox?.filter(row => row.Score != null).length, '/grades']
      ],
      heading: 'Bài nộp gần đây',
      href: '/grades',
      link: 'Mở danh sách chấm',
      empty: 'Chưa có bài nộp tại lớp bạn phụ trách.',
      items: inbox?.slice(0, 5).map(row => [row.Title, 'Lớp ' + row.SectionCode + ' · Lần ' + row.AttemptNo, '#' + row.SubmissionID])
    };
  }

  const sections = await readRows(() => db.sectionProgress(null, null, 0));
  return {
    stats: [
      ['Lớp trong báo cáo', sections?.length, '/reports?mode=sections'],
      ['Lớp còn chỗ', sections?.filter(row => Number(row.ActiveStudents) < Number(row.Capacity)).length, '/reports?mode=sections'],
      ['Lượt ghi danh đang học', sections?.reduce((total, row) => total + Number(row.ActiveStudents), 0), '/enrollments']
    ],
    heading: 'Sĩ số theo lớp',
    href: '/reports?mode=sections',
    link: 'Xem báo cáo',
    empty: 'Chưa có lớp trong báo cáo.',
    items: sections?.slice(0, 5).map(row => ['Lớp ' + row.SectionCode, 'Mã lớp ' + row.SectionID, `${row.ActiveStudents} / ${row.Capacity}`])
  };
}

module.exports = { loadDashboard };
