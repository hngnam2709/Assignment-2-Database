USE lms;
SET NAMES utf8mb4;
-- 07_sample.sql đã có 1 admin, 1 staff, 2 SV, 1 môn, 2 lớp, 1 nhóm, 1 assignment và 1 quiz.
-- TODO(T13/TV03) Mỗi bảng cần ít nhất 5 hàng có nghĩa. Ba nhóm Student/Staff/Admin cần ≥15 UserAccount riêng biệt.
-- Dùng mã mới, giữ nguyên fixture mẫu. Tạo ít nhất một lớp rỗng, một lớp đầy, trường hợp trễ/cấm trễ và điểm chưa công bố.
START TRANSACTION;

-- Ví dụ đã điền. Các INSERT khác nằm theo thứ tự FK bên dưới.
INSERT INTO Announcement (AnnouncementID,SectionID,StaffID,Title,Content,PostedAt)
VALUES (801,101,2,'Mở bài tập JOIN','Nộp tệp truy vấn trong mục Bài tập.',UTC_TIMESTAMP());

-- INSERT INTO Faculty (FacultyID, FacultyName)
-- VALUES (...);

-- INSERT INTO UserAccount (UserID, Email, FullName, AvatarURL, AccountStatus, PasswordHash)
-- VALUES (...);

-- INSERT INTO Admin (UserID)
-- VALUES (...);

-- INSERT INTO Staff (UserID, FacultyID)
-- VALUES (...);

-- INSERT INTO Student (UserID, FacultyID, StudentCode)
-- VALUES (...);

-- INSERT INTO Semester (SemesterID, AcademicYear, TermNo, StartDate, EndDate)
-- VALUES (...);

-- INSERT INTO Course (CourseID, FacultyID, AdminID, CourseCode, CourseName, Credits)
-- VALUES (...);

-- INSERT INTO CourseComponent (ComponentID, CourseID, ComponentType, ComponentName)
-- VALUES (...);

-- INSERT INTO CourseSection (SectionID, ComponentID, SemesterID, PrimaryInstructorID, SectionCode, Capacity, SectionStatus, DayOfWeek, StartTime, EndTime, RoomCode)
-- VALUES (...);

-- INSERT INTO SectionGroup (GroupID, CourseID, SemesterID, GroupCode)
-- VALUES (...);

-- INSERT INTO SectionGroupMember (GroupID, SectionID)
-- VALUES (...);

-- INSERT INTO Enrollment (EnrollmentID, StudentID, SectionID, GroupID, EnrollmentDate, EnrollmentStatus)
-- VALUES (...);

-- INSERT INTO Announcement (AnnouncementID, SectionID, StaffID, Title, Content, PostedAt)
-- VALUES (...);

-- INSERT INTO LearningResource (ResourceID, StaffID, Title, Description, ResourceType, ResourceURL, UploadedAt)
-- VALUES (...);

-- INSERT INTO Section_Resource (SectionID, ResourceID, PostedAt, DisplayOrder, StartDate)
-- VALUES (...);

-- INSERT INTO Assessment (AssessmentID, SectionID, StaffID, Title, Description, CreatedAt, MaxScore, MaxAttempts)
-- VALUES (...);

-- INSERT INTO Assignment (AssessmentID, OpenDate, DueDate, AllowLateSubmission)
-- VALUES (...);

-- INSERT INTO AssignmentAttachment (AssessmentID, AttachmentURL)
-- VALUES (...);

-- INSERT INTO Quiz (AssessmentID, OpenTime, CloseTime, DurationMinutes)
-- VALUES (...);

-- INSERT INTO Submission (SubmissionID, AssignmentID, StudentID, StaffID, AttemptNo, SubmittedAt, SubmissionStatus, Score)
-- VALUES (...);

-- INSERT INTO SubmissionFile (SubmissionID, FileNo, FileName, FileURL, FileSize, UploadedAt)
-- VALUES (...);

-- INSERT INTO QuizAttempt (AttemptID, QuizID, StudentID, AttemptNo, StartedAt, FinishedAt, Score)
-- VALUES (...);

-- INSERT INTO Grade (GradeID, EnrollmentID, AssessmentID, StaffID, Score, GradedAt, IsPublished)
-- VALUES (...);

-- INSERT INTO Feedback (FeedbackID, SubmissionID, UserID, ParentFeedbackID, Content, CreatedAt)
-- VALUES (...);

-- Cập nhật Faculty.HeadID sau khi có Staff. Feedback cha phải có trước con.
-- Giữ SubmissionCount mặc định bằng 0. File 04 backfill từ Submission sau khi nạp seed.
COMMIT;
