/**
 * โรงงาน: CLI ให้ Python เรียก — `npx tsx factory/bridge.ts <cmd>` อ่าน JSON จาก stdin
 * พิมพ์ {"ok":true,"data":...} หรือ {"ok":false,"error":"..."} (exit 0 เสมอเมื่อพิมพ์ผลได้)
 */
import { db } from "@/lib/db";
import {
  checkLatex,
  finishRequest,
  finishUpload,
  getJob,
  heartbeat,
  listResumable,
  pushDraft,
  startJob,
  takeReports,
  takeRequests,
  takeUploads,
  updateJob,
  updateReport,
  validateDraft,
} from "@/server/factory/bridge-core";

const readStdin = async (): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- input is JSON from Python, validated inside each command
const commands: Record<string, (input: any) => Promise<unknown>> = {
  heartbeat: (i) => heartbeat(db, i),
  "start-job": (i) => startJob(db, i),
  "update-job": (i) => updateJob(db, i),
  "get-job": (i) => getJob(db, i.jobId),
  "list-resumable": () => listResumable(db),
  "validate-draft": async (i) => validateDraft(i),
  "push-draft": (i) => pushDraft(db, i),
  "take-requests": () => takeRequests(db),
  "finish-request": (i) => finishRequest(db, i.id),
  "take-reports": () => takeReports(db),
  "update-report": (i) => updateReport(db, i),
  "take-uploads": () => takeUploads(db),
  "finish-upload": (i) => finishUpload(db, i),
  "check-latex": async (i) => checkLatex(i),
};

const main = async () => {
  const cmd = process.argv[2];
  const fn = commands[cmd];
  if (!fn) {
    process.stdout.write(JSON.stringify({ ok: false, error: `ไม่รู้จักคำสั่ง ${cmd}` }));
    return;
  }
  try {
    const raw = await readStdin();
    const data = await fn(raw.trim() ? JSON.parse(raw) : {});
    process.stdout.write(JSON.stringify({ ok: true, data }));
  } catch (e) {
    process.stdout.write(JSON.stringify({ ok: false, error: (e as Error).message }));
  } finally {
    await db.$disconnect();
  }
};

void main();
