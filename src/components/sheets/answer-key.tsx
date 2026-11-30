"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FlaggedBadge } from "@/components/factory/flagged-badge";
import { ReportButton } from "@/components/factory/report-button";
import { KatexText } from "@/components/katex-text";

export interface AnswerKeyData {
  answers: { exerciseId: string; answer: string; steps: string[]; prompt?: string }[];
}

/** เฉลยแบบฝึกในชีท: ซ่อนไว้ กด "ดูเฉลย" ทีละข้อ (revealAll = โหมดตรวจของแอดมิน) */
export function AnswerKey({
  data,
  revealAll = false,
  sheetId,
  isAdmin = false,
  flaggedExerciseIds = [],
}: {
  data: AnswerKeyData;
  revealAll?: boolean;
  sheetId?: string;
  isAdmin?: boolean;
  flaggedExerciseIds?: string[];
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (data.answers.length === 0) return <p className="text-sm text-muted-foreground">ชีทนี้ไม่มีแบบฝึก</p>;
  return (
    <ol className="flex flex-col gap-3">
      {data.answers.map((a, i) => {
        const shown = revealAll || open[a.exerciseId];
        return (
          <li key={a.exerciseId} className="rounded-2xl border p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 font-medium">
                แบบฝึกข้อ {i + 1}
                {a.prompt && (
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                    <KatexText text={a.prompt} />
                  </span>
                )}
              </span>
              {!revealAll && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="rounded-xl"
                  onClick={() => setOpen((o) => ({ ...o, [a.exerciseId]: !o[a.exerciseId] }))}
                  aria-expanded={!!shown}
                >
                  {shown ? <EyeOff className="mr-1 h-3.5 w-3.5" aria-hidden /> : <Eye className="mr-1 h-3.5 w-3.5" aria-hidden />}
                  {shown ? "ซ่อนเฉลย" : "ดูเฉลย"}
                </Button>
              )}
            </div>
            {(flaggedExerciseIds.includes(a.exerciseId) || (isAdmin && sheetId)) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                {flaggedExerciseIds.includes(a.exerciseId) ? <FlaggedBadge /> : <span />}
                {isAdmin && sheetId && <ReportButton target="ANSWER_KEY" sheetId={sheetId} exerciseId={a.exerciseId} />}
              </div>
            )}
            {shown && (
              <div className="mt-2 flex flex-col gap-1.5 text-sm">
                <p>
                  <span className="font-medium">คำตอบ: </span>
                  <KatexText text={a.answer} />
                </p>
                {a.steps.length > 0 && (
                  <ol className="list-decimal pl-5 text-muted-foreground">
                    {a.steps.map((s, j) => (
                      <li key={j}>
                        <KatexText text={s} />
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
