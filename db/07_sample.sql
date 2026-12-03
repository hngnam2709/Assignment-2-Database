USE lms;
SET NAMES utf8mb4;
-- Dữ liệu khởi động để đăng nhập, xem một lớp và đối chiếu ID. Chỉ chạy một lần trên DB mới.
START TRANSACTION;
INSERT INTO Faculty (FacultyID, FacultyName) VALUES (1, 'Khoa Máy tính');
INSERT INTO UserAccount (UserID, Email, FullName, AvatarURL, PasswordHash) VALUES
  (1,'admin@lms.test','An • Quản trị','/avatar.svg','DISABLED_UNTIL_SETUP'),
  (2,'staff@lms.test','Bình • Giảng viên','/avatar.svg','DISABLED_UNTIL_SETUP'),
  (3,'student@lms.test','Chi • Sinh viên','/avatar.svg','DISABLED_UNTIL_SETUP'),
  (4,'student2@lms.test','Duy • SV để thử ghi danh','/avatar.svg','NO_DEMO_LOGIN');
INSERT INTO Admin (UserID) VALUES (1);
INSERT INTO Staff (UserID, FacultyID) VALUES (2,1);
INSERT INTO Student (UserID, FacultyID, StudentCode) VALUES (3,1,'DEMO03'),(4,1,'DEMO04');
UPDATE Faculty SET HeadID=2 WHERE FacultyID=1;
INSERT INTO Semester VALUES (1,'2026-2027',1,'2026-09-01','2027-01-31');
INSERT INTO Course (CourseID,FacultyID,AdminID,CourseCode,CourseName,Credits)
VALUES (10,1,1,'CO2014','Hệ cơ sở dữ liệu',4);
INSERT INTO CourseComponent VALUES (11,10,'THEORY','Lý thuyết'),(12,10,'PRACTICE','Thực hành');
INSERT INTO CourseSection
(SectionID,ComponentID,SemesterID,PrimaryInstructorID,SectionCode,Capacity,SectionStatus,DayOfWeek,StartTime,EndTime,RoomCode) VALUES
(101,11,1,2,'L01',30,'OPEN',1,'08:00','09:50','A1-101'),
(102,12,1,2,'P01',30,'OPEN',3,'08:00','09:50','B2-201');
INSERT INTO SectionGroup VALUES (1001,10,1,'L01-P01');
INSERT INTO SectionGroupMember VALUES (1001,101),(1001,102);
INSERT INTO Enrollment (EnrollmentID,StudentID,SectionID,GroupID,EnrollmentStatus)
VALUES (701,3,101,1001,'ACTIVE'),(702,3,102,1001,'ACTIVE');
INSERT INTO Assessment (AssessmentID,SectionID,StaffID,Title,Description,CreatedAt,MaxScore,MaxAttempts)
VALUES (501,101,2,'Truy vấn ghi danh','Nộp một tệp SQL minh họa JOIN.',UTC_TIMESTAMP(),10,3),
       (502,101,2,'Quiz khóa và ràng buộc','Luyện tập khóa ngoại.',UTC_TIMESTAMP(),20,2);
INSERT INTO Assignment (AssessmentID,OpenDate,DueDate,AllowLateSubmission)
VALUES (501,UTC_TIMESTAMP() - INTERVAL 1 DAY,UTC_TIMESTAMP() + INTERVAL 7 DAY,TRUE);
INSERT INTO Quiz VALUES (502,UTC_TIMESTAMP() - INTERVAL 1 DAY,UTC_TIMESTAMP() + INTERVAL 7 DAY,20);
COMMIT;
