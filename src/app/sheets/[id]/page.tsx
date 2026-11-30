import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, NotebookPen, PlayCircle } from "lucide-react";
import { BackButton } from "@/components/back-button";
import { AnswerKey } from "@/components/sheets/answer-key";
import { MarkdownLite } from "@/components/study-guide/markdown-lite";
import { FlaggedBadge } from "@/components/factory/flagged-badge";
import { ReportButton } from "@/components/factory/report-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { localizedToString } from "@/lib/types";
import { sheetService } from "@/server/factory/sheet-service";
import { isAdminViewer } from "@/server/factory/viewer";

export const dynamic = "force-dynamic";

const DRAFT_TH = { guide: "สรุป", cheatsheet: "ชีท 1 หน้า", answerKey: "เฉลยชีท", questions: "ข้อสอบ" } as const;

/** หน้าของ 1 แผ่นจากโรงงาน: สรุปสอนใหม่ + ชีท 1 หน้า + ข้อสอบ + เฉลยแบบฝึก (ซ่อนไว้) */
export default async function SheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isAdmin = await isAdminViewer();
  const sheet = await sheetService.getForViewer(id, isAdmin);
  if (!sheet) notFound();

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackButton fallbackHref={`/subjects/${encodeURIComponent(sheet.subject.code)}`} label={`กลับวิชา ${sheet.subject.code}`} />
        <div className="flex flex-wrap gap-2">
          {sheet.cheatsheetMd && (
            <Button asChild size="sm" variant="outline" className="rounded-xl">
              <Link href={`/sheets/${sheet.id}/cheatsheet`}>
                <FileText className="mr-1 h-3.5 w-3.5" aria-hidden /> ชีทสรุป 1 หน้า
              </Link>
            </Button>
          )}
          {sheet.cheatsheetMd && sheet.flagged.parts.includes("CHEATSHEET") && (
            <FlaggedBadge className="self-center" />
          )}
          {sheet.questionSetId && sheet.questionSetPublished && (
            <Button asChild size="sm" className="rounded-xl">
              <Link href={`/quiz/${sheet.questionSetId}`}>
                <PlayCircle className="mr-1 h-3.5 w-3.5" aria-hidden /> ทำข้อสอบ
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-3xl text-white shadow-soft"
          style={{ backgroundColor: sheet.subject.color }}
          aria-hidden
        >
          <NotebookPen className="h-6 w-6" />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold md:text-2xl">{sheet.title}</h1>
          <p className="text-sm text-muted-foreground">
            {localizedToString(sheet.subject.name)} · {sheet.subject.code}
          </p>
        </div>
      </div>

      {sheet.draftParts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">ร่าง (เห็นเฉพาะแอดมิน):</span>
          {sheet.draftParts.map((p) => (
            <Badge key={p} variant="outline">{DRAFT_TH[p]}</Badge>
          ))}
        </div>
      )}

      {sheet.guideMd && (
        <Card className="rounded-3xl shadow-soft">
          <CardContent className="p-5 md:p-7">
            {(isAdmin || sheet.flagged.parts.includes("GUIDE")) && (
              <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
                {sheet.flagged.parts.includes("GUIDE") && <FlaggedBadge />}
                {isAdmin && <ReportButton target="GUIDE" sheetId={sheet.id} withQuote />}
              </div>
            )}
            <MarkdownLite content={sheet.guideMd} />
          </CardContent>
        </Card>
      )}

      {sheet.questionSetId && !sheet.questionSetPublished && (
        <p className="text-sm text-muted-foreground">ชุดข้อสอบยังเป็นร่าง — ดูตัวอย่างได้ในหน้าโรงงาน</p>
      )}

      {sheet.answerKey && (
        <section className="flex flex-col gap-2" aria-label="เฉลยแบบฝึกในชีท">
          <h2 className="text-lg font-semibold">เฉลยแบบฝึกในชีท</h2>
          <p className="text-sm text-muted-foreground">ทำชีทเองก่อน แล้วค่อยกดดูเฉลยทีละข้อเพื่อเช็กคำตอบ</p>
          {sheet.flagged.parts.includes("ANSWER_KEY") && !sheet.flagged.exerciseIds.length && <FlaggedBadge />}
          <AnswerKey data={sheet.answerKey} sheetId={sheet.id} isAdmin={isAdmin} flaggedExerciseIds={sheet.flagged.exerciseIds} />
        </section>
      )}
    </div>
  );
}
