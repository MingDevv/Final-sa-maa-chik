"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, CircleDot, Cpu, Eye, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { JobActions } from "@/components/factory/job-actions";
import { ReportList, type ReportItem } from "@/components/factory/report-list";
import { RulesPanel, type PendingRuleRequest } from "@/components/factory/rules-panel";

type PartStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED" | null;

export interface JobRow {
  id: string;
  sheetTitle: string;
  subjectCode: string;
  status: string;
  stage: string | null;
  fixRound: number;
  errors: string[];
  questionCount: number;
  pendingRequests: number;
  updatedAt: string;
  parts: Record<"guide" | "cheatsheet" | "answerKey" | "questions", PartStatus>;
}

export interface Heartbeat {
  online: boolean;
  lastSeen: string | null;
  quota: { "5h"?: number; weekly?: number; quotaOk?: boolean; inboxProblems?: { folder: string; error: string }[] } | null;
  currentJobId: string | null;
  rules: Record<string, string[]>;
}

const STAGES = ["pdf", "read", "guide", "cheatsheet", "questions", "answer_key", "validate", "push"];
const STAGE_TH: Record<string, string> = {
  pdf: "รวม PDF", read: "อ่านชีท", guide: "เขียนสรุป", cheatsheet: "ชีท 1 หน้า", questions: "ออกข้อสอบ",
  answer_key: "เฉลยแบบฝึก", validate: "ตรวจกับเว็บ", push: "ส่งขึ้นเว็บ",
};
const PART_TH = { guide: "สรุป", cheatsheet: "ชีท 1 หน้า", answerKey: "เฉลยชีท", questions: "ข้อสอบ" } as const;

const ago = (iso: string | null) => {
  if (!iso) return "ไม่เคย";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "เมื่อกี้";
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} ชม.ที่แล้ว` : `${Math.round(h / 24)} วันที่แล้ว`;
};

const pct = (v?: number) => (typeof v === "number" ? `${Math.round(v * 100)}%` : "–");

function Section({ title, count, children, id }: { title: string; count: number; children: React.ReactNode; id?: string }) {
  if (count === 0) return null;
  return (
    <section id={id} className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">
        {title} <span className="text-sm font-normal text-muted-foreground">({count})</span>
      </h2>
      {children}
    </section>
  );
}

function JobTitle({ job }: { job: JobRow }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-medium">{job.sheetTitle}</p>
      <p className="text-xs text-muted-foreground">{job.subjectCode} · อัปเดต {ago(job.updatedAt)}</p>
    </div>
  );
}

export function FactoryBoard({
  jobs,
  heartbeat,
  reports = [],
  pendingRules = [],
}: {
  jobs: JobRow[];
  heartbeat: Heartbeat;
  reports?: ReportItem[];
  pendingRules?: PendingRuleRequest[];
}) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [router]);

  const running = jobs.filter((j) => j.status === "RUNNING" || j.status === "QUEUED");
  const human = jobs.filter((j) => j.status === "NEEDS_HUMAN" || j.status === "FAILED");
  const drafts = jobs.filter((j) => j.status === "DRAFT_READY");
  const history = jobs.filter((j) => j.status === "PUBLISHED" || j.status === "DISCARDED");
  const problems = heartbeat.quota?.inboxProblems ?? [];

  return (
    <div className="flex flex-col gap-5">
      <Card className="rounded-3xl shadow-soft">
        <CardContent className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4 text-sm">
          <span className="flex items-center gap-1.5 font-medium">
            <CircleDot className={`h-4 w-4 ${heartbeat.online ? "text-emerald-500" : "text-muted-foreground"}`} aria-hidden />
            {heartbeat.online ? "Mac ออนไลน์" : "Mac ออฟไลน์"}
          </span>
          <span className="text-muted-foreground">เห็นล่าสุด {ago(heartbeat.lastSeen)}</span>
          <span className="flex items-center gap-1 text-muted-foreground">
            <Cpu className="h-4 w-4" aria-hidden /> Gemini 5 ชม. {pct(heartbeat.quota?.["5h"])} · สัปดาห์ {pct(heartbeat.quota?.weekly)}
          </span>
          {heartbeat.quota?.quotaOk === false && <Badge variant="destructive">โควตาเหลือน้อย — พักรับงานใหม่</Badge>}
        </CardContent>
      </Card>

      {problems.length > 0 && (
        <Card className="rounded-3xl border-amber-300 bg-amber-50 shadow-soft dark:border-amber-800 dark:bg-amber-950/40">
          <CardContent className="flex flex-col gap-1 p-4 text-sm">
            <p className="flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden /> โฟลเดอร์ที่ผลิตไม่ได้
            </p>
            {problems.map((p) => (
              <p key={p.folder} className="break-words text-muted-foreground">
                <span className="font-medium text-foreground">{p.folder}</span> — {p.error}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      {jobs.length === 0 && (
        <p className="text-sm text-muted-foreground">
          ยังไม่มีงาน — AirDrop รูปสแกนลงโฟลเดอร์ <code>~/โรงงาน/รับเข้า/&lt;วิชา&gt;-&lt;บท&gt;</code> บน Mac แล้วรอ 2–5 นาที
        </p>
      )}

      <Section title="กำลังผลิต" count={running.length}>
        {running.map((j) => {
          const idx = Math.max(0, STAGES.indexOf(j.stage ?? ""));
          return (
            <Card key={j.id} className="rounded-3xl shadow-soft">
              <CardContent className="flex flex-col gap-2 p-4">
                <JobTitle job={j} />
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Loader2 className="h-4 w-4 animate-spin text-purple-brand" aria-hidden />
                  {j.status === "QUEUED" ? "รอคิว" : `ขั้น ${idx + 1}/${STAGES.length} ${STAGE_TH[j.stage ?? ""] ?? ""}`}
                  {j.fixRound > 0 && <Badge variant="outline">รอบแก้ {j.fixRound}/3</Badge>}
                  {j.pendingRequests > 0 && <Badge variant="secondary">มีคำสั่งรอ Mac</Badge>}
                </div>
                <div className="flex gap-1" aria-hidden>
                  {STAGES.map((s, i) => (
                    <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= idx && j.status === "RUNNING" ? "bg-purple-brand" : "bg-muted"}`} />
                  ))}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </Section>

      <Section title="รอหมิงตัดสิน" count={human.length}>
        {human.map((j) => (
          <Card key={j.id} className="rounded-3xl border-rose-200 shadow-soft dark:border-rose-900">
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <JobTitle job={j} />
                <Badge variant="destructive">{j.status === "FAILED" ? "ล้มเหลว" : "ตก 3 รอบ"}</Badge>
              </div>
              <ul className="list-disc pl-5 text-sm text-muted-foreground">
                {j.errors.slice(0, 5).map((e, i) => (
                  <li key={i} className="break-words">{e}</li>
                ))}
                {j.errors.length > 5 && <li>…อีก {j.errors.length - 5} ข้อ</li>}
              </ul>
              <JobActions jobId={j.id} />
            </CardContent>
          </Card>
        ))}
      </Section>

      <Section id="drafts" title="ร่างรออนุมัติ" count={drafts.length}>
        {drafts.map((j) => (
          <Card key={j.id} className="rounded-3xl shadow-soft">
            <CardContent className="flex flex-col gap-3 p-4">
              <JobTitle job={j} />
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(Object.keys(PART_TH) as (keyof typeof PART_TH)[]).map((p) => (
                  <Badge key={p} variant={j.parts[p] === "PUBLISHED" ? "default" : "outline"}>
                    {j.parts[p] === "PUBLISHED" && <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden />}
                    {PART_TH[p]}
                    {p === "questions" ? ` ${j.questionCount} ข้อ` : ""}
                  </Badge>
                ))}
              </div>
              <Button asChild size="sm" className="self-start rounded-xl">
                <Link href={`/factory/jobs/${j.id}`}>
                  <Eye className="mr-1 h-3.5 w-3.5" aria-hidden /> ดูตัวอย่างและอนุมัติ
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </Section>

      <ReportList reports={reports} />

      <Section title="ประวัติ" count={history.length}>
        <Card className="rounded-3xl shadow-soft">
          <CardContent className="flex flex-col divide-y p-0">
            {history.map((j) => (
              <Link key={j.id} href={`/factory/jobs/${j.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-muted/50">
                <span className="truncate">{j.sheetTitle} <span className="text-muted-foreground">· {j.subjectCode}</span></span>
                <Badge variant={j.status === "PUBLISHED" ? "default" : "outline"}>{j.status === "PUBLISHED" ? "ขึ้นเว็บแล้ว" : "ทิ้งแล้ว"}</Badge>
              </Link>
            ))}
          </CardContent>
        </Card>
      </Section>

      <RulesPanel rules={heartbeat.rules} pending={pendingRules} />
    </div>
  );
}
