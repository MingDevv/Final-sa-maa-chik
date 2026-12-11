import { notFound } from "next/navigation";
import { FileText, NotebookPen, Zap, ExternalLink, Factory } from "lucide-react";
import { BackButton } from "@/components/back-button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SubjectContent } from "@/components/subject/subject-content";
import { subjectService } from "@/server/services/subject-service";
import { questionSetService } from "@/server/services/question-set-service";
import { documentService } from "@/server/services/document-service";
import {
  ensureEnglishContent,
  getEnglishQuestionSetFallback,
  getEnglishDocumentsFallback,
  ENGLISH_SUBJECT_CODE,
} from "@/server/auto-seed-english";
import { ensureMathRelationsContent, MATH_SUBJECT_CODE } from "@/server/auto-seed-math";
import { ensureBio2Content, BIO2_SUBJECT_CODE } from "@/server/auto-seed-bio2";
import { getFlashcardDeck } from "@/data/flashcard-decks";
import { sheetService } from "@/server/factory/sheet-service";
import { isAdminViewer } from "@/server/factory/viewer";

export const dynamic = "force-dynamic";

const PART_TH = { guide: "สรุป", cheatsheet: "ชีท 1 หน้า", questions: "ข้อสอบ", answerKey: "เฉลย" } as const;

export default async function SubjectPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code);

  if (decodedCode === ENGLISH_SUBJECT_CODE) {
    await ensureEnglishContent();
  }
  if (decodedCode === MATH_SUBJECT_CODE) {
    await ensureMathRelationsContent();
  }
  if (decodedCode === BIO2_SUBJECT_CODE) {
    await ensureBio2Content();
  }

  let subject = await subjectService.getSubjectByCode(decodedCode);
  if (!subject && decodedCode === ENGLISH_SUBJECT_CODE) {
    await ensureEnglishContent();
    subject = await subjectService.getSubjectByCode(decodedCode);
  }
  if (!subject) notFound();
  const hasFlashcards = getFlashcardDeck(subject.code) !== null;
  const factorySheets = await sheetService.listForSubject(subject.id, await isAdminViewer());

  let [sets, documents] = await Promise.all([
    questionSetService.listPublished({ subjectId: subject.id }),
    documentService.listForSubject(subject.id),
  ]);

  // Fallback สำหรับวิชาภาษาอังกฤษถ้า DB ยังไม่มีข้อมูล
  if (decodedCode === ENGLISH_SUBJECT_CODE) {
    if (sets.length === 0) {
      sets = getEnglishQuestionSetFallback() as never;
    }
    if (documents.length === 0) {
      documents = getEnglishDocumentsFallback() as never;
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="-mb-2">
        <BackButton fallbackHref="/home" label="ย้อนกลับหน้าแรก" />
      </div>

      {/* หัววิชา: ชื่อก่อน แล้วค่อยปุ่มชีตสรุปทางขวา (มือถือจะลงมาอยู่ใต้ชื่อ) */}
      <header className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span
            className="subject-icon flex h-14 w-14 shrink-0 items-center justify-center rounded-xl"
            style={{ "--sc": subject.color } as React.CSSProperties}
            aria-hidden
          >
            <FileText className="h-7 w-7" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold leading-tight">{subject.name}</h1>
              {subject.status === "ARCHIVED" && (
                <Badge variant="secondary" className="rounded-full">ชุดเก่า — คลังข้อสอบที่ผ่านมา</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{subject.code}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasFlashcards && (
          <Link
            href={`/subjects/${encodeURIComponent(subject.code)}/flashcards`}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-500/15 px-4 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-500/25 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
          >
            <Zap className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden />
            แผ่นการ์ดทบทวน (Flashcards)
          </Link>
          )}
          <Link
            href={`/study-guide/${encodeURIComponent(subject.code)}`}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <NotebookPen className="h-4 w-4" aria-hidden /> อ่านชีตสรุปก่อนสอบ
          </Link>
        </div>
      </header>

      <SubjectContent
        subjectCode={subject.code}
        hasFlashcards={hasFlashcards}
        topics={subject.topics.map((t) => ({ id: t.id, title: t.title }))}
        sets={sets.map((s) => ({
          id: s.id,
          title: s.title,
          topicId: s.topicId ?? null,
          topicTitle: s.topicTitle,
          difficulty: s.difficulty,
          recommendedMinutes: s.recommendedMinutes,
          questionCount: s.questionCount,
        }))}
      />

      {factorySheets.length > 0 && (
        <section aria-label="จากโรงงาน" className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">
            <Factory className="mr-1 inline h-5 w-5 text-purple-brand" aria-hidden /> จากโรงงาน
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {factorySheets.map((s) => (
              <Link
                key={s.id}
                href={`/sheets/${s.id}`}
                className="lift rounded-3xl focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Card className="h-full rounded-3xl shadow-soft hover:shadow-soft-lg">
                  <CardHeader className="pb-1">
                    <CardTitle className="text-sm font-medium">{s.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {s.parts.map((p) => PART_TH[p]).join(" · ")}
                    {s.hasDraft && <Badge variant="outline">มีร่าง</Badge>}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-label="ชีทและเอกสาร" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">
          <FileText className="mr-1 inline h-5 w-5 text-purple-brand" aria-hidden /> ชีทและเอกสาร
        </h2>
        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">ยังไม่มีชีทในวิชานี้</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {documents.map((d) => (
              <Link
                key={d.id}
                href={`/study/${d.id}`}
                className="lift rounded-3xl focus-visible:outline-2 focus-visible:outline-ring"
              >
                <Card className="h-full rounded-3xl shadow-soft hover:shadow-soft-lg">
                  <CardHeader className="pb-1">
                    <CardTitle className="text-sm font-medium">{d.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-xs text-muted-foreground">
                    {d.topicTitle ? `${d.topicTitle} · ` : ""}
                    {d.pageCount ?? "?"} หน้า
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
