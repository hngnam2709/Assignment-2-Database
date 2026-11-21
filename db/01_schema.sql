USE lms;
-- DDL nền cho 22 quan hệ gốc, theo BTL1 tr.14–15. Hai bảng nhóm trước Enrollment là phương án G0.
-- TODO(T01/TV01) Chốt D01–D06 trong docs/rb-matrix.md với các chủ nghiệp vụ.
-- TODO(T02/TV01) Đối chiếu từng miền, khóa và FK với mapping v02. Ghi quyết định và test.
CREATE TABLE UserAccount (
  UserID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  Email VARCHAR(254) NOT NULL UNIQUE,
  FullName VARCHAR(120) NOT NULL,
  AvatarURL VARCHAR(500) NOT NULL,
  AccountStatus ENUM('ACTIVE','LOCKED','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  LastAccessAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PasswordHash VARCHAR(255) NOT NULL  -- D03 đề xuất. Fixture đầu tiên dùng hash do setup tạo.
) ENGINE=InnoDB;

CREATE TABLE Faculty (
  FacultyID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  FacultyName VARCHAR(160) NOT NULL,
  HeadID INT UNSIGNED NULL UNIQUE
);
CREATE TABLE Student (
  UserID INT UNSIGNED PRIMARY KEY,
  FacultyID INT UNSIGNED NOT NULL,
  StudentCode VARCHAR(24) NOT NULL UNIQUE,
  FOREIGN KEY (UserID) REFERENCES UserAccount(UserID),
  FOREIGN KEY (FacultyID) REFERENCES Faculty(FacultyID)
);
CREATE TABLE Staff (
  UserID INT UNSIGNED PRIMARY KEY,
  FacultyID INT UNSIGNED NOT NULL,
  FOREIGN KEY (UserID) REFERENCES UserAccount(UserID),
  FOREIGN KEY (FacultyID) REFERENCES Faculty(FacultyID)
);
CREATE TABLE Admin (
  UserID INT UNSIGNED PRIMARY KEY,
  FOREIGN KEY (UserID) REFERENCES UserAccount(UserID)
);
ALTER TABLE Faculty ADD CONSTRAINT fk_faculty_head FOREIGN KEY (HeadID) REFERENCES Staff(UserID);
-- TODO(T04/TV01) RB18: xử lý việc chọn và chuyển khoa của trưởng khoa, xem TC06.
-- TODO(T04/TV01) Total/disjoint UserAccount và Assessment: đường ghi nguyên tử và khóa khi đổi loại.

CREATE TABLE Semester (
  SemesterID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  AcademicYear VARCHAR(12) NOT NULL,
  TermNo TINYINT UNSIGNED NOT NULL,
  StartDate DATE NOT NULL,
  EndDate DATE NOT NULL,
  CHECK (StartDate < EndDate)
);
CREATE TABLE Course (
  CourseID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  FacultyID INT UNSIGNED NOT NULL,
  AdminID INT UNSIGNED NOT NULL,
  CourseCode VARCHAR(20) NOT NULL UNIQUE,
  CourseName VARCHAR(160) NOT NULL,
  Credits TINYINT UNSIGNED NOT NULL CHECK (Credits > 0),
  FOREIGN KEY (FacultyID) REFERENCES Faculty(FacultyID),
  FOREIGN KEY (AdminID) REFERENCES Admin(UserID)
);
CREATE TABLE CourseComponent (
  ComponentID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  CourseID INT UNSIGNED NOT NULL,
  ComponentType ENUM('THEORY','PRACTICE') NOT NULL,
  ComponentName VARCHAR(120) NOT NULL,
  UNIQUE (CourseID, ComponentType),
  FOREIGN KEY (CourseID) REFERENCES Course(CourseID)
);
CREATE TABLE CourseSection (
  SectionID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ComponentID INT UNSIGNED NOT NULL,
  SemesterID INT UNSIGNED NOT NULL,
  PrimaryInstructorID INT UNSIGNED NULL,
  SectionCode VARCHAR(32) NOT NULL,
  Capacity INT UNSIGNED NOT NULL CHECK (Capacity > 0),
  SectionStatus VARCHAR(20) NOT NULL,
  DayOfWeek TINYINT UNSIGNED NOT NULL CHECK (DayOfWeek BETWEEN 1 AND 7),
  StartTime TIME NOT NULL, EndTime TIME NOT NULL,
  RoomCode VARCHAR(32) NOT NULL,
  CHECK (StartTime < EndTime),
  FOREIGN KEY (ComponentID) REFERENCES CourseComponent(ComponentID),
  FOREIGN KEY (SemesterID) REFERENCES Semester(SemesterID),
  FOREIGN KEY (PrimaryInstructorID) REFERENCES Staff(UserID)
);
CREATE TABLE SectionGroup (
  GroupID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  CourseID INT UNSIGNED NOT NULL,
  SemesterID INT UNSIGNED NOT NULL,
  GroupCode VARCHAR(32) NOT NULL,
  UNIQUE (CourseID, SemesterID, GroupCode),
  FOREIGN KEY (CourseID) REFERENCES Course(CourseID),
  FOREIGN KEY (SemesterID) REFERENCES Semester(SemesterID)
);
CREATE TABLE SectionGroupMember (
  GroupID INT UNSIGNED NOT NULL,
  SectionID INT UNSIGNED NOT NULL,
  PRIMARY KEY (GroupID, SectionID),
  FOREIGN KEY (GroupID) REFERENCES SectionGroup(GroupID),
  FOREIGN KEY (SectionID) REFERENCES CourseSection(SectionID)
);
-- D02 đề xuất: Enrollment mang GroupID đã đăng ký, kể cả khi một lớp thuộc nhiều nhóm.
CREATE TABLE Enrollment (
  EnrollmentID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  StudentID INT UNSIGNED NOT NULL,
  SectionID INT UNSIGNED NOT NULL,
  GroupID INT UNSIGNED NOT NULL,
  EnrollmentDate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  EnrollmentStatus ENUM('ACTIVE','WITHDRAWN','COMPLETED') NOT NULL DEFAULT 'ACTIVE',
  UNIQUE (StudentID, SectionID),
  INDEX ix_enrollment_capacity (SectionID, EnrollmentStatus),
  FOREIGN KEY (StudentID) REFERENCES Student(UserID),
  FOREIGN KEY (SectionID) REFERENCES CourseSection(SectionID),
  FOREIGN KEY (GroupID, SectionID) REFERENCES SectionGroupMember(GroupID, SectionID)
);
CREATE TABLE Announcement (
  AnnouncementID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  SectionID INT UNSIGNED NOT NULL, StaffID INT UNSIGNED NOT NULL,
  Title VARCHAR(180) NOT NULL, Content TEXT NOT NULL, PostedAt DATETIME NOT NULL,
  FOREIGN KEY (SectionID) REFERENCES CourseSection(SectionID),
  FOREIGN KEY (StaffID) REFERENCES Staff(UserID)
);
CREATE TABLE LearningResource (
  ResourceID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  StaffID INT UNSIGNED NOT NULL, Title VARCHAR(180) NOT NULL, Description TEXT NOT NULL,
  ResourceType ENUM('DOCUMENT','SLIDES','VIDEO','LINK') NOT NULL,
  ResourceURL VARCHAR(500) NOT NULL, UploadedAt DATETIME NOT NULL,
  FOREIGN KEY (StaffID) REFERENCES Staff(UserID)
);
CREATE TABLE Section_Resource (
  SectionID INT UNSIGNED NOT NULL, ResourceID INT UNSIGNED NOT NULL,
  PostedAt DATETIME NOT NULL, DisplayOrder INT UNSIGNED NOT NULL, StartDate DATE NOT NULL,
  PRIMARY KEY (SectionID, ResourceID),
  FOREIGN KEY (SectionID) REFERENCES CourseSection(SectionID),
  FOREIGN KEY (ResourceID) REFERENCES LearningResource(ResourceID)
);
CREATE TABLE Assessment (
  AssessmentID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  SectionID INT UNSIGNED NOT NULL, StaffID INT UNSIGNED NOT NULL,
  Title VARCHAR(180) NOT NULL, Description TEXT NOT NULL, CreatedAt DATETIME NOT NULL,
  MaxScore DECIMAL(8,2) NOT NULL CHECK (MaxScore > 0),
  MaxAttempts INT UNSIGNED NULL CHECK (MaxAttempts IS NULL OR MaxAttempts > 0),
  FOREIGN KEY (SectionID) REFERENCES CourseSection(SectionID),
  FOREIGN KEY (StaffID) REFERENCES Staff(UserID)
);
CREATE TABLE Assignment (
  AssessmentID INT UNSIGNED PRIMARY KEY,
  OpenDate DATETIME NOT NULL, DueDate DATETIME NOT NULL,
  AllowLateSubmission BOOLEAN NOT NULL DEFAULT FALSE,
  SubmissionCount INT UNSIGNED NOT NULL DEFAULT 0, -- D01: chỉ trigger bảo trì
  CHECK (OpenDate < DueDate),
  FOREIGN KEY (AssessmentID) REFERENCES Assessment(AssessmentID)
);
CREATE TABLE AssignmentAttachment (
  AssessmentID INT UNSIGNED NOT NULL, AttachmentURL VARCHAR(500) NOT NULL,
  PRIMARY KEY (AssessmentID, AttachmentURL),
  FOREIGN KEY (AssessmentID) REFERENCES Assignment(AssessmentID)
);
CREATE TABLE Quiz (
  AssessmentID INT UNSIGNED PRIMARY KEY,
  OpenTime DATETIME NOT NULL, CloseTime DATETIME NOT NULL,
  DurationMinutes INT UNSIGNED NOT NULL CHECK (DurationMinutes > 0),
  CHECK (OpenTime < CloseTime),
  FOREIGN KEY (AssessmentID) REFERENCES Assessment(AssessmentID)
);
CREATE TABLE Submission (
  SubmissionID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  AssignmentID INT UNSIGNED NOT NULL, StudentID INT UNSIGNED NOT NULL, StaffID INT UNSIGNED NULL,
  AttemptNo INT UNSIGNED NOT NULL CHECK (AttemptNo > 0),
  SubmittedAt DATETIME NOT NULL,
  SubmissionStatus ENUM('DRAFT','SUBMITTED') NOT NULL,
  Score DECIMAL(8,2) NULL CHECK (Score IS NULL OR Score >= 0),
  UNIQUE (AssignmentID, StudentID, AttemptNo),
  FOREIGN KEY (AssignmentID) REFERENCES Assignment(AssessmentID),
  FOREIGN KEY (StudentID) REFERENCES Student(UserID),
  FOREIGN KEY (StaffID) REFERENCES Staff(UserID)
);
CREATE TABLE SubmissionFile (
  SubmissionID INT UNSIGNED NOT NULL, FileNo INT UNSIGNED NOT NULL CHECK (FileNo > 0),
  FileName VARCHAR(200) NOT NULL, FileURL VARCHAR(500) NOT NULL,
  FileSize INT UNSIGNED NOT NULL, UploadedAt DATETIME NOT NULL,
  PRIMARY KEY (SubmissionID, FileNo),
  FOREIGN KEY (SubmissionID) REFERENCES Submission(SubmissionID)
);
CREATE TABLE QuizAttempt (
  AttemptID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  QuizID INT UNSIGNED NOT NULL, StudentID INT UNSIGNED NOT NULL,
  AttemptNo INT UNSIGNED NOT NULL CHECK (AttemptNo > 0),
  StartedAt DATETIME NOT NULL, FinishedAt DATETIME NULL,
  Score DECIMAL(8,2) NULL CHECK (Score IS NULL OR Score >= 0),
  CHECK (FinishedAt IS NULL OR StartedAt <= FinishedAt),
  UNIQUE (QuizID, StudentID, AttemptNo),
  FOREIGN KEY (QuizID) REFERENCES Quiz(AssessmentID),
  FOREIGN KEY (StudentID) REFERENCES Student(UserID)
);
CREATE TABLE Grade (
  GradeID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  EnrollmentID INT UNSIGNED NOT NULL, AssessmentID INT UNSIGNED NOT NULL,
  StaffID INT UNSIGNED NOT NULL, Score DECIMAL(8,2) NOT NULL CHECK (Score >= 0),
  GradedAt DATETIME NOT NULL, IsPublished BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (EnrollmentID, AssessmentID),
  FOREIGN KEY (EnrollmentID) REFERENCES Enrollment(EnrollmentID),
  FOREIGN KEY (AssessmentID) REFERENCES Assessment(AssessmentID),
  FOREIGN KEY (StaffID) REFERENCES Staff(UserID)
);
CREATE TABLE Feedback (
  FeedbackID INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  SubmissionID INT UNSIGNED NOT NULL, UserID INT UNSIGNED NOT NULL,
  ParentFeedbackID INT UNSIGNED NULL, Content TEXT NOT NULL, CreatedAt DATETIME NOT NULL,
  FOREIGN KEY (SubmissionID) REFERENCES Submission(SubmissionID),
  FOREIGN KEY (UserID) REFERENCES UserAccount(UserID),
  FOREIGN KEY (ParentFeedbackID) REFERENCES Feedback(FeedbackID)
);
-- View dành cho đăng nhập. Fail closed nếu user bị thiếu hoặc trùng subtype.
CREATE VIEW v_Login AS
SELECT u.UserID, u.Email, u.FullName, u.AccountStatus, u.PasswordHash,
       CASE WHEN a.UserID IS NOT NULL THEN 'ADMIN'
            WHEN t.UserID IS NOT NULL THEN 'STAFF' ELSE 'STUDENT' END AS RoleName
FROM UserAccount u
LEFT JOIN Admin a ON a.UserID = u.UserID
LEFT JOIN Staff t ON t.UserID = u.UserID
LEFT JOIN Student s ON s.UserID = u.UserID
WHERE ((a.UserID IS NOT NULL) + (t.UserID IS NOT NULL) + (s.UserID IS NOT NULL)) = 1;
