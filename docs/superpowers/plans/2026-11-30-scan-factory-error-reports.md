# โรงงานผลิตสื่อจากสแกน — แผนที่ 2: แจ้งข้อผิด + กฎกันพลาด Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** หมิงกด "แจ้งข้อผิด" ที่ข้อสอบ/สรุป/ชีท 1 หน้า/เฉลยแบบฝึกของโรงงาน → Mac ให้ agy ตรวจคำแจ้ง + ร่างการแก้ + เสนอกฎ 1 บรรทัด → Python ตรวจการแก้ (0 โทเค็น) → หมิงอนุมัติใน `/factory` → เว็บแก้ของจริง (คง id เดิม, เพิ่ม version) และ Mac เพิ่มกฎลงไฟล์บทบาทที่พลาด

**Architecture:** ต่อจากแผนที่ 1 ทั้งหมด: model ใหม่ `ErrorReport` ใน Neon, Mac ดึงรายงาน `OPEN` ผ่าน `factory/bridge.ts` (คำสั่งใหม่ `take-reports`, `update-report`, `check-latex`) ใน tick เดียวกับงานผลิต (นับเป็น 1 การผลิตต่อ tick, ใช้โควตาเฉพาะตอนโควตาพอ). บทบาทใหม่ `review` ของ agy ตอบ JSON ตาม schema; Python ตรวจแล้วเก็บเป็น "ข้อเสนอ" (`proposal`) ในแถวรายงาน. เว็บเป็นคนแก้ข้อมูลจริงตอนหมิงกดอนุมัติ ส่วนการเขียนกฎลงไฟล์ `~/โรงงาน/กฎ/<role>.md` เป็นงานของ Mac ผ่าน `FactoryRequest` ชนิดใหม่ `ADD_RULE` / `REMOVE_RULE` (0 โทเค็น)

**Tech Stack:** เหมือนแผนที่ 1 — Python 3.9 venv (`factory/.venv`), agy CLI, Next.js 16 (อ่าน `node_modules/next/dist/docs` ก่อนเขียนโค้ดเว็บ), Prisma/PostgreSQL, zod, KaTeX, Vitest

**Spec:** `docs/superpowers/specs/2026-11-29-scan-factory-design.md` (ข้อ 5.3, 5.5 `ErrorReport`, 5.6 ปุ่มแจ้งข้อผิด + ส่วน "แจ้งข้อผิด" ใน `/factory`, 5.8 แจ้งข้อผิด/แก้ข้อที่ขึ้นเว็บแล้ว)

**แผนก่อนหน้า:** `docs/superpowers/plans/2026-11-29-scan-factory-core.md` (ขึ้น prod แล้ว 2026-11-30, commit `afaea61`). **แผนถัดไป:** แผนที่ 3 = ฝึกจุดอ่อน + ข้อสอบจำลองจับเวลา

## Global Constraints

- ทุกข้อใน Global Constraints ของแผนที่ 1 ยังใช้ (ห้ามใช้โควตา Claude, โมเดล `gemini-*` เท่านั้น, ไฟล์สแกนห้ามออกนอก Mac, NFC, ข้อความ UI ไทย, API ใหม่ผ่าน `assertAdmin`, ห้ามแตะ seed เดิม)
- โมเดลของบทบาทใหม่: `MODELS["review"] = "gemini-4-hydrogen-high"`; "ลองใหม่โมเดลใหญ่" ไม่มีในแผนนี้
- **ปุ่มแจ้งข้อผิดเห็นและกดได้เฉพาะแอดมิน** (spec 5.8) — คนทั่วไปเห็นแค่ป้าย `มีคนแจ้งว่าอาจผิด กำลังตรวจ` บนส่วนที่มีรายงานสถานะ `OPEN`/`CHECKING`/`PROPOSED`
- แจ้งได้เฉพาะของที่มาจากโรงงาน: ข้อในชุดที่ `QuestionSet.metadata.factoryJobId` มีค่า และส่วนของ `SheetGuide` — ข้อของชุด seed (Relations/อังกฤษ) ไม่มีปุ่ม และ API ตอบ 400 (seed จะเขียนทับอยู่ดี)
- **AI ไม่แก้ของจริงและไม่เพิ่มกฎเอง**: agy ให้แค่ข้อเสนอ; ของจริงเปลี่ยนตอนหมิงกดอนุมัติเท่านั้น
- แก้ข้อที่ขึ้นเว็บแล้ว = `update` แถว `Question` เดิม (คง `questionId`, ห้าม `type` เปลี่ยน) + `QuestionSet.version += 1`; คำตอบเก่า (`AttemptAnswer`), `ReviewCard`, `QuestionStat` ไม่แตะ. แก้สรุป/ชีท/เฉลย = แก้ฟิลด์ใน `SheetGuide` เดิม + `SheetGuide.version += 1`
- กฎ: ภาษาอังกฤษ 1 บรรทัด, ยาว 10–200 ตัวอักษร, ไม่มีขึ้นบรรทัดใหม่, ไม่ขึ้นต้นด้วย `#`; บทบาทที่รับกฎได้ = `read`, `guide`, `cheatsheet`, `questions`, `answer_key`, `review`
- ไฟล์กฎบน Mac: กฎที่เรียนรู้เพิ่มต่อท้ายใต้หัวข้อ `## Learned rules` (สร้างหัวข้อถ้ายังไม่มี) รูปแบบ `- <กฎ>`; กฎซ้ำ (ตรงตัวหลัง strip) ไม่เพิ่ม; ไฟล์ในรีโป `factory/rules/*.md` **ไม่ถูกแก้** โดยโรงงาน
- ข้อความรายงาน 1–1000 ตัวอักษร; ข้อความที่ยกมา (`quote`) ≤ 500; หมายเหตุตรวจใหม่ ≤ 500
- รายงานที่ยังไม่จบ (`OPEN`/`CHECKING`/`PROPOSED`) ต่อเป้าหมายเดียวกันมีได้ 1 อัน → อันที่สองตอบ 409 `มีรายงานของส่วนนี้ที่กำลังตรวจอยู่แล้ว`
- **ระหว่างพัฒนาต้องหยุด launchd ก่อน** (`bash factory/install-launchd.sh --uninstall`): launchd รันโค้ดจากโฟลเดอร์รีโปนี้โดยตรงและเขียนลง Neon prod (`factory/.env.factory`) — โค้ดใหม่บน branch จะเรียกคำสั่ง/คอลัมน์ที่ prod ยังไม่มี. ติดตั้งกลับหลังขึ้น prod เสร็จ (Task 7 Step 5)
- ลองรันโรงงานกับ DB ในเครื่อง: ห้ามใช้ `factory/run.sh` (มันโหลด `.env.factory` = prod) ให้รัน `cd factory && FACTORY_HOME=<scratchpad>/โรงงาน DATABASE_URL=<DB ในเครื่องจาก .env> .venv/bin/python -m fab.main`
- migration ใหม่ต้องเป็นแบบเพิ่มอย่างเดียว และต้อง `npm run db:deploy` บน Neon (host ไม่มี `-pooler`) **ก่อน** push main; push ต้องได้ OK จากหมิง

## Review Focus

1. **เนื้อหาเปลี่ยนระหว่างรอหมิงอนุมัติ** (หมิงกด "ไม่ผ่าน" แล้วโรงงานผลิตสรุปใหม่ทับ) → ข้อเสนอแบบ `find/replace` หาข้อความเดิมไม่เจอ → อนุมัติตอบ 409 `เนื้อหาเปลี่ยนไปแล้ว กดตรวจใหม่` และไม่แก้อะไรเลยสักส่วน — เทสใน Task 5
2. **ข้อที่มีคนทำไปแล้ว** ถูกแก้ → `questionId` เดิม, `AttemptAnswer`/`ReviewCard` ยังชี้ข้อนั้น, version ชุดเพิ่ม 1 — เทสใน Task 5
3. **ชุดถูกผลิตใหม่ทั้งชุด** (`pushDraft` ลบข้อของชุดร่าง) ระหว่างที่รายงานค้าง → รายงานหายตาม cascade ไม่ค้างเป็นขยะ และ Mac ที่กำลังตรวจรายงานนั้นอยู่ไม่พัง (`update-report` ของแถวที่หายไป = ข้าม) — เทสใน Task 1 และ Task 4
4. **agy ตอบ "ผิดจริง" แต่การแก้อ้าง id นอก content map / คำนวณไม่ตรง / KaTeX พัง** → วนแก้ไม่เกิน `MAX_FIX_ROUNDS` แล้วเก็บเป็นข้อเสนอพร้อม `checkErrors`; ปุ่มอนุมัติกดไม่ได้ (API ตอบ 409) — เทสใน Task 3 และ Task 5
5. **Mac ปิดอยู่/โควตาเหลือน้อย** → รายงานค้าง `OPEN` ไม่หาย, ป้ายยังขึ้น; `ADD_RULE`/`REMOVE_RULE` (ไม่ใช้โควตา) ยังทำได้แม้โควตาน้อย — เทสใน Task 4

---

### Task 1: ฐานข้อมูล + สร้างรายงาน (API แอดมิน)

**Files:**
- Modify: `prisma/schema.prisma` (+ migration ใหม่ `prisma/migrations/<ts>_factory_error_reports/`)
- Create: `src/server/factory/report-service.ts`, `src/app/api/factory/reports/route.ts`, `tests/factory-reports.test.ts`

**Interfaces:**
- Produces (Prisma):
  - `enum ErrorTarget { QUESTION GUIDE CHEATSHEET ANSWER_KEY }`
  - `enum ErrorReportStatus { OPEN CHECKING PROPOSED FIXED REJECTED }` (spec เขียน OPEN/FIXING/FIXED/REJECTED — แยก FIXING เป็น `CHECKING` = Mac กำลังตรวจ กับ `PROPOSED` = รอหมิงอนุมัติ)
  - `model ErrorReport { id cuid; target ErrorTarget; sheetId String (→ SheetGuide, onDelete Cascade); questionId String? (→ Question, onDelete Cascade); exerciseId String?; quote String?; message String; note String?; status ErrorReportStatus @default(OPEN); proposal Json?; checkErrors Json?; createdAt; updatedAt; resolvedAt DateTime?; @@index([status]); @@index([sheetId]); @@map("error_reports") }`
  - `FactoryRequestKind` เพิ่ม `ADD_RULE`, `REMOVE_RULE`; `FactoryRequest.jobId` เป็น `String?` (กฎที่เพิ่มเองไม่ผูกงาน)
  - `FactoryHeartbeat.rules Json?` = `{ [role]: string[] }` กฎที่เรียนรู้แล้วบน Mac
- Produces (TS): `reportService.create(input: { target: ErrorTarget; sheetId?: string; questionId?: string; exerciseId?: string; quote?: string; message: string }) -> Promise<{ id: string }>`; `ReportInputError extends Error` (→ 400); `ReportBusyError extends Error` (→ 409); `reportService.flaggedFor(input: { questionIds?: string[]; sheetId?: string }) -> Promise<{ questionIds: string[]; parts: ("GUIDE"|"CHEATSHEET"|"ANSWER_KEY")[]; exerciseIds: string[] }>` (เฉพาะสถานะ OPEN/CHECKING/PROPOSED); `POST /api/factory/reports` body = input ของ `create` → `{ id }`
- กติกา `create`: `QUESTION` ต้องมี `questionId`, หา `sheetId` เองจาก `SheetGuide.questionSetId = question.setId`, ไม่เจอ/ไม่มี `metadata.factoryJobId` → `ReportInputError("แจ้งได้เฉพาะข้อจากโรงงาน")`; `ANSWER_KEY` ต้องมี `exerciseId` ที่อยู่ใน `SheetGuide.answerKey.answers`; `GUIDE`/`CHEATSHEET` ต้องมี `sheetId`

- [ ] **Step 1: แก้ schema + สร้าง migration** `npx prisma migrate dev --name factory_error_reports` (DB ในเครื่อง: `npm run dev:db`) → เปิด `migration.sql` ตรวจว่ามีแต่ `CREATE`/`ADD COLUMN`/`ADD VALUE`/`ALTER COLUMN "jobId" DROP NOT NULL` ไม่มี `DROP TABLE`/`DROP COLUMN`
- [ ] **Step 2: เขียนเทสที่ fail** ใน `tests/factory-reports.test.ts` (แพตเทิร์นเดียวกับ `tests/factory-service.test.ts`: subject ทดสอบ ARCHIVED, `startJob` + `pushDraft`, ข้ามถ้าไม่มี DB):
  - `creates QUESTION report and finds the sheet itself` → `sheetId` = sheet ของชุด, status `OPEN`
  - `refuses question from a non-factory set` → `ReportInputError` (ชุดที่สร้างตรงด้วย `db.questionSet.create` ไม่มี metadata)
  - `refuses unknown exerciseId for ANSWER_KEY` → `ReportInputError`
  - `second unfinished report on same target is refused` → `ReportBusyError`; หลังตั้งอันแรกเป็น `REJECTED` สร้างใหม่ได้
  - `report disappears when its question is deleted by a new draft` → `pushDraft` ซ้ำ (ชุด DRAFT ไม่มี attempts) แล้ว `db.errorReport.count({ where: { id } })` = 0
  - `flaggedFor lists only unfinished reports` → OPEN/PROPOSED อยู่ในผล, FIXED/REJECTED ไม่อยู่
  - `POST without admin cookie is forbidden` → 403
- [ ] **Step 3: รัน** `npx vitest run tests/factory-reports.test.ts` → FAIL
- [ ] **Step 4: เขียน `report-service.ts` + route** (route ใช้ zod ตามขีดจำกัดใน Global Constraints, map `ReportInputError`→400, `ReportBusyError`→409 แบบ `factoryAction`)
- [ ] **Step 5: รัน** เทสเดิม + `npx vitest run tests/factory-*.test.ts` → PASS ทั้งหมด (เทสเดิมที่ใช้ `FactoryRequest.jobId` ต้องยังผ่าน)
- [ ] **Step 6: Commit** `feat(factory): error report model and admin report API`

### Task 2: ปุ่มแจ้งข้อผิด + ป้าย "กำลังตรวจ"

**Files:**
- Create: `src/components/factory/report-button.tsx`, `src/components/factory/flagged-badge.tsx`
- Modify: `src/app/quiz/[setId]/result/[attemptId]/page.tsx`, `src/components/quiz/result-view.tsx`, `src/app/quiz/[setId]/page.tsx`, `src/components/quiz/quiz-runner.tsx`, `src/app/sheets/[id]/page.tsx`, `src/components/sheets/answer-key.tsx`, `src/server/factory/sheet-service.ts`
- Test: `tests/sheet-visibility.test.ts`

**Interfaces:**
- Consumes: `POST /api/factory/reports`, `reportService.flaggedFor` (Task 1); `isAdminViewer()` จาก `src/server/factory/viewer.ts`
- Produces: `<ReportButton target questionId? sheetId? exerciseId? withQuote? />` (client: ปุ่ม `แจ้งข้อผิด` → dialog มีช่อง "ผิดตรงไหน" (บังคับ) + ช่อง "ข้อความที่ผิด (ก๊อปมาวาง)" เมื่อ `withQuote` → ส่งแล้วขึ้น `ส่งให้โรงงานตรวจแล้ว`; 409 แสดงข้อความจาก API); `<FlaggedBadge />` = Badge `มีคนแจ้งว่าอาจผิด กำลังตรวจ`; `sheetService.getForViewer` คืนเพิ่ม `flagged: { parts: string[]; exerciseIds: string[] }`
- ตำแหน่ง: หน้าผลสอบ — ปุ่มใต้แต่ละข้อ (แอดมิน + ชุดโรงงานเท่านั้น), ป้ายบนข้อที่ถูก flag (ทุกคน); หน้าทำข้อสอบ — ป้ายบนข้อที่ถูก flag (ทุกคน); หน้าแผ่น `/sheets/[id]` — ปุ่ม `GUIDE`/`CHEATSHEET` (มี `withQuote`) มุมบนการ์ด, ปุ่ม `ANSWER_KEY` ข้างแต่ละข้อเฉลย, ป้ายตาม `flagged`

- [ ] **Step 1: เขียนเทสที่ fail** `getForViewer returns flagged parts and exercises` ใน `tests/sheet-visibility.test.ts` → สร้างรายงาน GUIDE + ANSWER_KEY(`e1`) แล้ว `flagged` = `{ parts: ["GUIDE","ANSWER_KEY"], exerciseIds: ["e1"] }` (เรียงตามลำดับนี้)
- [ ] **Step 2: รัน** → FAIL
- [ ] **Step 3: เขียน service + คอมโพเนนต์ + ต่อเข้าหน้า** (ส่ง `isAdmin`/`isFactorySet`/`flaggedQuestionIds: string[]` เป็น prop จาก server page ลง `ResultView`/`QuizRunner`)
- [ ] **Step 4: รัน** `npx vitest run` + `npx tsc --noEmit -p .` + `npx eslint` ไฟล์ที่แตะ → ผ่าน
- [ ] **Step 5: ลองในเบราว์เซอร์ (dev)**: ไม่ล็อกอิน → ไม่เห็นปุ่ม; ล็อกอินแอดมิน → แจ้งข้อ 1 ของชุดโรงงานในเครื่อง → ป้ายขึ้นทั้งหน้าผลและหน้าทำข้อสอบ (ทั้งตอนออกจากระบบ); แจ้งซ้ำ → เห็นข้อความ 409; ชุด seed อังกฤษไม่มีปุ่ม; จอกว้าง 390px ไม่ล้น
- [ ] **Step 6: Commit** `feat(factory): report buttons and under-review badges`

### Task 3: บทบาท `review` ฝั่ง Python (ตรวจคำแจ้ง → ข้อเสนอ)

**Files:**
- Modify: `factory/fab/config.py` (`MODELS["review"]`), `factory/fab/schemas.py` (`REVIEW`, `BY_ROLE["review"]`), `factory/fab/prompts.py` (`ROLE_TASK["review"]`), `factory/fab/checks.py` (แยก `check_question_item`)
- Create: `factory/rules/review.md`, `factory/fab/reports.py`, `factory/tests/test_reports.py`
- Test: `factory/tests/test_checks.py`

**Interfaces:**
- Consumes: `agy.run_agy`, `prompts.build`, `checks.check_math`, `checks.to_web_question`, `bridge.call("check-latex", {"texts": [...]}) -> list[str]` (Task 4 เพิ่มคำสั่งนี้; เทสนี้ mock `bridge.call`)
- Produces:
  - `checks.check_question_item(where: str, q: dict, cm) -> list[str]` — ส่วนต่อข้อของ `check_questions` (อ้าง id, patternOf, MCQ, SHORT, WRITTEN, `check`); `check_questions` เรียกใช้ตัวนี้ (ผลเดิมต้องเหมือนเดิมทุกเทส)
  - `schemas.REVIEW` = `{verdict: enum["wrong","not_wrong"], reasonTh: str, question?: <item เดียวกับ QUESTIONS>, edits?: [{find: str, replace: str}], answer?: {exerciseId, answer, steps[], check?}, rule?: {role: enum[read,guide,cheatsheet,questions,answer_key,review], text: str}}` required `verdict`, `reasonTh`
  - `reports.apply_edits(text: str, edits: list[dict]) -> tuple[str, list[str]]` — `find` ต้องเจอพอดี 1 ครั้งในข้อความ *ปัจจุบัน* (หลังแก้ตัวก่อนหน้า); ไม่เจอ/เจอหลายครั้ง → error ไทยระบุ `find` (ตัด 40 ตัวอักษร) และคืนข้อความเดิม
  - `reports.check_review(out: dict, report: dict) -> list[str]` — `not_wrong`: ห้ามมีการแก้/กฎ; `wrong`: ต้องมีการแก้ตรงชนิดเป้าหมาย (`QUESTION`→`question` type เดิม + `check_question_item`; `GUIDE`/`CHEATSHEET`→`edits` ไม่ว่าง + `apply_edits` ผ่าน + ชีทยาว ≤ `CHEATSHEET_MAX_CHARS`; `ANSWER_KEY`→`answer.exerciseId` = ของรายงาน + คำตอบไม่ว่าง + `check_math`) และต้องมี `rule` ตามกติกาใน Global Constraints; ข้อความใหม่ทุกชิ้นผ่าน `check-latex`
  - `reports.review_report(report: dict, job_dir: Path) -> dict` คืน `{"status": "PROPOSED", "proposal": {...}, "checkErrors": [...]}`; `proposal` = `{verdict, reasonTh, fix: {"kind":"question","question": to_web_question(q)} | {"kind":"edits","edits":[...]} | {"kind":"answer","answer":{...}} | None, rule: {...} | None}`; วนแก้ด้วย `fix` rules ไม่เกิน `MAX_FIX_ROUNDS` แล้วเก็บ error ที่เหลือใน `checkErrors` (ไม่โยน NeedsHuman)
  - รูป `report` ที่ Mac ได้ (จาก Task 4): `{id, target, message, quote, note, exerciseId, contentMap, subjectCode, current}` (ภาษาของโจทย์: Python หา `questionLanguage` จาก `subjects.json` ด้วย `subjectCode`; ไม่เจอ = `th`) โดย `current` = ข้อ (รูปแบบเว็บ) | markdown ของส่วนนั้น | `{exerciseId, prompt, answer, steps}`
- `rules/review.md` (อังกฤษ, สั้น): ตัดสินจากชีท (content map) เท่านั้น; ถ้าคำแจ้งผิดให้ตอบ `not_wrong` พร้อมเหตุผล; แก้ให้น้อยที่สุด; สำหรับสรุป/ชีทใช้ `edits` ที่ `find` คัดลอกจากข้อความปัจจุบันตรงตัว; `rule` ต้องเป็นกฎทั่วไปกันพลาดซ้ำของบทบาทที่ทำพลาด ไม่ใช่การบรรยายข้อนี้; `reasonTh` เป็นไทย

- [ ] **Step 1: เขียนเทสที่ fail** (`test_reports.py` ใช้ `fake_agy.py` เดิม + monkeypatch `bridge.call` ให้ `check-latex` คืน `[]` หรือ error ตามเทส):
  - `test_apply_edits_replaces_unique_match`, `test_apply_edits_rejects_missing_and_duplicate_find`
  - `test_not_wrong_must_not_carry_fix_or_rule`
  - `test_wrong_question_keeps_type_and_scope` (type เปลี่ยน → error; อ้าง `c99` → `นอกขอบเขต`)
  - `test_rule_must_be_single_short_english_line` (ขึ้นบรรทัดใหม่ / > 200 / ขึ้นต้น `#` → error)
  - `test_review_report_fixes_then_proposes` (fake agy รอบแรกอ้าง `c99`, รอบสองถูก → `checkErrors == []`, `fix.kind == "question"`, `fix.question.answer.kind == "MCQ"`)
  - `test_review_report_keeps_errors_after_max_rounds` (ผิดทุกรอบ → status `PROPOSED`, `checkErrors` ไม่ว่าง, agy ถูกเรียก 1 + 3 ครั้ง)
  - ใน `test_checks.py`: `test_check_question_item_matches_check_questions` (ข้อเดียวที่ผิด → error ข้อเดียวกันทั้งสองทาง)
- [ ] **Step 2: รัน** `factory/.venv/bin/pytest factory/tests -q` → เทสใหม่ FAIL, เทสเดิมผ่าน
- [ ] **Step 3: เขียนโค้ด** (prompt ของ `review` ส่ง `current`, `message`, `quote`, `note`, content map; คำสั่งภาษาตาม `questionLanguage` เหมือนบทบาท `questions`)
- [ ] **Step 4: รัน** → PASS ทั้งหมด (เดิม 80 + ใหม่)
- [ ] **Step 5: Commit** `feat(factory): review role turns a report into a checked proposal`

### Task 4: สะพาน + tick ของ Mac + ไฟล์กฎ

**Files:**
- Modify: `src/server/factory/bridge-core.ts`, `factory/bridge.ts`, `factory/fab/main.py`
- Create: `factory/fab/rules.py`, `factory/tests/test_rules.py`
- Test: `tests/factory-bridge.test.ts`, `factory/tests/test_main.py`

**Interfaces:**
- Consumes: `reports.review_report` (Task 3), model จาก Task 1
- Produces (TS, ใน `bridge-core.ts` + ลงทะเบียนใน `bridge.ts`):
  - `takeReports(db) -> Promise<ReportForMac[]>` — รายงาน `OPEN` เก่าสุดก่อน ไม่เกิน 5 แถว พร้อม `contentMap`, `subjectCode`, `current` ตามรูปใน Task 3
  - `updateReport(db, { id, status, proposal?, checkErrors? }) -> Promise<{ updated: boolean }>` — แถวหายแล้ว = `{ updated: false }` ไม่โยน error
  - `checkLatex({ texts: string[] }) -> string[]` (ใช้ `latexErrors` เดิม)
  - `heartbeat` รับ `rules?: Record<string,string[]>` เพิ่ม → เก็บใน `FactoryHeartbeat.rules` (ไม่ส่ง = ไม่แตะ)
  - `takeRequests` ต้องรองรับ `jobId: null`
- Produces (Python): `rules.add_rule(home: Path, role: str, text: str) -> bool` (False = ซ้ำ; คัดลอกไฟล์จาก `factory/rules/<role>.md` ถ้าใน `~/โรงงาน/กฎ/` ยังไม่มี), `rules.remove_rule(home, role, text) -> bool` (ลบเฉพาะบรรทัดใต้ `## Learned rules`), `rules.snapshot(home) -> dict[str, list[str]]`
- ลำดับใน `tick`: heartbeat (+`rules.snapshot`) → `handle_requests` (`ADD_RULE`/`REMOVE_RULE` ทำได้เสมอแม้โควตาน้อย ไม่นับเป็นการผลิต; `part` = role, `note` = ข้อความกฎ) → ถ้า `quota_ok` และยังไม่ได้ผลิต: รายงาน 1 อัน (`update-report` เป็น `CHECKING` → `review_report` → `update-report` ผล; `AgyInfraError` → กลับเป็น `OPEN`) → ถ้ายังไม่ได้ผลิต: โฟลเดอร์ใหม่ (เหมือนเดิม)

- [ ] **Step 1: เขียนเทสที่ fail:**
  - `test_rules.py`: `test_add_rule_creates_learned_section_once`, `test_add_rule_skips_duplicate`, `test_remove_rule_only_touches_learned_section`, `test_snapshot_lists_learned_rules_per_role`, `test_repo_rules_file_is_never_modified`
  - `test_main.py`: `test_add_rule_request_runs_even_when_quota_low`, `test_one_report_reviewed_per_tick_and_inbox_waits`, `test_report_infra_error_goes_back_to_open`, `test_vanished_report_does_not_crash_tick` (`update-report` คืน `updated: false`)
  - `tests/factory-bridge.test.ts`: `takeReports returns current question in web shape and content map`, `updateReport on deleted report returns updated false`, `checkLatex flags broken formula`, `heartbeat stores rules`
- [ ] **Step 2: รัน** pytest + vitest ไฟล์ที่เกี่ยว → FAIL
- [ ] **Step 3: เขียนโค้ด**
- [ ] **Step 4: รัน** `factory/.venv/bin/pytest factory/tests -q` + `npx vitest run` → PASS ทั้งหมด
- [ ] **Step 5: Commit** `feat(factory): mac reviews reports and keeps learned rules`

### Task 5: อนุมัติ/ปัดตก/ตรวจใหม่ บนเว็บ (แก้ของจริง)

**Files:**
- Modify: `src/server/factory/report-service.ts`
- Create: `src/app/api/factory/reports/[id]/apply/route.ts`, `.../reject/route.ts`, `.../recheck/route.ts`
- Test: `tests/factory-reports.test.ts`

**Interfaces:**
- Consumes: model + `ReportInputError`/`ReportBusyError` (Task 1), รูป `proposal` (Task 3)
- Produces:
  - `reportService.list() -> Promise<ReportRow[]>` — ทุกสถานะ 50 แถวล่าสุด พร้อม `sheetTitle`, `subjectName`, `jobId`, ข้อความเดิมที่ถูกแจ้ง (`current` แบบเดียวกับ `takeReports`) และ `proposal`, `checkErrors`
  - `reportService.apply(id: string, opts: { addRule: boolean; ruleText?: string }) -> Promise<void>` — ต้องเป็น `PROPOSED`, verdict `wrong`, `checkErrors` ว่าง ไม่งั้น `ReportBusyError` (409); ทำใน `db.$transaction` เดียว: QUESTION → update แถวเดิม (`prompt`, `options`, `answer`, `explanation`, `rubric`, `points`, `sourceRefs`) + `QuestionSet.version` +1; GUIDE/CHEATSHEET → ใช้ `edits` กับ `guideMd`/`cheatsheetMd` *ปัจจุบัน* (ตัวไหนไม่เจอพอดี 1 ครั้ง → โยน `ReportBusyError("เนื้อหาเปลี่ยนไปแล้ว กดตรวจใหม่")`, ไม่แก้อะไร); ANSWER_KEY → แทนรายการ `exerciseId` นั้นใน `answerKey.answers`; SheetGuide.version +1 → รายงาน `FIXED` + `resolvedAt`; ถ้า `addRule` สร้าง `FactoryRequest { kind: ADD_RULE, jobId: sheet.jobId, part: rule.role, note: ruleText ?? rule.text }` (ผ่านกติกากฎใน Global Constraints ไม่งั้น `ReportInputError`)
  - `reportService.reject(id) -> Promise<void>` — สถานะใดก็ได้ที่ยังไม่จบ → `REJECTED` + `resolvedAt`
  - `reportService.recheck(id, note?: string) -> Promise<void>` — `PROPOSED` เท่านั้น → `OPEN`, เก็บ `note`, ล้าง `proposal`/`checkErrors`
  - route ทั้ง 3: `assertAdmin`, body zod (`apply`: `{ addRule: boolean, ruleText?: string(≤200) }`, `recheck`: `{ note?: string(≤500) }`)

- [ ] **Step 1: เขียนเทสที่ fail:**
  - `apply QUESTION updates the same row and bumps set version` (มี `Attempt` + `AttemptAnswer` ของข้อนั้นก่อน → หลัง apply `questionId` เดิม, `AttemptAnswer` ยังอยู่, `version` +1, `prompt` ใหม่)
  - `apply GUIDE edits current markdown and bumps sheet version`
  - `apply refuses when edit text no longer matches and changes nothing` (แก้ `guideMd` ก่อน apply → `ReportBusyError`, `guideMd` เท่าเดิม, รายงานยัง `PROPOSED`)
  - `apply ANSWER_KEY replaces only that exercise`
  - `apply refuses proposal with checkErrors or verdict not_wrong`
  - `apply with addRule queues ADD_RULE with edited text`; `apply rejects multi-line rule text`
  - `recheck clears proposal and keeps note`; `reject closes any unfinished report`
- [ ] **Step 2: รัน** → FAIL
- [ ] **Step 3: เขียนโค้ด** (ฟังก์ชันใช้ `edits` ฝั่ง TS ต้องมีกติกาเดียวกับ `reports.apply_edits` ของ Python)
- [ ] **Step 4: รัน** `npx vitest run` → PASS ทั้งหมด
- [ ] **Step 5: Commit** `feat(factory): approve, reject or recheck a report proposal`

### Task 6: หน้า `/factory` — ส่วน "แจ้งข้อผิด" และ "กฎ"

**Files:**
- Create: `src/components/factory/report-list.tsx`, `src/components/factory/rules-panel.tsx`, `src/app/api/factory/rules/route.ts`
- Modify: `src/app/factory/page.tsx`, `src/server/factory/factory-service.ts` (`getHeartbeat` คืน `rules`; `requestRule(kind: "ADD_RULE"|"REMOVE_RULE", role: string, text: string)`)
- Test: `tests/factory-service.test.ts`

**Interfaces:**
- Consumes: `reportService.list/apply/reject/recheck` + routes (Task 5), `FactoryHeartbeat.rules` (Task 4)
- Produces: `POST /api/factory/rules` body `{ kind: "ADD_RULE"|"REMOVE_RULE", role, text }` → สร้าง `FactoryRequest` (`jobId: null`); กฎเพิ่ม/ลบที่ยังค้างโชว์ว่า `รอ Mac`
- UI ส่วน "แจ้งข้อผิด (n)" (n = ยังไม่จบ) อยู่ใต้ "ร่างรออนุมัติ": แต่ละแถวแสดงแผ่น/วิชา, คำแจ้ง, สถานะไทย (`รอโรงงาน`/`กำลังตรวจ`/`รออนุมัติ`/`แก้แล้ว`/`ปัดตก`); เมื่อ `PROPOSED`: คำตัดสิน + `reasonTh`, ก่อน/หลัง (ข้อ: โจทย์ ตัวเลือก เฉลย คำอธิบาย ด้วย `KatexText`; สรุป/ชีท: แต่ละ `find` → `replace`), `checkErrors` สีแดง, กล่องแก้ข้อความกฎ + ติ๊ก "เพิ่มเป็นกฎของบทบาท <role>" (ติ๊กไว้เป็นค่าเริ่มต้น), ปุ่ม `อนุมัติการแก้` (ปิดเมื่อมี `checkErrors` หรือ `not_wrong`), `ตรวจใหม่` (ช่องหมายเหตุ), `ปัดตก`
- UI ส่วน "กฎ": กฎที่เรียนรู้ต่อบทบาทจาก heartbeat, ปุ่มลบต่อบรรทัด, ฟอร์มเพิ่มกฎ (เลือกบทบาท + ข้อความ)

- [ ] **Step 1: เขียนเทสที่ fail** `requestRule queues request without a job` และ `requestRule rejects invalid text` (กติกากฎ) ใน `tests/factory-service.test.ts`
- [ ] **Step 2: รัน** → FAIL
- [ ] **Step 3: เขียน service + route + คอมโพเนนต์**
- [ ] **Step 4: รัน** `npx vitest run` + `npx tsc --noEmit -p .` + eslint ไฟล์ที่แตะ + `npm run build` → ผ่าน
- [ ] **Step 5: ลองในเบราว์เซอร์ (dev)**: สร้างรายงาน PROPOSED ด้วยมือใน DB เครื่อง 3 แบบ (ข้อ/สรุป/มี checkErrors) → ดูก่อน/หลัง, ปุ่มอนุมัติปิดเมื่อมี error, อนุมัติแล้วหน้า `/sheets/[id]` เปลี่ยนตาม และป้ายหาย; จอกว้าง 390px ไม่ล้น
- [ ] **Step 6: Commit** `feat(factory): reports and rules on the factory page`

### Task 7: ลองจริงกับ agy + คู่มือ + ตรวจทั้งระบบ

**Files:**
- Modify: `factory/README.md` (หัวข้อ "แจ้งข้อผิด" และ "กฎ"), `factory/install-launchd.sh` (คัดลอก `rules/review.md` ด้วย — ลูปเดิมคัดลอก `*.md` อยู่แล้ว ให้ตรวจว่าครอบคลุม)

- [ ] **Step 1: ลองจริงบน DB ในเครื่อง** (รันตามวิธีใน Global Constraints — ห้าม `run.sh`): ผลิตงาน Future Tenses ใหม่ใน `FACTORY_HOME` ชั่วคราว (หรือใช้แถวที่มีอยู่แล้วใน DB เครื่อง) แก้เฉลยข้อ 1 ในเครื่องให้ผิดโดยตั้งใจ → แจ้งข้อนั้น → `bash factory/run.sh` → ได้ `PROPOSED` verdict `wrong`, แก้กลับเป็นเฉลยถูก, มีกฎ 1 บรรทัด; แจ้งข้อที่ถูกอยู่แล้ว → `not_wrong`; แจ้งสรุป 1 จุดพร้อมข้อความที่ยกมา → `edits` ใช้ได้. บันทึกเวลาและ % โควตาที่ใช้
- [ ] **Step 2: อนุมัติในหน้า `/factory`** → ข้อเปลี่ยน, รอบถัดไปของ tick เพิ่มกฎลง `กฎ/questions.md` ใต้ `## Learned rules`, หน้า "กฎ" โชว์กฎนั้น; ลบกฎจากหน้าเว็บ → หายจากไฟล์
- [ ] **Step 3: รันทุกอย่าง** `npm test`, `factory/.venv/bin/pytest factory/tests -q`, `npx tsc --noEmit -p .`, `npm run lint` (error เดิม 2 ข้อใน `flashcard-deck.tsx` ยอมรับได้), `npm run build` → ผ่าน
- [ ] **Step 4: Commit** `docs(factory): error reports and rules guide + first real review`
- [ ] **Step 5: ขึ้น prod (ต้องได้ OK จากหมิงก่อน)**: `npx prisma migrate deploy` กับ Neon (host ไม่มี `-pooler`) → `prisma migrate status` = up to date → merge main + push → รอ Vercel deploy สำเร็จ → หน้าแรก/หน้าวิชา/ผลสอบ = 200, `/factory` ไม่ล็อกอินเห็นแค่ช่องรหัส → `bash factory/install-launchd.sh` ติดตั้งกลับ → heartbeat บน prod อัปเดตภายใน 3 นาที และมี `rules`
