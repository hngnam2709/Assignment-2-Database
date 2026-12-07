USE lms;
SET NAMES utf8mb4;

-- TV03 seed: sample data in 07_sample.sql remains the stable fixture. The
-- rows below complete every base table to at least five meaningful rows.
START TRANSACTION;

INSERT INTO Faculty (FacultyID, FacultyName) VALUES
  (2, 'Khoa Dien tu'), (3, 'Khoa Co khi'),
  (4, 'Khoa Hoa hoc'), (5, 'Khoa Moi truong');

INSERT INTO UserAccount (UserID, Email, FullName, AvatarURL, PasswordHash) VALUES
  (5, 'staff2@lms.test', 'Giang vien Hai', '/avatar.svg', 'seed-hash'),
  (6, 'staff3@lms.test', 'Giang vien Lan', '/avatar.svg', 'seed-hash'),
  (7, 'staff4@lms.test', 'Giang vien Minh', '/avatar.svg', 'seed-hash'),
  (8, 'staff5@lms.test', 'Giang vien Ngoc', '/avatar.svg', 'seed-hash'),
  (9, 'admin2@lms.test', 'Quan tri Hai', '/avatar.svg', 'seed-hash'),
  (10, 'admin3@lms.test', 'Quan tri Lan', '/avatar.svg', 'seed-hash'),
  (11, 'admin4@lms.test', 'Quan tri Minh', '/avatar.svg', 'seed-hash'),
  (12, 'admin5@lms.test', 'Quan tri Ngoc', '/avatar.svg', 'seed-hash'),
  (13, 'student3@lms.test', 'Sinh vien Hoa', '/avatar.svg', 'seed-hash'),
  (14, 'student4@lms.test', 'Sinh vien Khoa', '/avatar.svg', 'seed-hash'),
  (15, 'student5@lms.test', 'Sinh vien Mai', '/avatar.svg', 'seed-hash'),
  (16, 'student6@lms.test', 'Sinh vien An', '/avatar.svg', 'seed-hash');
INSERT INTO Admin (UserID) VALUES (9), (10), (11), (12);
INSERT INTO Staff (UserID, FacultyID) VALUES
  (5, 2), (6, 3), (7, 4), (8, 5);
INSERT INTO Student (UserID, FacultyID, StudentCode) VALUES
  (13, 2, 'DEMO13'), (14, 3, 'DEMO14'), (15, 4, 'DEMO15'), (16, 1, 'DEMO16');

-- Faculty.HeadID is assigned only after the Staff rows exist.
UPDATE Faculty SET HeadID = CASE FacultyID
  WHEN 1 THEN 2 WHEN 2 THEN 5 WHEN 3 THEN 6 WHEN 4 THEN 7 WHEN 5 THEN 8 END
WHERE FacultyID BETWEEN 1 AND 5;

INSERT INTO Semester (SemesterID, AcademicYear, TermNo, StartDate, EndDate) VALUES
  (2, '2027-2028', 1, '2027-09-01', '2028-01-31'),
  (3, '2027-2028', 2, '2028-02-01', '2028-06-30'),
  (4, '2028-2029', 1, '2028-09-01', '2029-01-31'),
  (5, '2028-2029', 2, '2029-02-01', '2029-06-30');

INSERT INTO Course (CourseID, FacultyID, AdminID, CourseCode, CourseName, Credits) VALUES
  (20, 2, 9, 'EE2001', 'Mach dien', 3),
  (30, 3, 10, 'ME3001', 'Co hoc ky thuat', 3),
  (40, 4, 11, 'CH4001', 'Hoa dai cuong', 3),
  (50, 5, 12, 'EN5001', 'Ky thuat moi truong', 2);
INSERT INTO CourseComponent (ComponentID, CourseID, ComponentType, ComponentName) VALUES
  (21, 20, 'THEORY', 'Ly thuyet mach dien'), (22, 20, 'PRACTICE', 'Thuc hanh mach dien'),
  (31, 30, 'THEORY', 'Ly thuyet co hoc'), (32, 30, 'PRACTICE', 'Thuc hanh co hoc'),
  (41, 40, 'THEORY', 'Ly thuyet hoa hoc'), (42, 40, 'PRACTICE', 'Thuc hanh hoa hoc'),
  (51, 50, 'THEORY', 'Ly thuyet moi truong'), (52, 50, 'PRACTICE', 'Thuc hanh moi truong');

-- Section 103 is intentionally empty for the LEFT JOIN report case.
INSERT INTO CourseSection
  (SectionID, ComponentID, SemesterID, PrimaryInstructorID, SectionCode,
   Capacity, SectionStatus, DayOfWeek, StartTime, EndTime, RoomCode)
VALUES
  (103, 11, 1, 2, 'L02', 25, 'OPEN', 2, '10:00', '11:50', 'A1-102'),
  (201, 21, 2, 5, 'L01', 1, 'OPEN', 1, '08:00', '09:50', 'C1-101'),
  (301, 31, 3, 6, 'L01', 30, 'OPEN', 2, '08:00', '09:50', 'D1-101'),
  (401, 41, 4, 7, 'L01', 30, 'OPEN', 3, '08:00', '09:50', 'E1-101'),
  (501, 51, 5, 8, 'L01', 30, 'OPEN', 4, '08:00', '09:50', 'F1-101');
INSERT INTO SectionGroup (GroupID, CourseID, SemesterID, GroupCode) VALUES
  (2001, 20, 2, 'L01-P01'), (3001, 30, 3, 'L01-P01'),
  (4001, 40, 4, 'L01-P01'), (5001, 50, 5, 'L01-P01');
INSERT INTO SectionGroupMember (GroupID, SectionID) VALUES
  (2001, 201), (3001, 301), (4001, 401), (5001, 501);
INSERT INTO Enrollment (EnrollmentID, StudentID, SectionID, GroupID, EnrollmentStatus) VALUES
  (703, 16, 101, 1001, 'ACTIVE'), (707, 16, 102, 1001, 'ACTIVE'), (704, 13, 201, 2001, 'ACTIVE'),
  (705, 14, 301, 3001, 'ACTIVE'), (706, 15, 401, 4001, 'ACTIVE');

INSERT INTO Announcement (AnnouncementID, SectionID, StaffID, Title, Content, PostedAt) VALUES
  (802, 102, 2, 'Thong bao thuc hanh', 'Xem lich phong truoc khi vao lop.', UTC_TIMESTAMP()),
  (803, 201, 5, 'Tai lieu mach dien', 'Tai lieu doc truoc buoi hoc.', UTC_TIMESTAMP()),
  (804, 301, 6, 'Bai tap co hoc', 'Nop bai tren he thong.', UTC_TIMESTAMP()),
  (805, 401, 7, 'Lich thi giua ky', 'Lich thi duoc cap nhat trong lop.', UTC_TIMESTAMP()),
  (806, 501, 8, 'Lich doc tai lieu', 'Doc tai lieu truoc buoi hoc.', UTC_TIMESTAMP());
INSERT INTO LearningResource
  (ResourceID, StaffID, Title, Description, ResourceType, ResourceURL, UploadedAt)
VALUES
  (601, 2, 'Slide JOIN', 'Slide ve phep JOIN.', 'SLIDES', 'https://example.org/resource/601', UTC_TIMESTAMP()),
  (602, 5, 'Slide mach dien', 'Slide mach dien co ban.', 'SLIDES', 'https://example.org/resource/602', UTC_TIMESTAMP()),
  (603, 6, 'Bai doc co hoc', 'Bai doc co hoc ky thuat.', 'DOCUMENT', 'https://example.org/resource/603', UTC_TIMESTAMP()),
  (604, 7, 'Video hoa hoc', 'Video thi nghiem minh hoa.', 'VIDEO', 'https://example.org/resource/604', UTC_TIMESTAMP()),
  (605, 8, 'Lien ket moi truong', 'Lien ket tai nguyen tham khao.', 'LINK', 'https://example.org/resource/605', UTC_TIMESTAMP());
INSERT INTO Section_Resource (SectionID, ResourceID, PostedAt, DisplayOrder, StartDate) VALUES
  (101, 601, UTC_TIMESTAMP(), 1, '2026-09-01'), (201, 602, UTC_TIMESTAMP(), 1, '2027-09-01'),
  (301, 603, UTC_TIMESTAMP(), 1, '2028-02-01'), (401, 604, UTC_TIMESTAMP(), 1, '2028-09-01'),
  (501, 605, UTC_TIMESTAMP(), 1, '2029-02-01');

INSERT INTO Assessment
  (AssessmentID, SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
VALUES
  (503, 103, 2, 'Bai tap lop rong', 'Bai tap cho lop dang de trong.', UTC_TIMESTAMP(), 10, 3),
  (504, 201, 5, 'Bai tap mach dien', 'Tinh dong dien trong mach.', UTC_TIMESTAMP(), 10, 2),
  (505, 301, 6, 'Bai tap co hoc', 'Giai bai tap luc va mo men.', UTC_TIMESTAMP(), 10, 2),
  (506, 401, 7, 'Bai tap hoa hoc', 'Can bang phuong trinh hoa hoc.', UTC_TIMESTAMP(), 10, 2),
  (507, 102, 2, 'Quiz thuc hanh', 'Quiz ve khoa ngoai.', UTC_TIMESTAMP(), 20, 2),
  (508, 201, 5, 'Quiz mach dien', 'Quiz kiem tra nhanh.', UTC_TIMESTAMP(), 20, 2),
  (509, 301, 6, 'Quiz co hoc', 'Quiz co hoc co ban.', UTC_TIMESTAMP(), 20, 2),
  (510, 401, 7, 'Quiz hoa hoc', 'Quiz hoa hoc co ban.', UTC_TIMESTAMP(), 20, 2);
INSERT INTO Assignment (AssessmentID, OpenDate, DueDate, AllowLateSubmission) VALUES
  (503, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 7 DAY, TRUE),
  (504, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() - INTERVAL 1 HOUR, TRUE),
  (505, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 7 DAY, FALSE),
  (506, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 7 DAY, FALSE);
INSERT INTO AssignmentAttachment (AssessmentID, AttachmentURL) VALUES
  (501, 'https://example.org/attachment/501'), (503, 'https://example.org/attachment/503'),
  (504, 'https://example.org/attachment/504'), (505, 'https://example.org/attachment/505'),
  (506, 'https://example.org/attachment/506');
INSERT INTO Quiz (AssessmentID, OpenTime, CloseTime, DurationMinutes) VALUES
  (507, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 7 DAY, 20),
  (508, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 7 DAY, 20),
  (509, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 7 DAY, 20),
  (510, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() + INTERVAL 7 DAY, 20);

INSERT INTO Submission
  (SubmissionID, AssignmentID, StudentID, StaffID, AttemptNo, SubmittedAt, SubmissionStatus, Score)
VALUES
  (901, 501, 3, 2, 1, UTC_TIMESTAMP(), 'SUBMITTED', 8.50),
  (902, 501, 16, 2, 1, UTC_TIMESTAMP(), 'SUBMITTED', 7.50),
  (903, 504, 13, 5, 1, UTC_TIMESTAMP(), 'SUBMITTED', 9.00),
  (904, 505, 14, 6, 1, UTC_TIMESTAMP(), 'SUBMITTED', 8.00),
  (905, 506, 15, 7, 1, UTC_TIMESTAMP(), 'SUBMITTED', 9.00);
INSERT INTO SubmissionFile
  (SubmissionID, FileNo, FileName, FileURL, FileSize, UploadedAt)
VALUES
  (901, 1, 'join.sql', 'https://example.org/files/901', 128, UTC_TIMESTAMP()),
  (902, 1, 'join-2.sql', 'https://example.org/files/902', 130, UTC_TIMESTAMP()),
  (903, 1, 'circuit.sql', 'https://example.org/files/903', 140, UTC_TIMESTAMP()),
  (904, 1, 'mechanics.sql', 'https://example.org/files/904', 150, UTC_TIMESTAMP()),
  (905, 1, 'chemistry.sql', 'https://example.org/files/905', 160, UTC_TIMESTAMP());
INSERT INTO QuizAttempt
  (AttemptID, QuizID, StudentID, AttemptNo, StartedAt, FinishedAt, Score)
VALUES
  (10001, 502, 3, 1, UTC_TIMESTAMP() - INTERVAL 15 MINUTE, UTC_TIMESTAMP(), 18.00),
  (10002, 507, 3, 1, UTC_TIMESTAMP() - INTERVAL 14 MINUTE, UTC_TIMESTAMP(), 17.00),
  (10003, 508, 13, 1, UTC_TIMESTAMP() - INTERVAL 20 MINUTE, UTC_TIMESTAMP(), 16.00),
  (10004, 509, 14, 1, UTC_TIMESTAMP() - INTERVAL 15 MINUTE, UTC_TIMESTAMP(), 15.00),
  (10005, 510, 15, 1, UTC_TIMESTAMP() - INTERVAL 10 MINUTE, UTC_TIMESTAMP(), 19.00);
INSERT INTO Grade
  (GradeID, EnrollmentID, AssessmentID, StaffID, Score, GradedAt, IsPublished)
VALUES
  (1101, 701, 501, 2, 8.50, UTC_TIMESTAMP(), TRUE),
  (1102, 703, 501, 2, 7.50, UTC_TIMESTAMP(), FALSE),
  (1103, 704, 504, 5, 9.00, UTC_TIMESTAMP(), TRUE),
  (1104, 705, 505, 6, 8.00, UTC_TIMESTAMP(), TRUE),
  (1105, 706, 506, 7, 9.00, UTC_TIMESTAMP(), FALSE);
INSERT INTO Feedback
  (FeedbackID, SubmissionID, UserID, ParentFeedbackID, Content, CreatedAt)
VALUES
  (1201, 901, 2, NULL, 'Can bo da xem bai.', UTC_TIMESTAMP()),
  (1202, 902, 2, NULL, 'Bai nop day du.', UTC_TIMESTAMP()),
  (1203, 903, 5, NULL, 'Can bo da xem bai.', UTC_TIMESTAMP()),
  (1204, 904, 6, NULL, 'Bai nop ro rang.', UTC_TIMESTAMP()),
  (1205, 905, 7, NULL, 'Bai nop dung han.', UTC_TIMESTAMP());

-- 04_triggers.sql is loaded after this seed and backfills SubmissionCount.
COMMIT;
