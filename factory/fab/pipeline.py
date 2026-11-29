"""Production line for one scan folder: pdf → read → guide → cheatsheet → questions → answer_key → validate → push."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Callable, List, Optional

from fab import agy, bridge, checks, prompts, schemas
from fab.config import JOBS_DIR, MAX_FIX_ROUNDS, PDF_DIR, factory_home, model_for
from fab.inbox import SubjectConfig, folder_key, list_scans, nfc, parse_folder
from fab.pdf import merge_to_pdf, readable_copies

AI_STAGES = ["read", "guide", "cheatsheet", "questions", "answer_key"]
STAGES = ["pdf"] + AI_STAGES + ["validate", "push"]
PART_TO_ROLE = {"guide": "guide", "cheatsheet": "cheatsheet", "questions": "questions",
                "answerKey": "answer_key", "answer_key": "answer_key"}
MAX_INFRA_FAILS = 3
VALIDATE_PREFIX = {"guideMd": "guide", "cheatsheetMd": "cheatsheet", "answerKey": "answer_key", "questions": "questions"}


class NeedsHuman(Exception):
    def __init__(self, role: str, errors: List[str]):
        super().__init__(role)
        self.role = role
        self.errors = errors


class Job:
    def __init__(self, job_id: str, folder: Path, subject: SubjectConfig, sheet_title: str,
                 big_model: bool, note: Optional[str]):
        self.id = job_id
        self.folder = folder
        self.subject = subject
        self.sheet_title = sheet_title
        self.big_model = big_model
        self.note = note
        self.dir = factory_home() / JOBS_DIR / job_id
        self.dir.mkdir(parents=True, exist_ok=True)
        self.state_path = self.dir / "state.json"
        self.state = {"done": [], "outputs": {}, "attachments": [], "folder": str(folder)}
        if self.state_path.exists():
            self.state.update(json.loads(self.state_path.read_text(encoding="utf-8")))
        self.state["folder"] = str(folder)

    def save(self):
        self.state_path.write_text(json.dumps(self.state, ensure_ascii=False, indent=1), encoding="utf-8")

    def done(self, stage: str):
        if stage not in self.state["done"]:
            self.state["done"].append(stage)
        self.save()

    def update(self, **fields):
        bridge.call("update-job", {"jobId": self.id, **fields})

    @property
    def cm(self):
        return self.state["outputs"].get("read")

    def ctx(self, previous=None) -> dict:
        return {
            "subject_label": self.subject.label,
            "sheet_title": self.sheet_title,
            "question_language": self.subject.questionLanguage,
            "content_map": self.cm,
            "previous": previous,
        }


CHECKS: dict = {
    "read": lambda out, cm: checks.check_content_map(out),
    "guide": checks.check_guide,
    "cheatsheet": checks.check_cheatsheet,
    "questions": checks.check_questions,
    "answer_key": checks.check_answer_key,
}


def _ask(job: Job, role: str, fix_errors=None, previous=None):
    attachments = [Path(p) for p in job.state["attachments"]] if role == "read" else []
    prompt = prompts.build(role, job.ctx(previous), fix_errors=fix_errors, note=job.note)
    return agy.run_agy(role, prompt, schemas.BY_ROLE[role], attachments, job.dir, model_for(role, job.big_model))


def _fix_loop(job: Job, role: str, out, errs: List[str], rounds_used: int = 0):
    check: Callable = CHECKS[role]
    rounds = rounds_used
    while errs and rounds < MAX_FIX_ROUNDS:
        rounds += 1
        job.update(fixRound=rounds, appendLog=f"{role}: ตรวจไม่ผ่าน {len(errs)} ข้อ → แก้รอบ {rounds}")
        out = _ask(job, role, fix_errors=errs, previous=out)
        errs = check(out, job.cm)
    if errs:
        raise NeedsHuman(role, errs)
    return out


def _run_ai_stage(job: Job, role: str):
    if role == "answer_key" and not (job.cm or {}).get("exercises"):
        out = {"answers": []}
    else:
        job.update(stage=role, appendLog=f"เริ่ม {role}")
        out = _ask(job, role)
        out = _fix_loop(job, role, out, CHECKS[role](out, job.cm))
    job.state["outputs"][role] = out
    job.done(role)


def _draft(job: Job) -> dict:
    o = job.state["outputs"]
    return {
        "jobId": job.id,
        "title": job.sheet_title,
        "contentMap": o["read"],
        "guideMd": checks.guide_to_markdown(o["guide"]),
        "cheatsheetMd": checks.cheatsheet_to_markdown(o["cheatsheet"]),
        "answerKey": o["answer_key"],
        "questions": [checks.to_web_question(q) for q in o["questions"]["questions"]],
    }


def _validate(job: Job):
    job.update(stage="validate", appendLog="ตรวจกับเว็บ (KaTeX + รูปแบบข้อสอบ)")
    for rounds in range(MAX_FIX_ROUNDS + 1):
        errs = bridge.call("validate-draft", _draft(job)) or []
        if not errs:
            job.done("validate")
            return
        if rounds == MAX_FIX_ROUNDS:
            break
        by_role = {}
        for e in errs:
            role = next((r for p, r in VALIDATE_PREFIX.items() if e.startswith(p)), "questions")
            by_role.setdefault(role, []).append(e)
        for role, role_errs in by_role.items():
            job.update(fixRound=rounds + 1, appendLog=f"validate: {role} มีปัญหา {len(role_errs)} ข้อ → แก้")
            prev = job.state["outputs"][role]
            out = _ask(job, role, fix_errors=role_errs, previous=prev)
            out = _fix_loop(job, role, out, CHECKS[role](out, job.cm), rounds_used=rounds + 1)
            job.state["outputs"][role] = out
            job.save()
    raise NeedsHuman("validate", errs)


def run_job(folder: Path, subject: SubjectConfig, big_model: bool = False,
            redo_part: Optional[str] = None, note: Optional[str] = None,
            job_id: Optional[str] = None, folder_name: Optional[str] = None) -> str:
    """job_id/folder_name: an existing job (web request) whose folder may have been moved/renamed."""
    folder = Path(folder)
    human_request = job_id is not None
    _, chapter, sheet_title = parse_folder(folder_name or folder.name)
    if job_id is None:  # new folder from รับเข้า/
        job_id = bridge.call("start-job", {
            "folderKey": folder_key(folder), "folderName": nfc(folder.name), "subjectCode": subject.code,
            "chapter": chapter, "sheetTitle": sheet_title,
        })["jobId"]
    job = Job(job_id, folder, subject, sheet_title, big_model, note)
    if human_request:
        job.state["infraFails"] = 0
    if redo_part:
        role = PART_TO_ROLE[redo_part]
        job.state["done"] = [s for s in job.state["done"] if s not in (role, "validate", "push")]
        job.save()
    try:
        job.update(status="RUNNING", bigModel=big_model, errors=None, fixRound=0)
        if "pdf" not in job.state["done"]:
            job.update(stage="pdf", appendLog="รวมสแกนเป็น PDF")
            scans = list_scans(folder)
            pdf_path = factory_home() / PDF_DIR / subject.label / f"{sheet_title}.pdf"
            pages = merge_to_pdf(scans, pdf_path)
            job.state["attachments"] = [str(p) for p in readable_copies(scans, job.dir / "img")]
            job.update(appendLog=f"PDF {pages} หน้า → {pdf_path}")
            job.done("pdf")
        for role in AI_STAGES:
            if role not in job.state["done"]:
                _run_ai_stage(job, role)
        if "validate" not in job.state["done"]:
            _validate(job)
        if "push" not in job.state["done"]:
            job.update(stage="push", appendLog="ส่งร่างขึ้นเว็บ")
            bridge.call("push-draft", _draft(job))
            job.done("push")
        job.state["infraFails"] = 0
        job.save()
        return "DRAFT_READY"
    except NeedsHuman as e:
        job.update(status="NEEDS_HUMAN", errors=e.errors, appendLog=f"{e.role}: ตก {MAX_FIX_ROUNDS} รอบ รอหมิงตัดสิน")
        return "NEEDS_HUMAN"
    except (agy.AgyInfraError, bridge.BridgeError) as e:
        fails = job.state.get("infraFails", 0) + 1
        job.state["infraFails"] = fails
        job.save()
        status = "FAILED" if fails >= MAX_INFRA_FAILS else "QUEUED"
        try:
            if status == "FAILED":
                job.update(status="FAILED", errors=[f"ขัดข้องซ้ำ {fails} ครั้ง: {e}"],
                           appendLog=f"ขัดข้องซ้ำ {fails} ครั้ง → หยุด รอหมิงสั่งลองใหม่")
            else:
                job.update(status="QUEUED", appendLog=f"ขัดข้อง {fails}/{MAX_INFRA_FAILS} (ไม่นับรอบแก้): {e}")
        except bridge.BridgeError:
            pass
        return status
