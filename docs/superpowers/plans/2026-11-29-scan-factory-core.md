# โรงงานผลิตสื่อจากสแกน — แผนที่ 1: แกนหลัก (Core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ใส่รูปสแกนลง `~/โรงงาน/รับเข้า/<วิชา>-<ชื่อแผ่น>/` → Mac ผลิต PDF + สรุป + ชีท 1 หน้า + เฉลยแบบฝึกในชีท + ชุดข้อสอบ ด้วย agy → ตรวจด้วย Python → ขึ้นเว็บเป็นร่าง → หมิงอนุมัติทีละส่วนในหน้า `/factory`

**Architecture:** Python package `factory/fab` (ในรีโป) รันทุก 180 วินาทีด้วย launchd: หยิบโฟลเดอร์ที่นิ่งแล้ว, เรียก `agy -p` ทีละบทบาทพร้อม JSON schema, ตรวจผลด้วยฟังก์ชัน Python ล้วน, แก้ไม่เกิน 3 รอบ. คุยกับ Neon ผ่าน `factory/bridge.ts` (tsx + Prisma client เดิม) แบบ JSON stdin/stdout. เว็บ Next.js เพิ่ม model ใหม่ + API แอดมิน + หน้า `/factory`, `/factory/jobs/[id]`, `/sheets/[id]`, `/sheets/[id]/cheatsheet`

**Tech Stack:** Python 3.9 (venv: img2pdf, pillow, pillow-heif, pypdf, sympy, jsonschema, pytest), agy CLI, Next.js 16 (อ่าน `node_modules/next/dist/docs` ก่อนเขียนโค้ดเว็บ), Prisma/PostgreSQL, zod, KaTeX, Vitest, launchd

**Spec:** `docs/superpowers/specs/2026-11-29-scan-factory-design.md`

**แผนถัดไป (แยกไฟล์ภายหลัง):** แผนที่ 2 = แจ้งข้อผิด + กฎกันพลาด, แผนที่ 3 = ฝึกจุดอ่อน + ข้อสอบจำลองจับเวลา. แผนนี้ต้องใช้งานได้ครบด้วยตัวเองก่อน

## Global Constraints

- ห้ามใช้โควตา Claude ในการผลิต: โมเดลของ agy ใช้เฉพาะกลุ่ม Gemini (`gemini-4-hydrogen-*`, `gemini-3.8-flash-*`) — ห้าม `claude-*`, `gpt-*`
- โมเดลตั้งต้น (`fab/config.py: MODELS`): `read`=`gemini-4-hydrogen-high`, `guide`=`gemini-4-hydrogen-medium`, `cheatsheet`=`gemini-4-hydrogen-medium`, `questions`=`gemini-4-hydrogen-high`, `answer_key`=`gemini-4-hydrogen-high`, `fix`=`gemini-4-hydrogen-medium`; "ลองใหม่โมเดลใหญ่" = `gemini-4-hydrogen-xhigh` ทุกบทบาท
- ค่าคงที่: `SETTLE_SECONDS=120`, `TICK_SECONDS=180`, `MAX_FIX_ROUNDS=3`, `QUOTA_MIN_FRACTION=0.15` (ทั้ง 5h และ weekly ของกลุ่ม "Gemini Models"), `CHEATSHEET_MAX_CHARS=2500`, ชุดข้อสอบ = MCQ 10 + SHORT 6 + WRITTEN 4 + sheet-style 4 = 24 ข้อ (sheet-style เป็น type ใดก็ได้ แต่ต้องมี `patternOf`)
- `FACTORY_HOME` = env หรือ `~/โรงงาน`; โฟลเดอร์ย่อย `รับเข้า/ PDF/ งาน/ เสร็จแล้ว/ กฎ/` + `subjects.json`; ชื่อโฟลเดอร์งาน `<วิชา>-<บท>[-<แผ่น>]` — ไฟล์สแกน/PDF/งาน **ห้ามอยู่ในรีโป** และห้ามส่งขึ้นเว็บ
- ชื่อไฟล์/โฟลเดอร์ภาษาไทยต้อง `unicodedata.normalize("NFC", …)` ก่อนเทียบเสมอ
- คำสั่ง/กฎของ agy เขียนภาษาอังกฤษ; ผลลัพธ์ภาษาไทย ยกเว้นวิชาที่ `subjects.json` ตั้ง `"questionLanguage": "en"` (โจทย์/ตัวเลือกอังกฤษ คำอธิบายไทย)
- ทุกรายการที่ผลิตต้องอ้าง id ใน content map (`c1, c2…` เนื้อหา, `e1, e2…` แบบฝึกในชีท) — อ้าง id ที่ไม่มี = นอกขอบเขต = ตก
- ทุกส่วนที่ผลิตเข้า DB เป็น DRAFT; คนที่ไม่ใช่แอดมินต้องไม่เห็นส่วนที่ยังเป็น DRAFT เลย
- Prisma migration ใหม่ต้อง `npm run db:deploy` บน Neon prod **ก่อน** push main (Vercel deploy อัตโนมัติ) และ push ต้องได้ OK จากหมิงก่อน
- ห้ามแตะ seed เดิม (`auto-seed-*.ts`, `StudyGuide` ต่อวิชา, หน้า `/study-guide/[code]`)
- ข้อความ UI ภาษาไทย, ทุก API ใหม่ผ่าน `assertAdmin(request)` จาก `src/server/api-helpers.ts`

## Review Focus

1. **Mac หลับ/agy ถูกฆ่ากลางขั้น** → tick ถัดไปทำต่อจากขั้นที่ค้าง (อ่าน `state.json`) ไม่สร้างงานหรือร่างซ้ำ (`FactoryJob.folderKey` unique, `push-draft` upsert ตาม jobId) — เทสใน Task 5 และ Task 4
2. **agy ล้มเพราะโครงสร้างพื้นฐาน** (timeout, โควตาหมด, ตอบไม่ใช่ JSON) → ไม่นับเป็นรอบแก้, งานกลับเป็น QUEUED รอ tick ถัดไป — เทสใน Task 5
3. **คนทั่วไปเปิด `/sheets/[id]` ที่ยังเป็นร่างทั้งหมด** → 404; เปิดได้แต่เห็นเฉพาะส่วนที่ PUBLISHED — เทสใน Task 8
4. **seed คณิตลบ Topic ที่ซ้ำ** ขณะที่ SheetGuide ชี้อยู่ → SheetGuide ยังอยู่ (topic เป็น null) และยังโชว์ในหน้าวิชา — เทสใน Task 4
5. **AirDrop รูป HEIC จากไอโฟน / ยังส่งไม่ครบ** → HEIC แปลงเป็น PDF ได้; โฟลเดอร์ที่มีไฟล์แก้ไขภายใน 120 วินาทีไม่ถูกหยิบ; ไฟล์ซ่อน (`.DS_Store`, `._*`) ไม่นับ — เทสใน Task 2

---

### Task 1: ตั้ง Python + พิสูจน์ agy + ตัวห่อ `run_agy`

**Files:**
- Create: `factory/requirements.txt`, `factory/pytest.ini`, `factory/fab/__init__.py`, `factory/fab/config.py`, `factory/fab/agy.py`, `factory/tests/test_agy.py`, `factory/tests/fixtures/fake_agy.py`, `factory/tests/fixtures/agy_output_sample.json`
- Modify: `.gitignore` (เพิ่ม `factory/.venv/`, `factory/**/__pycache__/`)

**Interfaces:**
- Produces: `config.MODELS: dict[str,str]`, `config.BIG_MODEL`, ค่าคงที่ใน Global Constraints, `config.factory_home() -> Path`; `agy.run_agy(role: str, prompt: str, schema: dict, attachments: list[Path], workdir: Path, model: str) -> dict`; `agy.AgyInfraError(Exception)` (timeout/exit≠0/ไม่ใช่ JSON/ไม่ตรง schema); env `FAB_AGY_BIN` override path ของ agy (ใช้ในเทส)

- [ ] **Step 1: สร้าง venv** `python3 -m venv factory/.venv && factory/.venv/bin/pip install -r factory/requirements.txt` → ติดตั้งผ่าน
- [ ] **Step 2: Spike agy จริง (ใช้โควตา Gemini นิดเดียว)** — ทำรูปทดสอบจาก `public/seed/worksheet-future-tense.pdf` หน้า 1 (แปลงเป็น PNG ใน `/tmp` ด้วย `sips` หรือ pypdf) แล้วรัน:
  `agy -p "Read the image at <path>. Return its first heading." --json-schema '{"type":"object","properties":{"heading":{"type":"string"}},"required":["heading"]}' --output-format json --model gemini-4-hydrogen-medium --add-dir /tmp/<dir> --print-timeout 300s --dangerously-skip-permissions --disable-slash-commands`
  บันทึก stdout จริงลง `agy_output_sample.json`. ถ้า agy อ่านรูปผ่าน path ไม่ได้: ลองแนบ PDF; ถ้ายังไม่ได้ ให้หยุดแล้วรายงาน (ทั้งแผนพึ่งข้อนี้)
- [ ] **Step 3: เขียนเทสที่ fail** ใน `test_agy.py` (ใช้ `fake_agy.py` ที่พิมพ์ JSON ตาม env `FAKE_AGY_MODE`):
  - `test_returns_structured_result` → dict ตรงกับที่ fake ส่ง
  - `test_passes_model_schema_and_add_dir` → fake บันทึก argv; มี `--model <m>`, `--json-schema <file>`, `--add-dir <workdir>`, `--print-timeout`
  - `test_nonzero_exit_raises_infra_error`, `test_non_json_raises_infra_error`, `test_schema_mismatch_raises_infra_error`
  - `test_rejects_non_gemini_model` → `ValueError` ถ้า model ไม่ขึ้นต้นด้วย `gemini-`
- [ ] **Step 4: รัน** `factory/.venv/bin/pytest factory/tests/test_agy.py` → FAIL
- [ ] **Step 5: เขียน `run_agy`** — เขียน schema ลง `workdir/schema-<role>.json`, prompt บอก path ของไฟล์แนบ, ดึงผลลัพธ์ตามรูปแบบที่เห็นใน Step 2, ตรวจด้วย `jsonschema.validate`, timeout 900 วินาที (`subprocess.run(timeout=…)`)
- [ ] **Step 6: รัน** เทสเดิม → PASS
- [ ] **Step 7: Commit** `feat(factory): python env + agy wrapper`

### Task 2: ทางเข้า + รวม PDF

**Files:**
- Create: `factory/fab/inbox.py`, `factory/fab/pdf.py`, `factory/subjects.example.json`, `factory/tests/test_inbox.py`, `factory/tests/test_pdf.py`

**Interfaces:**
- Produces: `inbox.SubjectConfig(code: str, label: str, questionLanguage: str)`; `inbox.load_subjects(path: Path) -> dict[str, SubjectConfig]` (key = ชื่อวิชาในชื่อโฟลเดอร์, NFC); `inbox.parse_folder(name: str) -> tuple[str, str, str]` → (วิชา, บท, ชื่อแผ่น): วิชา = ก่อน `-` ตัวแรก, ชื่อแผ่น = ส่วนที่เหลือทั้งหมด, บท = ชื่อแผ่นก่อน `-` ถัดไป (ไม่มีก็ใช้ทั้งชื่อแผ่น); ไม่มี `-` → `ValueError("ชื่อโฟลเดอร์ต้องเป็น <วิชา>-<บท>[-<แผ่น>]")`; `inbox.folder_key(folder: Path) -> str` = `f"{NFC ชื่อโฟลเดอร์}@{int(st_birthtime)}"` (ชื่อเดิมที่ส่งมาใหม่ภายหลัง = งานใหม่); `inbox.list_scans(folder: Path) -> list[Path]` (jpg/jpeg/png/heic/pdf, ไม่สนตัวพิมพ์, ข้าม `.*`, เรียงตามชื่อ); `inbox.ready_folders(inbox: Path, now: float) -> list[Path]` (มีสแกน ≥1 และ mtime ล่าสุดของโฟลเดอร์+ไฟล์ ≤ now-120); `pdf.merge_to_pdf(files: list[Path], out: Path) -> int` คืนจำนวนหน้า
- `subjects.example.json`: `{"คณิต": {"code":"ค31201","label":"คณิตศาสตร์เพิ่มเติม","questionLanguage":"th"}, "อังกฤษ": {"code":"อ31101","label":"ภาษาอังกฤษ","questionLanguage":"en"}}`

- [ ] **Step 1: เขียนเทสที่ fail:** `test_parse_folder` (`"คณิต-ฟังก์ชัน-ใบงาน2"` → `("คณิต","ฟังก์ชัน","ฟังก์ชัน-ใบงาน2")`, `"คณิต-ฟังก์ชัน"` → `("คณิต","ฟังก์ชัน","ฟังก์ชัน")`), `test_folder_key_differs_for_recreated_folder`, `test_parse_folder_nfc` (ชื่อ NFD เทียบได้), `test_list_scans_skips_hidden` (`.DS_Store`, `._a.jpg` ไม่นับ, `A.HEIC` นับ), `test_ready_folders_waits_120s` (ไฟล์ mtime = now-60 ไม่พร้อม, now-121 พร้อม, โฟลเดอร์ว่างไม่พร้อม), `test_merge_heic_png_pdf` (fixture HEIC สร้างด้วย pillow-heif + PNG + PDF 2 หน้า → 4 หน้า)
- [ ] **Step 2: รัน** → FAIL
- [ ] **Step 3: เขียนโค้ด** (HEIC เปิดผ่าน `pillow_heif.register_heif_opener()` แล้วแปลงเป็น JPEG ก่อน img2pdf; ไฟล์ PDF ต่อด้วย pypdf)
- [ ] **Step 4: รัน** → PASS
- [ ] **Step 5: Commit** `feat(factory): inbox detection and pdf merge`

### Task 3: JSON schema ของแต่ละบทบาท + ตัวตรวจ (0 โทเค็น)

**Files:**
- Create: `factory/fab/schemas.py`, `factory/fab/checks.py`, `factory/tests/test_checks.py`

**Interfaces:**
- Produces schemas (dict, ใช้กับ `run_agy`):
  - `CONTENT_MAP`: `{title, items:[{id:"c\d+", kind: definition|formula|technique|example|fact|pitfall, text, page:int, essential:bool}], exercises:[{id:"e\d+", page:int, prompt, kind: mcq|short|written|other}]}`
  - `GUIDE`: `{sections:[{heading, bodyMd, refs:[id]}]}` (สอนใหม่จากศูนย์, ตัวอย่างทีละขั้น, จุดหลอก)
  - `CHEATSHEET`: `{sections:[{heading, lines:[{text, refs:[id]}]}]}`
  - `QUESTIONS`: `{questions:[{type: MCQ|SHORT_ANSWER|WRITTEN, prompt, options?:[{key,text}], answer (ตรง `questionAnswerSchema` ใน `src/lib/validation.ts`), explanation, rubric?, refs:[id], patternOf?: "e\d+", check?:{expr, expected}}]}`
  - `ANSWER_KEY`: `{answers:[{exerciseId, answer, steps:[str], check?:{expr, expected}}]}`
- Produces checks (คืน `list[str]` ข้อความไทย, ว่าง = ผ่าน): `check_content_map(cm)`, `check_guide(g, cm)`, `check_cheatsheet(cs, cm)`, `check_questions(qs, cm)`, `check_answer_key(ak, cm)`, `check_math(expr: str, expected: str) -> str | None`; helpers `guide_to_markdown(g) -> str`, `cheatsheet_to_markdown(cs) -> str`

- [ ] **Step 1: เขียนเทสที่ fail** (fixture content map เล็ก: c1 นิยาม essential, c2 สูตร essential, c3 ตัวอย่าง, e1 แบบฝึก):
  - `test_content_map_ids_unique_and_wellformed` (id ซ้ำ/ผิดรูป → error)
  - `test_guide_must_cover_every_item` (ไม่มีส่วนไหนอ้าง c3 → error ที่มี `"c3"`)
  - `test_unknown_ref_is_out_of_scope` (ref `c9` → error มีคำว่า `"นอกขอบเขต"`) ใช้กับทุกตัวตรวจ
  - `test_cheatsheet_covers_essential_definitions_formulas_techniques` และ `test_cheatsheet_max_2500_chars` (นับจาก `cheatsheet_to_markdown`)
  - `test_questions_mix_is_10_6_4_plus_4_sheet_style` (นับตาม type ที่ไม่มี `patternOf` = 10/6/4, มี `patternOf` = 4)
  - `test_mcq_exactly_4_options_keys_ABCD_unique_text_one_correct`
  - `test_mcq_answer_spread` (ตัวอักษรเดียวเป็นเฉลย > 40% ของ MCQ → error)
  - `test_pattern_of_must_be_known_exercise`
  - `test_check_math` (expr ไม่มีตัวแปร: `check_math("(3+5)/2","4") is None`, `check_math("sqrt(8)","2*sqrt(2)") is None`, `check_math("1/3","0.33")` → error)
  - `test_answer_key_answers_every_exercise_once`
- [ ] **Step 2: รัน** → FAIL
- [ ] **Step 3: เขียนโค้ด** (`check_math` = `sympy.simplify(sympify(expr) - sympify(expected)) == 0`, sympify ล้ม → error ไม่ใช่ exception)
- [ ] **Step 4: รัน** → PASS
- [ ] **Step 5: Commit** `feat(factory): role schemas and zero-token checks`

### Task 4: ฐานข้อมูล + bridge (Mac ↔ Neon)

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_scan_factory/migration.sql` (ด้วย `npm run db:migrate -- --name scan_factory` บน DB local `npm run dev:db`), `src/server/factory/bridge-core.ts`, `factory/bridge.ts`, `tests/factory-bridge.test.ts`

**Interfaces:**
- Prisma (ชื่อ map เป็น snake_case ตามแบบเดิม):
  - `enum FactoryJobStatus { QUEUED RUNNING NEEDS_HUMAN DRAFT_READY PUBLISHED FAILED DISCARDED }`
  - `model FactoryJob { id cuid, folderKey String @unique, folderName String, subjectId, topicId String?, sheetTitle String, status FactoryJobStatus @default(QUEUED), stage String?, fixRound Int @default(0), errors Json?, log Json @default("[]"), bigModel Boolean @default(false), createdAt, updatedAt, sheet SheetGuide? }`
  - `model SheetGuide { id cuid, jobId String @unique, subjectId, topicId String? (onDelete: SetNull), title String, contentMap Json, guideMd String, cheatsheetMd String, answerKey Json, guideStatus/cheatsheetStatus/answerKeyStatus ContentStatus @default(DRAFT), questionSetId String? @unique, version Int @default(1), createdAt, updatedAt }`
  - `enum FactoryRequestKind { RETRY DISCARD REJECT_PART }`, `enum FactoryRequestStatus { PENDING DONE }`
  - `model FactoryRequest { id cuid, kind, jobId, part String?, note String?, useBigModel Boolean @default(false), status @default(PENDING), createdAt, handledAt DateTime? }`
  - `model FactoryHeartbeat { id String @id @default("mac"), lastSeen DateTime, quota Json?, currentJobId String? }`
  - `Question.sourceRefs Json?`
- `bridge-core.ts` (export ทุกตัว, รับ `db` เป็นพารามิเตอร์เพื่อเทส):
  - `heartbeat(db, {quota, currentJobId})`
  - `startJob(db, {folderKey, folderName, subjectCode, chapter, sheetTitle}) -> {jobId, status}` — upsert ตาม folderKey; หา/สร้าง Topic ที่ `title.th === chapter` ใต้วิชา (status PUBLISHED) — แผ่นที่บทเดียวกันอยู่ใต้ Topic เดียวกัน แต่ SheetGuide แยกกัน; วิชาไม่เจอ → throw `"ไม่รู้จักวิชา <code>"`
  - `updateJob(db, {jobId, status?, stage?, fixRound?, errors?, appendLog?})`
  - `validateDraft(draft) -> string[]` — zod `createQuestionSchema` ทุกข้อ + `katex.renderToString(..., {throwOnError:true, strict:"error"})` ทุกสูตร `$…$` ใน guideMd/cheatsheetMd/prompt/options/explanation/answerKey
  - `pushDraft(db, draft) -> {sheetId, questionSetId}` — upsert SheetGuide ตาม jobId, QuestionSet `status: DRAFT`, `metadata.factoryJobId`, title `{th: sheetTitle}`, recommendedMinutes 40; ถ้ามีอยู่แล้ว: ลบ Question ของชุดแล้วสร้างใหม่ (ชุดยังไม่ PUBLISHED จึงไม่มี attempt), `version+1`; ตั้ง job `DRAFT_READY`. **ห้าม** pushDraft ทับส่วนที่ PUBLISHED แล้ว (ส่วนนั้นคงเดิม)
  - `takeRequests(db) -> FactoryRequest[]` (PENDING เก่าสุดก่อน), `finishRequest(db, id)`
- `factory/bridge.ts`: `npx tsx factory/bridge.ts <cmd>` อ่าน JSON จาก stdin, พิมพ์ `{"ok":true,"data":…}` หรือ `{"ok":false,"error":"…"}`; cmd = `heartbeat | start-job | update-job | validate-draft | push-draft | take-requests | finish-request`

- [ ] **Step 1: แก้ schema + สร้าง migration บน DB local** → `npx prisma validate` ผ่าน, migration มีแค่ CREATE/ALTER ADD (ไม่มี DROP)
- [ ] **Step 2: เขียนเทสที่ fail** (`tests/factory-bridge.test.ts`, skip เมื่อ DB ไม่พร้อม แบบ `integration-api.test.ts`; `validateDraft` เป็นเทสธรรมดาไม่ต้องมี DB):
  - `validateDraft rejects broken latex` (`$\\frac{1}{$` → error มีตำแหน่ง field)
  - `validateDraft rejects MCQ with 3 options`
  - `startJob is idempotent per folderKey` (เรียก 2 ครั้ง → jobId เดียว, FactoryJob 1 แถว), `same folderName with new folderKey creates a second job under the same topic`
  - `startJob reuses topic whose Thai title equals chapter`
  - `pushDraft twice keeps one SheetGuide and one QuestionSet, version 2`
  - `pushDraft does not overwrite a PUBLISHED guide`
  - `deleting topic keeps SheetGuide with topicId null` (จำลองสิ่งที่ `auto-seed-math.ts` ทำ)
- [ ] **Step 3: รัน** `npx vitest run tests/factory-bridge.test.ts` → FAIL
- [ ] **Step 4: เขียน `bridge-core.ts` + `factory/bridge.ts`**
- [ ] **Step 5: รัน** → PASS; `npm run lint` ไม่มี error ใหม่
- [ ] **Step 6: Commit** `feat(factory): db models and mac bridge`

### Task 5: สายพาน (pipeline) + กฎของแต่ละบทบาท

**Files:**
- Create: `factory/fab/bridge.py`, `factory/fab/prompts.py`, `factory/fab/pipeline.py`, `factory/rules/{read,guide,cheatsheet,questions,answer_key,fix}.md` (ภาษาอังกฤษ — คัดลอกไป `FACTORY_HOME/กฎ/` ตอนติดตั้งถ้ายังไม่มี และใช้ไฟล์ใน `FACTORY_HOME/กฎ/` เป็นหลัก), `factory/tests/test_pipeline.py`

**Interfaces:**
- Consumes: `run_agy`, `AgyInfraError` (Task 1); `parse_folder`, `list_scans`, `merge_to_pdf`, `SubjectConfig` (Task 2); schemas + checks (Task 3); bridge commands (Task 4)
- Produces: `bridge.call(cmd: str, payload: dict) -> dict` (ล้ม → `BridgeError`); `prompts.build(role: str, ctx: dict, fix_errors: list[str] | None, note: str | None) -> str` (ใส่เฉพาะ `กฎ/<role>.md` ของบทบาทนั้น); `pipeline.run_job(folder: Path, subject: SubjectConfig, big_model: bool = False, redo_part: str | None = None, note: str | None = None) -> str` คืนสถานะสุดท้าย (`DRAFT_READY | NEEDS_HUMAN | QUEUED`)
- ลำดับขั้น + สถานะใน `งาน/<jobId>/state.json` (`{"done": ["pdf", …], "outputs": {...}}`): `pdf → read → guide → cheatsheet → questions → answer_key → validate → push`. แต่ละขั้น AI: เรียก agy → ตรวจ → ไม่ผ่านส่ง error กลับให้บทบาทเดิมแก้ (prompt ใส่ผลเดิม + รายการ error) สูงสุด 3 รอบ → ยังตก = `NEEDS_HUMAN` + `errors`. `validate` (bridge `validate-draft`) ตก → ส่ง error กลับไปที่บทบาทเจ้าของ field แล้ววนตรวจใหม่ (นับรวมใน 3 รอบ). `pdf` เขียน `PDF/<label>/<ชื่อแผ่น>.pdf` (`label` จาก subjects.json). `redo_part` (`guide|cheatsheet|questions|answer_key`) = ลบออกจาก `done` แล้วทำเฉพาะขั้นนั้น + validate + push พร้อมใส่ `note` ใน prompt
- `AgyInfraError` / `BridgeError` → บันทึก log, ตั้งสถานะ `QUEUED`, ไม่นับรอบแก้, หยุดงานนี้ใน tick นี้

- [ ] **Step 1: เขียนกฎตั้งต้น 6 ไฟล์** — แต่ละไฟล์ ≤ 60 บรรทัด, ภาษาอังกฤษ, สั่ง output ไทย; `read.md` ห้ามคัดลอกชื่อ/เลขที่/ข้อมูลส่วนตัวนักเรียน; `guide.md` = สอนใหม่จากศูนย์ + ตัวอย่างทีละขั้น + pitfalls + ทุก section มี refs; `questions.md` = โจทย์ใหม่ ใช้แค่เนื้อหา/วิธีใน content map, sheet-style = รูปแบบเดียวกับแบบฝึก `eN` แต่เปลี่ยนค่า, ข้อคำนวณต้องมี `check`; `answer_key.md` = เฉลยแบบฝึกในชีทครบทุกข้อพร้อม steps
- [ ] **Step 2: เขียนเทสที่ fail** (ใช้ `FAB_AGY_BIN=fake_agy.py` ที่อ่าน fixture ตาม role จาก env dir, และ monkeypatch `bridge.call`):
  - `test_happy_path_reaches_draft_ready` (เรียก push-draft 1 ครั้ง, มีไฟล์ PDF)
  - `test_failing_check_retries_then_needs_human` (fixture questions ตกตลอด → agy ถูกเรียก 1+3 ครั้งสำหรับ questions, สถานะ `NEEDS_HUMAN`, errors ไม่ว่าง)
  - `test_fix_prompt_contains_previous_errors`
  - `test_infra_error_requeues_without_counting_round` (`FAKE_AGY_MODE=timeout` → `QUEUED`, fixRound ไม่เพิ่ม)
  - `test_resume_skips_done_stages` (state.json มี `pdf,read,guide` → agy ไม่ถูกเรียกด้วย role read/guide)
  - `test_prompt_includes_only_own_role_rules`
  - `test_redo_part_runs_only_that_stage_with_note`
  - `test_big_model_uses_xhigh`
- [ ] **Step 3: รัน** → FAIL
- [ ] **Step 4: เขียนโค้ด**
- [ ] **Step 5: รัน** `factory/.venv/bin/pytest factory/tests` → PASS ทั้งหมด
- [ ] **Step 6: Commit** `feat(factory): production pipeline with fix loop and role rules`

### Task 6: tick + คำขอจากเว็บ + launchd

**Files:**
- Create: `factory/fab/main.py`, `factory/fab/quota.py`, `factory/run.sh`, `factory/install-launchd.sh`, `factory/com.ming.factory.plist.template`, `factory/tests/test_main.py`

**Interfaces:**
- Consumes: Task 2, 4, 5
- Produces: `quota.gemini_left() -> dict | None` อ่าน `~/ai-bridge/agy-quota.json` ถ้าอายุ < 10 นาที มิฉะนั้นรัน `agy -p "/usage" --output-format json`; หา group `"Gemini Models"` → `{"5h": float, "weekly": float}`; `quota.enough(q) -> bool` (None = True, ทั้งสองค่า ≥ 0.15); `main.tick(now: float) -> None`; รันด้วย `python -m fab.main`
- `tick` ทำตามลำดับ: ล็อก `FACTORY_HOME/.lock` (fcntl, ถือไม่ได้ = จบทันที) → heartbeat → `take-requests`: `RETRY` (bigModel ตาม `useBigModel`, `note` ส่งต่อ) / `DISCARD` (job `DISCARDED`, ย้ายโฟลเดอร์ไป `เสร็จแล้ว/ทิ้ง/`) / `REJECT_PART` (`run_job(redo_part=part, note=note)`) → `finish-request` → ถ้าโควตาพอ: งาน QUEUED ที่ค้าง (ทำต่อ) แล้วค่อย `ready_folders` ใหม่ **ทีละ 1 งานต่อ tick** → งาน DRAFT_READY ย้ายโฟลเดอร์ไป `เสร็จแล้ว/` → heartbeat อีกรอบ (`currentJobId: null`). วิชาไม่อยู่ใน subjects.json → start-job แบบ FAILED พร้อม error `"ไม่รู้จักวิชา <ชื่อ> — เพิ่มใน subjects.json"` แล้วไม่หยิบซ้ำจนกว่าจะเปลี่ยนชื่อโฟลเดอร์
- launchd: `StartInterval 180`, `RunAtLoad true`, log ไป `FACTORY_HOME/logs/`; `install-launchd.sh` สร้างโฟลเดอร์ใน FACTORY_HOME, คัดลอก `subjects.example.json`→`subjects.json` และ `rules/*`→`กฎ/` ถ้ายังไม่มี, เขียน plist ไป `~/Library/LaunchAgents/`, `launchctl bootstrap gui/$UID`

- [ ] **Step 1: เขียนเทสที่ fail:** `test_second_tick_exits_when_locked`, `test_low_quota_skips_new_jobs_but_handles_discard`, `test_one_job_per_tick`, `test_unknown_subject_marks_failed_once`, `test_reject_part_request_calls_redo`, `test_quota_parses_gemini_group` (ใช้ตัวอย่างโครงจาก `~/ai-bridge/agy-quota.json`: `[{"name":"Gemini Models","buckets":[{"window":"5h","remaining_fraction":1},{"window":"weekly","remaining_fraction":0.79}]}]`)
- [ ] **Step 2: รัน** → FAIL
- [ ] **Step 3: เขียนโค้ด + สคริปต์**
- [ ] **Step 4: รัน** pytest → PASS; `bash -n factory/*.sh` ผ่าน; `plutil -lint` กับ plist ที่ render แล้วผ่าน
- [ ] **Step 5: Commit** `feat(factory): scheduled tick, web requests, launchd installer`

### Task 7: API แอดมินของโรงงาน

**Files:**
- Create: `src/server/factory/factory-service.ts`, `src/app/api/factory/jobs/[id]/approve/route.ts`, `.../reject/route.ts`, `.../retry/route.ts`, `.../discard/route.ts`, `tests/factory-service.test.ts`

**Interfaces:**
- Produces (`factoryService`): `listJobs()` (ล่าสุดก่อน, รวม sheet + จำนวนข้อ + request PENDING), `getHeartbeat()` → `{online: boolean (lastSeen ≤ 10 นาที), lastSeen, quota}`, `getJobPreview(id)` (guide/cheatsheet/answerKey/questions พร้อมเฉลย + sourceRefs + contentMap), `approvePart(jobId, part: "guide"|"cheatsheet"|"answerKey"|"questions")` (questions → `QuestionSet.status = PUBLISHED`; ครบ 4 ส่วน → job `PUBLISHED`), `rejectPart(jobId, part, note?)` → FactoryRequest `REJECT_PART`, `retry(jobId, {useBigModel, note?})` → `RETRY` (เฉพาะ NEEDS_HUMAN/FAILED), `discard(jobId)` → `DISCARD` + ร่างที่ยังไม่ PUBLISHED เป็น ARCHIVED
- Route: POST, body ตรวจด้วย zod, `assertAdmin(request)`, ตอบด้วย `ok`/`fail`/`handleApiError`

- [ ] **Step 1: เขียนเทสที่ fail** (skip เมื่อไม่มี DB): `approve questions publishes the set`, `approving all four parts marks job PUBLISHED`, `reject creates REJECT_PART request with note`, `retry only allowed from NEEDS_HUMAN or FAILED` (DRAFT_READY → error), `discard archives unpublished parts only`, `heartbeat offline after 10 minutes`; และเทส route ว่าไม่มี cookie แอดมิน → 401/403 ตามที่ `assertAdmin` ทำ
- [ ] **Step 2: รัน** → FAIL
- [ ] **Step 3: เขียนโค้ด**
- [ ] **Step 4: รัน** → PASS
- [ ] **Step 5: Commit** `feat(factory): admin factory api`

### Task 8: หน้าเว็บ — `/factory`, ตัวอย่างร่าง, หน้าแผ่น, ชีท 1 หน้า, หน้าวิชา

**Files:**
- Create: `src/app/factory/page.tsx`, `src/app/factory/jobs/[id]/page.tsx`, `src/components/factory/{job-list,job-actions,part-review}.tsx`, `src/app/sheets/[id]/page.tsx`, `src/app/sheets/[id]/cheatsheet/page.tsx`, `src/components/sheets/answer-key.tsx`, `src/server/factory/sheet-service.ts`, `tests/sheet-visibility.test.ts`
- Modify: `src/app/subjects/[code]/page.tsx` (ส่วน "จากโรงงาน"), `src/components/site-header.tsx` (ลิงก์ "โรงงาน" เฉพาะแอดมิน — ถ้า header เป็น client ให้ส่ง prop จาก layout)

**Interfaces:**
- Consumes: `factoryService` (Task 7), `MarkdownLite`, `PrintGuideButton`, `KatexText`, การเช็กแอดมินแบบ `src/app/admin/page.tsx` (cookie `ADMIN_COOKIE` = `adminCookieValue()`)
- Produces: `sheetService.getForViewer(id, isAdmin) -> {title, subject, guideMd?, cheatsheetMd?, answerKey?, questionSetId?, draftParts: string[]} | null` (ไม่ใช่แอดมิน: ตัดส่วนที่ไม่ PUBLISHED; ไม่มีส่วนไหน PUBLISHED → null → `notFound()`); `sheetService.listForSubject(subjectId, isAdmin)`
- หน้าตา `/factory` ตาม sketch ในสเปก 5.6: แถบสถานะ Mac (ออนไลน์/ออฟไลน์ + เห็นล่าสุด + โควตา Gemini 5h/weekly), กลุ่ม กำลังผลิต (ขั้น + รอบแก้) / รอหมิงตัดสิน (errors + ปุ่ม "ลองใหม่ (โมเดลใหญ่)" มีช่องหมายเหตุ, "ทิ้ง") / ร่างรออนุมัติ (ลิงก์ "ดูตัวอย่าง") / ประวัติ. ไม่ใช่แอดมิน → `AdminLogin`. รีเฟรชอัตโนมัติทุก 30 วินาที
- `/factory/jobs/[id]`: 4 แท็บ สรุป / ชีท 1 หน้า / เฉลยแบบฝึก / ข้อสอบ (โชว์เฉลย + refs เป็นป้าย `c3 · หน้า 2`) แต่ละแท็บมีปุ่ม "อนุมัติ" และ "ไม่ผ่าน" (ช่องเหตุผล)
- `/sheets/[id]`: สรุป (MarkdownLite), ปุ่ม "ชีทสรุป 1 หน้า", ปุ่ม "ทำข้อสอบ" (ถ้าชุด PUBLISHED), ส่วน "เฉลยแบบฝึกในชีท" ซ่อนทุกข้อ กด "ดูเฉลย" ทีละข้อ (steps + answer ผ่าน KatexText); แอดมินเห็นป้าย "ร่าง" ที่ส่วนที่ยังไม่อนุมัติ
- `/sheets/[id]/cheatsheet`: จัดหน้า A4 หน้าเดียว (`@page { size: A4; margin: 10mm }`, ฟอนต์เล็กลง, 2 คอลัมน์) + PrintGuideButton
- หน้าวิชา: ถ้ามีแผ่นที่เห็นได้ ให้มีหัวข้อ "จากโรงงาน" รายการชื่อแผ่น → `/sheets/[id]`

- [ ] **Step 1: อ่าน** `node_modules/next/dist/docs` ส่วน App Router dynamic params / server components / notFound ของเวอร์ชันนี้
- [ ] **Step 2: เขียนเทสที่ fail** (`tests/sheet-visibility.test.ts`, skip เมื่อไม่มี DB): `non-admin gets null when every part is draft`, `non-admin sees only published parts`, `admin sees drafts with draftParts listed`, `listForSubject hides all-draft sheets from non-admin`
- [ ] **Step 3: รัน** → FAIL
- [ ] **Step 4: เขียน `sheet-service.ts`** → เทส PASS
- [ ] **Step 5: เขียนหน้า + คอมโพเนนต์**
- [ ] **Step 6: ตรวจด้วยตา** `npm run dev` + seed ร่างปลอม 1 งานผ่าน `factory/bridge.ts push-draft` → เปิด `/factory`, อนุมัติทีละส่วน, เปิด `/sheets/[id]` ในหน้าต่างไม่ล็อกอิน (เห็นเฉพาะที่อนุมัติ), สั่งพิมพ์ชีท 1 หน้าแล้วได้ 1 หน้าจริง, ความกว้าง 390px ไม่มี scroll แนวนอน
- [ ] **Step 7: รัน** `npm test` + `npm run lint` + `npm run build` → ผ่าน (ยกเว้น failure เดิมที่รู้อยู่แล้ว: `english-exam-seeder.test.ts` เมื่อ Postgres local ปิด, eslint 2 ข้อใน `flashcard-deck.tsx`)
- [ ] **Step 8: Commit** `feat(factory): factory dashboard, sheet pages, printable cheatsheet`

### Task 9: ลองจริงทั้งสาย + ส่งขึ้น prod

**Files:**
- Modify: `factory/README.md` (วิธีใช้ภาษาไทยสั้นๆ: ตั้งชื่อโฟลเดอร์, AirDrop, ดูหน้าโรงงาน, ติดตั้ง/ถอน launchd)

- [ ] **Step 1: ติดตั้ง** `bash factory/install-launchd.sh` บน Mac (ชี้ `DATABASE_URL` ของ DB local ก่อน)
- [ ] **Step 2: ลองจริง** วางสแกนจริง 1 ชุด (ขอจากหมิง หรือใช้ `public/seed/worksheet-future-tense.pdf` ใน `รับเข้า/อังกฤษ-Future Tenses ทดสอบ/`) → ภายใน ~2 tick งานเริ่ม → ถึง `DRAFT_READY` หรือ `NEEDS_HUMAN` พร้อมเหตุผลอ่านรู้เรื่อง; บันทึกเวลาและโควตา Gemini ที่ใช้ (อ่านจาก `agy -p "/usage"` ก่อน/หลัง) ลง README
- [ ] **Step 3: ตรวจเนื้อหาด้วยตา** ว่าไม่มีอะไรนอกชีท, ชีท 1 หน้าพิมพ์ได้หน้าเดียว, เฉลยถูก — ถ้าเจอปัญหา เพิ่มกฎใน `กฎ/<role>.md` แล้วสั่ง "ไม่ผ่าน" ให้ผลิตใหม่
- [ ] **Step 4: Commit** `docs(factory): usage guide and first real run`
- [ ] **Step 5: ขอ OK จากหมิง** → `npm run db:deploy` กับ Neon prod (DATABASE_URL ของ prod) → push main → เช็ก deployment ด้วย `gh api repos/MingDevv/Final-sa-maa-chik/deployments` → เปิด https://final-crms6.vercel.app/factory (ล็อกอินแอดมิน) ได้
- [ ] **Step 6: สลับ** `DATABASE_URL` ของโรงงานบน Mac เป็น prod แล้ว `launchctl kickstart` → heartbeat ขึ้นในหน้า `/factory` บน prod
