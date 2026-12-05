import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Boxes,
  CheckCircle2,
  Cog,
  Cpu,
  FileText,
  Gauge,
  Inbox,
  KeyRound,
  ListChecks,
  PackageCheck,
  Rocket,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import type { Heartbeat, JobRow } from "@/components/factory/job-list";

const STAGE_TH: Record<string, string> = {
  pdf: "รวมไฟล์ PDF",
  read: "อ่านชีท",
  guide: "เขียนสรุป",
  cheatsheet: "ทำชีท 1 หน้า",
  questions: "ออกข้อสอบ",
  answer_key: "ทำเฉลย",
  validate: "ตรวจกับเว็บ",
  push: "ส่งขึ้นเว็บ",
};

const PART_TH = {
  guide: "สรุป",
  cheatsheet: "ชีท 1 หน้า",
  answerKey: "เฉลย",
  questions: "ข้อสอบ",
} as const;

const STATIONS = [
  { stage: "pdf", label: "รวมไฟล์", icon: Boxes },
  { stage: "read", label: "อ่านชีท", icon: ScanLine },
  { stage: "guide", label: "เขียนสรุป", icon: BookOpen },
  { stage: "cheatsheet", label: "ชีท 1 หน้า", icon: FileText },
  { stage: "questions", label: "ออกข้อสอบ", icon: ListChecks },
  { stage: "answer_key", label: "ทำเฉลย", icon: KeyRound },
  { stage: "validate", label: "ตรวจงาน", icon: ShieldCheck },
  { stage: "push", label: "ขึ้นเว็บ", icon: Rocket },
] as const;

const quotaPct = (v?: number) => (typeof v === "number" ? Math.round(v * 100) : null);

function ago(iso: string | null) {
  if (!iso) return "ไม่เคย";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "เมื่อกี้";
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} ชม.ที่แล้ว` : `${Math.round(h / 24)} วันที่แล้ว`;
}

export function FactoryFloor({
  jobs,
  heartbeat,
  openReports = 0,
}: {
  jobs: JobRow[];
  heartbeat: Heartbeat;
  openReports?: number;
}) {
  const queued = jobs.filter((j) => j.status === "QUEUED");
  const running = jobs.filter((j) => j.status === "RUNNING");
  const drafts = jobs.filter((j) => j.status === "DRAFT_READY");
  const human = jobs.filter((j) => j.status === "NEEDS_HUMAN" || j.status === "FAILED");
  const published = jobs.filter((j) => j.status === "PUBLISHED");
  const current = running[0] ?? null;
  const activeStage = current?.stage ?? null;
  const q5 = quotaPct(heartbeat.quota?.["5h"]);
  const qw = quotaPct(heartbeat.quota?.weekly);

  const steps = [
    { label: "รับเข้า / รอคิว", value: queued.length, icon: Inbox, tone: "text-sky-300 bg-sky-400/10" },
    { label: "กำลังผลิต", value: running.length, icon: Cog, tone: "text-emerald-300 bg-emerald-400/10" },
    { label: "รอตรวจ / รออนุมัติ", value: drafts.length, icon: PackageCheck, tone: "text-amber-300 bg-amber-400/10" },
    { label: "ขึ้นเว็บแล้ว", value: published.length, icon: CheckCircle2, tone: "text-rose-300 bg-rose-400/10" },
  ];

  return (
    <section
      className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-[radial-gradient(120%_100%_at_0%_0%,#1e293b_0%,#0b1220_55%,#070b12_100%)] text-slate-100 shadow-soft-lg"
      aria-label="ภาพรวมโรงงาน"
    >
      <div
        className="h-1.5 w-full opacity-80"
        style={{ backgroundImage: "repeating-linear-gradient(45deg,#f59e0b 0 10px,#0f172a 10px 20px)" }}
        aria-hidden
      />
      <span className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgb(16_185_129/0.18),transparent_65%)]" aria-hidden />
      <span className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgb(244_63_94/0.12),transparent_65%)]" aria-hidden />

      <div className="relative flex flex-col gap-5 p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
              <Cog className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-wide">ห้องผลิต</p>
              <p className="text-xs text-slate-400">สถานะงานสด · รีเฟรชเองทุก 30 วิ</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${heartbeat.online ? "bg-emerald-400/10 text-emerald-300" : "bg-slate-500/10 text-slate-400"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${heartbeat.online ? "bg-emerald-400" : "bg-slate-500"}`} />
              {heartbeat.online ? "Mac ออนไลน์" : "Mac ออฟไลน์"}
            </span>
            <span className="rounded-full bg-white/5 px-2.5 py-1 text-slate-400">เห็นล่าสุด {ago(heartbeat.lastSeen)}</span>
          </div>
        </div>

        {/* สายพานสถานะ */}
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {steps.map((step) => (
            <div key={step.label} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
              <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${step.tone}`}>
                <step.icon className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2.5 text-2xl font-bold leading-none">{step.value}</p>
              <p className="mt-1 text-xs text-slate-400">{step.label}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_290px]">
          {/* สถานีผลิต */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold">สถานีผลิต</p>
              <p className="text-xs text-slate-400">
                {current ? STAGE_TH[current.stage ?? ""] ?? "กำลังทำงาน" : "ไม่มีงานกำลังผลิต"}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {STATIONS.map((station) => {
                const active = activeStage === station.stage;
                return (
                  <div
                    key={station.stage}
                    className={`rounded-xl border p-2.5 transition-colors ${
                      active
                        ? "border-emerald-400/40 bg-emerald-400/10"
                        : "border-white/10 bg-white/[0.02]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <station.icon className={`h-4 w-4 ${active ? "text-emerald-300" : "text-slate-500"}`} aria-hidden />
                      <span className={`h-1.5 w-1.5 rounded-full ${active ? "animate-pulse bg-emerald-400" : "bg-slate-600"}`} />
                    </div>
                    <p className={`mt-2 text-xs ${active ? "font-medium text-emerald-200" : "text-slate-300"}`}>
                      {station.label}
                    </p>
                    <p className="text-[10px] text-slate-500">{active ? "กำลังทำ" : "ว่าง"}</p>
                  </div>
                );
              })}
            </div>

            {current && (
              <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-slate-200">{current.sheetTitle}</span>
                  <span className="shrink-0 text-slate-400">{current.subjectCode}</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-emerald-400"
                    style={{
                      width: `${Math.max(
                        8,
                        ((STATIONS.findIndex((s) => s.stage === current.stage) + 1) / STATIONS.length) * 100,
                      )}%`,
                    }}
                  />
                </div>
                {current.fixRound > 0 && (
                  <p className="mt-1.5 text-[11px] text-amber-300">รอบแก้ {current.fixRound}/3</p>
                )}
              </div>
            )}
          </div>

          {/* โควตาเครื่องจักร */}
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Gauge className="h-4 w-4 text-amber-300" aria-hidden /> โควตาเครื่องจักร
              </p>
              <div className="mt-3 flex flex-col gap-2.5">
                <QuotaBar label="5 ชั่วโมง" value={q5} />
                <QuotaBar label="สัปดาห์" value={qw} />
              </div>
              {heartbeat.quota?.quotaOk === false && (
                <p className="mt-2.5 flex items-center gap-1 text-[11px] text-amber-300">
                  <AlertTriangle className="h-3 w-3" aria-hidden /> โควตาเหลือน้อย — พักรับงานใหม่
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Cpu className="h-4 w-4 text-sky-300" aria-hidden /> เครื่องผลิต
              </p>
              <div className="mt-2.5 flex flex-col gap-1.5 text-slate-400">
                <p className="flex items-center justify-between">
                  <span>สถานะ</span>
                  <span className={heartbeat.online ? "text-emerald-300" : "text-rose-300"}>
                    {heartbeat.online ? "พร้อมผลิต" : "ออฟไลน์"}
                  </span>
                </p>
                <p className="flex items-center justify-between">
                  <span>งานในมือ</span>
                  <span className="text-slate-200">{running.length + queued.length}</span>
                </p>
                <p className="flex items-center justify-between">
                  <span>รอตัดสิน</span>
                  <span className={human.length > 0 ? "text-rose-300" : "text-slate-200"}>{human.length}</span>
                </p>
                <p className="flex items-center justify-between">
                  <span>แจ้งปัญหา</span>
                  <span className={openReports > 0 ? "text-amber-300" : "text-slate-200"}>{openReports}</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ชั้นวางงานรอตรวจ */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
          <div className="mb-3 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <PackageCheck className="h-4 w-4 text-amber-300" aria-hidden /> ชั้นวางงานรอตรวจ
            </p>
            {drafts.length > 0 && (
              <Link href="#drafts" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200">
                ดูทั้งหมด <ArrowRight className="h-3 w-3" aria-hidden />
              </Link>
            )}
          </div>
          {drafts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-slate-500">
              ยังไม่มีงานรอตรวจ — งานใหม่จะขึ้นมาที่ชั้นนี้เอง
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {drafts.slice(0, 4).map((job) => (
                <Link
                  key={job.id}
                  href={`/factory/jobs/${job.id}`}
                  className="rounded-xl border border-white/10 bg-black/20 p-3 transition-colors hover:border-amber-400/40 hover:bg-black/30"
                >
                  <p className="truncate text-xs font-medium text-slate-100">{job.sheetTitle}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{job.subjectCode} · {ago(job.updatedAt)}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(Object.keys(PART_TH) as (keyof typeof PART_TH)[]).map((part) => (
                      <span
                        key={part}
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          job.parts[part] === "PUBLISHED"
                            ? "bg-emerald-400/15 text-emerald-300"
                            : "bg-white/5 text-slate-400"
                        }`}
                      >
                        {PART_TH[part]}
                      </span>
                    ))}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function QuotaBar({ label, value }: { label: string; value: number | null }) {
  const tone =
    value === null ? "bg-slate-600" : value > 50 ? "bg-emerald-400" : value > 15 ? "bg-amber-400" : "bg-rose-400";
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>{label}</span>
        <span className="text-slate-200">{value === null ? "ไม่ทราบ" : `${value}%`}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${value ?? 0}%` }} />
      </div>
    </div>
  );
}
