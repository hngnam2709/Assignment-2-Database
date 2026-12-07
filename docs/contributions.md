# Đóng góp của từng người

| Vị trí | Họ tên | SQL phần 2 tự viết | PR/commit | Test và log | Reviewer |
|---|---|---|---|---|---|
| TV01 | Vo Manh Huy | sp_Enrollment_Delete; sp_Admin_CreateUser/SetAccountStatus/CreateCourse/UpdateCourse/AddComponent/DeleteComponent/CreateSection/ReassignInstructor/SetFacultyHead; sp_ClaimSection; sp_CreateAssignment/CreateQuiz; trigger ISA, RB06, RB05/RB02, RB18; FK ghép Faculty.HeadID | [TV01](https://github.com/hngnam2709/Assignment-2-Database/commit/de15ab8add192f456f18f179694142f85f2758b3) | TC01, TC03–TC10, TC16, TC17, TC41, TC44 · log: docs/report/evidence-TV01.md | TV02 |
| TV02 | Le Phan Quoc Thang | sp_Enrollment_Insert, sp_Enrollment_Update, sp_SubmitAssignment | [TV02](https://github.com/hngnam2709/Assignment-2-Database/commit/1ec96a1223e84cba2aeaaae18e0e8a73d2121aaf) | TC11–TC15, TC26–TC27, TC38, TC42 | TV03 |
| TV03 | Nguyen Duc Thai Huy | sp_SearchEnrollments, sp_SectionProgress, trigger RB17 và seed | [TV03](https://github.com/hngnam2709/Assignment-2-Database/commit/6a2a0703df335fe4534260c54c7dad11a28c8137) | TC02, TC18, TC19, TC36, TC43 | TV04 |
| TV04 | Nguyen Hoang Nam | Trigger nghiệp vụ, trigger SubmissionCount | [PR #2](https://github.com/hngnam2709/Assignment-2-Database/pull/2) | TC23–TC25, TC28–TC35, TC39 | TV05 |
| TV05 | Nguyen Thanh Nam | fn_AvgPublishedScore, fn_LateSubmissionRate, sp_GradeSubmission, sp_TV05_ValidateGrade; trigger Grade | [TV05](https://github.com/hngnam2709/Assignment-2-Database/commit/354930cb21543b5cd2cfab0a2cbbc2b138c1eaf0) | TC20–TC22, TC37, TC40; docs/report/evidence-TV05.md | TV01 |

Mỗi người bổ sung ví dụ đầu vào đúng, sai và một quyết định thiết kế mình có thể giải thích khi vấn đáp.
