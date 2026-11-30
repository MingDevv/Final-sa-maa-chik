"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, Check, RotateCcw, X } from "lucide-react";
import { KatexText } from "@/components/katex-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ReportProposal } from "@/server/factory/report-service";

export interface ReportItem {
  id: string;
  target: "QUESTION" | "GUIDE" | "CHEATSHEET" | "ANSWER_KEY";
  sheetId: string;
  questionId: string | null;
  exerciseId: string | null;
  quote: string | null;
  message: string;
  note: string | null;
  status: "OPEN" | "CHECKING" | "PROPOSED" | "FIXED" | "REJECTED";
  createdAt: string;
  updatedAt: string;
  sheetTitle: string;
  subjectCode: string;
  current: unknown;
  proposal: ReportProposal | null;
  checkErrors: string[];
}

const TARGET_TH: Record<ReportItem["target"], string> = {
  QUESTION: "ข้อสอบ",
  GUIDE: "สรุป",
  CHEATSHEET: "ชีท 1 หน้า",
  ANSWER_KEY: "เฉลยชีท",
};

const STATUS_TH: Record<ReportItem["status"], string> = {
  OPEN: "รอโรงงาน",
  CHECKING: "กำลังตรวจ",
  PROPOSED: "รออนุมัติ",
  FIXED: "แก้แล้ว",
  REJECTED: "ปัดตก",
};

const ROLE_TH: Record<string, string> = {
  read: "อ่านชีท",
  guide: "เขียนสรุป",
  cheatsheet: "ชีท 1 หน้า",
  questions: "ออกข้อสอบ",
  answer_key: "เฉลยชีท",
  review: "ตรวจรายงาน",
};

type QuestionView = {
  type: string;
  prompt: string;
  options?: { key: string; text: string }[] | null;
  answer?: { kind?: string; correctKeys?: string[]; accepts?: string[]; finalAnswer?: string; steps?: string[] };
  explanation?: string;
};

function AnswerSummary({ answer }: { answer: QuestionView["answer"] }) {
  if (!answer) return null;
  if (answer.kind === "MCQ") {
    return <span>เฉลย: {(answer.correctKeys ?? []).join(", ")}</span>;
  }
  if (answer.kind === "SHORT_ANSWER") {
    return <span>เฉลย: {(answer.accepts ?? []).join(" / ")}</span>;
  }
  return (
    <div className="flex flex-col gap-1">
      <span>
        คำตอบสุดท้าย: <KatexText text={answer.finalAnswer ?? ""} />
      </span>
      {(answer.steps ?? []).length > 0 && (
        <ol className="list-decimal pl-5 text-muted-foreground">
          {answer.steps!.map((s, i) => (
            <li key={i}>
              <KatexText text={s} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function QuestionDiff({ before, after }: { before: QuestionView | null; after: QuestionView }) {
  const renderBox = (label: string, q: QuestionView | null) => (
    <div className="min-w-0 rounded-2xl border p-3 text-sm">
      <p className="mb-1 text-xs font-semibold text-muted-foreground">{label}</p>
      {!q ? (
        <p className="text-muted-foreground">ไม่มีข้อมูลเดิม</p>
      ) : (
        <div className="flex flex-col gap-1.5 break-words">
          <div>
            <KatexText text={q.prompt} />
          </div>
          {q.options && q.options.length > 0 && (
            <ul className="flex flex-col gap-0.5 pl-1 text-xs text-muted-foreground">
              {q.options.map((o) => (
                <li key={o.key}>
                  <span className="font-medium text-foreground">{o.key}.</span> <KatexText text={o.text} />
                </li>
              ))}
            </ul>
          )}
          <div className="text-xs font-medium">
            <AnswerSummary answer={q.answer} />
          </div>
          {q.explanation && (
            <p className="text-xs text-muted-foreground">
              คำอธิบาย: <KatexText text={q.explanation} />
            </p>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="grid gap-2 md:grid-cols-2">
      {renderBox("ก่อนแก้", before)}
      {renderBox("หลังแก้ (ข้อเสนอ)", after)}
    </div>
  );
}

function ProposalPreview({ item }: { item: ReportItem }) {
  const { proposal } = item;
  if (!proposal) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant={proposal.verdict === "wrong" ? "destructive" : "secondary"}>
          {proposal.verdict === "wrong" ? "ผิดจริง" : "ไม่พบข้อผิดพลาด"}
        </Badge>
        <span className="min-w-0 break-words">
          <KatexText text={proposal.reasonTh} />
        </span>
      </div>

      {proposal.fix?.kind === "question" && (
        <QuestionDiff
          before={(item.current as QuestionView | null) ?? null}
          after={proposal.fix.question as QuestionView}
        />
      )}

      {proposal.fix?.kind === "edits" && (
        <div className="flex flex-col gap-2">
          {proposal.fix.edits.map((ed, i) => (
            <div key={i} className="grid gap-2 rounded-2xl border p-3 text-xs md:grid-cols-2">
              <div className="min-w-0 break-words">
                <p className="mb-1 font-semibold text-rose-600 dark:text-rose-400">ข้อความเดิม</p>
                <div className="whitespace-pre-wrap">
                  <KatexText text={ed.find} />
                </div>
              </div>
              <div className="min-w-0 break-words">
                <p className="mb-1 font-semibold text-emerald-600 dark:text-emerald-400">แก้เป็น</p>
                <div className="whitespace-pre-wrap">
                  <KatexText text={ed.replace} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {proposal.fix?.kind === "answer" && (
        <div className="grid gap-2 md:grid-cols-2">
          {(() => {
            const cur = item.current as { answer?: string; steps?: string[] } | null;
            const next = proposal.fix.answer;
            const box = (label: string, ans: string, steps: string[]) => (
              <div className="min-w-0 rounded-2xl border p-3 text-xs break-words">
                <p className="mb-1 font-semibold text-muted-foreground">{label}</p>
                <p className="font-medium">
                  คำตอบ: <KatexText text={ans} />
                </p>
                {steps.length > 0 && (
                  <ol className="mt-1 list-decimal pl-4 text-muted-foreground">
                    {steps.map((s, j) => (
                      <li key={j}>
                        <KatexText text={s} />
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
            return (
              <>
                {box("ก่อนแก้", cur?.answer ?? "", cur?.steps ?? [])}
                {box("หลังแก้ (ข้อเสนอ)", next.answer, next.steps ?? [])}
              </>
            );
          })()}
        </div>
      )}
    </div>
  );
}

function ReportCard({ item }: { item: ReportItem }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [addRule, setAddRule] = useState(Boolean(item.proposal?.rule));
  const [ruleText, setRuleText] = useState(item.proposal?.rule?.text ?? "");
  const [rechecking, setRechecking] = useState(false);
  const [note, setNote] = useState("");

  const post = async (action: "apply" | "reject" | "recheck", body: unknown, successMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/factory/reports/${item.id}/${action}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        toast.error(json?.error ?? "ทำรายการไม่สำเร็จ");
        return;
      }
      toast.success(successMsg);
      setRechecking(false);
      setNote("");
      router.refresh();
    } catch {
      toast.error("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  };

  const unfinished = item.status === "OPEN" || item.status === "CHECKING" || item.status === "PROPOSED";
  const canApply =
    item.status === "PROPOSED" &&
    item.proposal?.verdict === "wrong" &&
    item.checkErrors.length === 0;

  return (
    <Card className="rounded-3xl shadow-soft">
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <Link href={`/sheets/${item.sheetId}`} className="font-medium hover:underline break-words">
              {item.sheetTitle}
            </Link>
            <p className="text-xs text-muted-foreground">
              {item.subjectCode} · {TARGET_TH[item.target]}
              {item.exerciseId ? ` (${item.exerciseId})` : ""}
            </p>
          </div>
          <Badge variant={item.status === "PROPOSED" ? "default" : item.status === "FIXED" ? "secondary" : "outline"}>
            {STATUS_TH[item.status]}
          </Badge>
        </div>

        <div className="rounded-2xl bg-muted/50 p-3 text-sm break-words">
          <p>{item.message}</p>
          {item.quote && <p className="mt-1 text-xs text-muted-foreground">ที่ยกมา: “{item.quote}”</p>}
          {item.note && <p className="mt-1 text-xs text-muted-foreground">หมายเหตุตรวจใหม่: {item.note}</p>}
        </div>

        {item.status === "PROPOSED" && <ProposalPreview item={item} />}

        {item.checkErrors.length > 0 && (
          <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
            <p className="mb-1 flex items-center gap-1 font-medium">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden /> ข้อเสนอไม่ผ่านการตรวจ (อนุมัติไม่ได้)
            </p>
            <ul className="list-disc pl-4">
              {item.checkErrors.map((e, i) => (
                <li key={i} className="break-words">{e}</li>
              ))}
            </ul>
          </div>
        )}

        {item.status === "PROPOSED" && item.proposal?.verdict === "wrong" && item.proposal.rule && (
          <div className="flex flex-col gap-2 rounded-2xl border border-dashed p-3 text-sm">
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={addRule}
                onChange={(e) => setAddRule(e.target.checked)}
              />
              <span>
                เพิ่มเป็นกฎของบทบาท {ROLE_TH[item.proposal.rule.role] ?? item.proposal.rule.role} ({item.proposal.rule.role})
              </span>
            </label>
            {addRule && (
              <Input
                value={ruleText}
                maxLength={200}
                onChange={(e) => setRuleText(e.target.value)}
                placeholder="กฎภาษาอังกฤษ 1 บรรทัด (10–200 ตัวอักษร)"
                className="rounded-xl text-xs"
              />
            )}
          </div>
        )}

        {unfinished && (
          <div className="flex flex-wrap gap-2">
            {item.status === "PROPOSED" && (
              <>
                <Button
                  type="button"
                  size="sm"
                  className="rounded-xl"
                  disabled={busy || !canApply}
                  onClick={() => post("apply", { addRule, ruleText: addRule ? ruleText : undefined }, "อนุมัติและแก้ของจริงแล้ว")}
                >
                  <Check className="mr-1 h-3.5 w-3.5" aria-hidden /> อนุมัติการแก้
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-xl"
                  disabled={busy}
                  onClick={() => setRechecking((v) => !v)}
                >
                  <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden /> ตรวจใหม่
                </Button>
              </>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="rounded-xl text-muted-foreground"
              disabled={busy}
              onClick={() => post("reject", {}, "ปัดตกรายงานแล้ว")}
            >
              <X className="mr-1 h-3.5 w-3.5" aria-hidden /> ปัดตก
            </Button>
          </div>
        )}

        {rechecking && (
          <div className="flex flex-col gap-2">
            <Textarea
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              placeholder="หมายเหตุให้โรงงานตรวจใหม่ (ไม่ใส่ก็ได้)"
              className="min-h-16 rounded-2xl text-sm"
            />
            <Button
              type="button"
              size="sm"
              className="self-start rounded-xl"
              disabled={busy}
              onClick={() => post("recheck", { note: note.trim() || undefined }, "ส่งกลับให้โรงงานตรวจใหม่แล้ว")}
            >
              ส่งไปตรวจใหม่
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** ส่วน "แจ้งข้อผิด (n)" ในหน้า /factory */
export function ReportList({ reports }: { reports: ReportItem[] }) {
  if (reports.length === 0) return null;
  const unfinished = reports.filter((r) => r.status === "OPEN" || r.status === "CHECKING" || r.status === "PROPOSED").length;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">
        แจ้งข้อผิด <span className="text-sm font-normal text-muted-foreground">({unfinished})</span>
      </h2>
      {reports.map((r) => (
        // key รวม updatedAt: หลังตรวจใหม่/มีข้อเสนอใหม่ สถานะในการ์ด (ติ๊กกฎ/ข้อความกฎ) ต้องเริ่มใหม่ตามข้อเสนอล่าสุด
        <ReportCard key={`${r.id}:${String(r.updatedAt)}`} item={r} />
      ))}
    </section>
  );
}
