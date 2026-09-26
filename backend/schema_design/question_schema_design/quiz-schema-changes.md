# Quiz Feature — Schema Changes

This document describes what needs to be added to the existing `schema.prisma`
(currently: anonymous visitor tracking, cookie consent, auth) to support the
quiz service. It merges your original table design with the gaps/fixes
flagged earlier.

The existing schema already has a `User` model — reuse it. Don't create a
second users table for `createrId` / `userId`.

---

## 1. Naming convention decision

Every existing model uses `id` as the primary key name (`User.id`,
`RefreshToken.id`, etc.), with relation columns named `userId`, `visitorId`,
etc. Your original design named PKs `quizId`, `questionId`, `answerId`,
`certificateId`.

**Recommendation:** follow the existing convention — `id` as PK on every new
model, and keep `quizId`/`questionId`/etc. only as foreign key column names
(exactly like `userId` is used today). This keeps the whole schema
consistent and is what's reflected below. If you'd rather keep your original
naming exactly, it's a find-and-replace away — just flag it and I'll redo it.

---

## 2. New enums

```prisma
enum QuestionType {
  MCQ
  Subjective
  Coding
}

enum QuizStatus {
  draft
  published
  closed
  archived
}

enum AttemptStatus {
  in_progress
  submitted
  auto_submitted
  timed_out
}
```

`QuestionType` was in your original design. `QuizStatus` and `AttemptStatus`
are new — needed because nothing currently tracks whether a quiz is live vs
a draft, or whether an attempt is still in progress.

---

## 3. New models

### 3.1 Quiz

```prisma
/// A quiz definition created by a User. One quiz can produce many
/// QuizAttempts (one per user per attempt) and many Certificates.
model Quiz {
  id                    String     @id @default(uuid())
  createrId             String
  createrEmail          String // denormalized from User; keep in sync via app logic, not source of truth
  quizName              String
  status                QuizStatus @default(draft)
  questionTimed         Boolean    @default(false)
  perQuestionTime       Int? // seconds; set when questionTimed = true
  quizTime              Int // total quiz duration, seconds
  quizStartDateTime     DateTime?
  activeTillDateTime    DateTime?
  fullScreenTest        Boolean    @default(false) // fixed typo: fullScreanTest -> fullScreenTest
  certificate           Boolean    @default(false)
  passingPercentage     Float? // required if certificate = true; NEW
  proctorLevel          Int?       @default(0) // moved here from Certificate — it's a quiz setting, not a certificate attribute
  maxAttempts           Int?       @default(1) // NEW
  shuffleQuestions      Boolean    @default(false) // NEW
  shuffleOptions        Boolean    @default(false) // NEW
  showResultImmediately Boolean    @default(false) // NEW
  showCorrectAnswers    Boolean    @default(false) // NEW
  domainAllowed         String? // e.g. "gmail.com", "vitapstudent.ac.in"
  createdAt             DateTime   @default(now())
  updatedAt             DateTime   @updatedAt

  creater      User          @relation("QuizCreater", fields: [createrId], references: [id], onDelete: Cascade)
  questions    Question[]
  invites      QuizInvite[]
  attempts     QuizAttempt[]
  certificates Certificate[]

  @@index([createrId])
}
```

Changes from your original `Quiz` table:
- **Removed `certificateId` FK.** A `Certificate` is per-user-per-quiz (your
  own `Certificate` table has `userId` on it), so the relationship already
  exists as `Certificate.quizId → Quiz.id`. A single `certificateId` sitting
  on `Quiz` implied one certificate per quiz, which conflicts with your own
  design.
- **Removed `emailsAllowed`.** Replaced by the `QuizInvite` join table below
  so invited emails are queryable (`Prisma.quizInvite.findMany({ where: {
  email }})` instead of parsing a JSON blob).
- **`quizName` default:** your spec was `quiz_quizId_email(first 4 chars)`,
  which references the row's own PK before it exists. Generate this in
  application code after insert (create → build name → update), not as a
  DB-level default.
- Added `status`, `passingPercentage`, `maxAttempts`, `shuffleQuestions`,
  `shuffleOptions`, `showResultImmediately`, `showCorrectAnswers` — see
  "gaps" list in section 5.

### 3.2 QuizInvite (new — replaces `emailsAllowed`)

```prisma
/// One row per invited email address. Queryable alternative to a JSON blob.
model QuizInvite {
  id     String @id @default(uuid())
  quizId String
  email  String

  quiz Quiz @relation(fields: [quizId], references: [id], onDelete: Cascade)

  @@unique([quizId, email])
  @@index([quizId])
}
```

### 3.3 Question

```prisma
model Question {
  id            String       @id @default(uuid())
  quizId        String
  question      String
  questionType  QuestionType
  marks         Float        @default(1) // NEW — required to compute a score
  negativeMarks Float?       @default(0) // NEW
  sequence      Int? // NEW — question order, if not shuffled
  createdAt     DateTime     @default(now())
  updatedAt     DateTime     @updatedAt

  quiz            Quiz             @relation(fields: [quizId], references: [id], onDelete: Cascade)
  answer          Answer?
  codingTestCases CodingTestCase[]
  responses       UserResponse[]

  @@index([quizId])
}
```

Changes from your original `Question` table:
- **Dropped the `answerId` column.** Instead, `Answer` holds a unique
  `questionId` (see below). Same 1:1 relationship, just declared from the
  other side — this lets a question have zero, one, or (for coding
  questions) a set of related rows without a dangling nullable FK.
- **Added `marks` / `negativeMarks`.** Without this there's no way to
  compute a score at all.
- **Added `sequence`.** Needed if `shuffleQuestions = false`.

### 3.4 Answer

```prisma
/// Handles MCQ directly. Subjective uses modelAnswer as a grading
/// reference; Coding uses the separate CodingTestCase table instead.
model Answer {
  id            String   @id @default(uuid())
  questionId    String   @unique
  options       Json? // MCQ only
  correctOption String? // MCQ only
  modelAnswer   String? // Subjective only — reference answer / rubric

  question Question @relation(fields: [questionId], references: [id], onDelete: Cascade)
}
```

Your original `Answer` shape (`options` + `correctOption`) only really fits
MCQ. Subjective and Coding questions don't have a single "correct option" —
forcing them through the same two columns will get messy. `modelAnswer` is
a minimal accommodation for Subjective; Coding is handled separately below
since it needs structured test cases, not a text field.

### 3.5 CodingTestCase (new)

```prisma
model CodingTestCase {
  id             String  @id @default(uuid())
  questionId     String
  input          String
  expectedOutput String
  isSample       Boolean @default(false) // shown to the user vs. hidden grading case

  question Question @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@index([questionId])
}
```

This is a starting point, not a complete coding-question spec — you'll
likely also need `allowedLanguages`, `timeLimitMs`, `memoryLimitMb` on
`Question` (or a `CodingConfig` model) once you design the execution/judge
side.

### 3.6 QuizAttempt (new — critical gap)

```prisma
/// One row per user per attempt at a quiz. Nothing currently tracks that a
/// user actually took a quiz — this is that record.
model QuizAttempt {
  id          String        @id @default(uuid())
  quizId      String
  userId      String
  status      AttemptStatus @default(in_progress)
  startedAt   DateTime      @default(now())
  submittedAt DateTime?
  score       Float?
  maxScore    Float?
  passed      Boolean?

  quiz        Quiz           @relation(fields: [quizId], references: [id], onDelete: Cascade)
  user        User           @relation(fields: [userId], references: [id], onDelete: Cascade)
  responses   UserResponse[]
  certificate Certificate?

  @@index([quizId])
  @@index([userId])
}
```

### 3.7 UserResponse (new — critical gap)

```prisma
/// One row per question answered within an attempt. Nothing currently
/// stores what a user actually submitted.
model UserResponse {
  id              String    @id @default(uuid())
  attemptId       String
  questionId      String
  submittedAnswer String? // MCQ: selected option id; Subjective: text; Coding: submitted code
  isCorrect       Boolean? // null until graded — Subjective/Coding may need manual grading
  marksAwarded    Float?
  gradedBy        String? // userId of the grader, for manual grading
  gradedAt        DateTime?

  attempt  QuizAttempt @relation(fields: [attemptId], references: [id], onDelete: Cascade)
  question Question    @relation(fields: [questionId], references: [id], onDelete: Cascade)

  @@unique([attemptId, questionId])
  @@index([questionId])
}
```

### 3.8 Certificate (your "temporary" table, adjusted)

```prisma
model Certificate {
  id             String   @id @default(uuid())
  quizId         String
  attemptId      String?  @unique // which attempt earned this
  examName       String
  certificateUrl String
  userId         String
  quizCreaterId  String
  userEmail      String
  issuedAt       DateTime @default(now())

  quiz    Quiz         @relation(fields: [quizId], references: [id], onDelete: Cascade)
  attempt QuizAttempt? @relation(fields: [attemptId], references: [id], onDelete: SetNull)
  user    User         @relation("CertificateUser", fields: [userId], references: [id], onDelete: Cascade)
  creater User         @relation("CertificateCreater", fields: [quizCreaterId], references: [id], onDelete: Cascade)

  @@index([quizId])
  @@index([userId])
}
```

Changes from your original `Certificate` table:
- **Removed `proctorLevel`.** Moved to `Quiz.proctorLevel` — proctoring
  strictness is configured per-quiz, not per-certificate.
- **Added `attemptId`** so a certificate is traceable to the exact attempt
  (score, timestamp) that earned it.
- **Added `issuedAt`.**

### 3.9 ProctoringLog (optional, worth adding if `fullScreenTest`/proctoring is enforced)

```prisma
model ProctoringLog {
  id         String   @id @default(uuid())
  attemptId  String
  eventType  String // "tab_switch" | "face_not_detected" | "multiple_faces" | "screenshot" | ...
  metadata   Json?
  occurredAt DateTime @default(now())

  attempt QuizAttempt @relation(fields: [attemptId], references: [id], onDelete: Cascade)

  @@index([attemptId])
}
```

The `fullScreenTest` boolean on `Quiz` tells you proctoring is *on*, but
nothing records what happened during proctoring. Add this if you plan to
flag/review violations rather than just gate entry.

---

## 4. Changes to the existing `User` model

Add the inverse relations so Prisma can navigate both directions:

```prisma
model User {
  // ...existing fields unchanged...

  quizzesCreated     Quiz[]        @relation("QuizCreater")
  quizAttempts       QuizAttempt[]
  certificatesEarned Certificate[] @relation("CertificateUser")
  certificatesIssued Certificate[] @relation("CertificateCreater")
}
```

No changes to existing columns needed — `createrId`, `userId`, and the
denormalized `createrEmail`/`userEmail` fields all resolve to this table.

---

## 5. Summary table — original design vs. change

| Original field | Table | Status | Why |
|---|---|---|---|
| `certificateId` on `Quiz` | Quiz | **Removed** | Conflicts with per-user Certificate design |
| `emailsAllowed` | Quiz | **Replaced** by `QuizInvite` | Not queryable as a JSON blob |
| `answerId` on `Question` | Question | **Flipped** to `Answer.questionId` | Cleaner 1:1, no dangling nullable FK |
| `proctorLevel` | Certificate | **Moved** to `Quiz` | It's a quiz setting, not a certificate attribute |
| `fullScreanTest` | Quiz | **Renamed** `fullScreenTest` | Typo |
| — | — | **Added** `marks`/`negativeMarks` on Question | No scoring was possible without it |
| — | — | **Added** `QuizAttempt`, `UserResponse` | Nothing tracked that a user took a quiz or what they answered |
| — | — | **Added** `passingPercentage`, `maxAttempts`, `status`, shuffle/result-visibility flags on Quiz | Listed as gaps earlier |
| — | — | **Added** `CodingTestCase` | `options`/`correctOption` don't fit coding questions |

---

## 6. Open questions before finalizing

1. Units for `quizTime` / `perQuestionTime` — seconds, minutes? Pick one and
   be consistent.
2. Is `domainAllowed` ever more than one domain per quiz? If so it needs to
   become its own table like `QuizInvite`, rather than a single string.
3. Does `maxAttempts` apply per quiz globally, or can it vary per user
   (e.g., extra attempts granted manually)?
4. For Subjective/Coding, who grades — is manual grading by the quiz
   creator sufficient (`UserResponse.gradedBy`), or do you need multiple
   graders / a review workflow?
5. Should `Certificate.certificateUrl` be generated synchronously at
   submission time, or async (e.g., a background job renders a PDF and
   updates the row after)? Affects whether `certificateUrl` should start
   nullable.
