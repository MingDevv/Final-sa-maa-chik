import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { AdminLogin } from "@/components/admin/admin-login";
import { BackButton } from "@/components/back-button";
import { PartReview } from "@/components/factory/part-review";
import { AnswerKey } from "@/components/sheets/answer-key";
import { KatexText } from "@/components/katex-text";
import { MarkdownLite } from "@/components/study-guide/markdown-lite";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { factoryService } from "@/server/factory/factory-service";
import { isAdminViewer } from "@/server/factory/viewer";

export const dynamic = "force-dynamic";
export const metadata = { title: "ตรวจร่างจากโรงงาน" };

const TYPE_TH = { MCQ: "ปรนัย", SHORT_ANSWER: "เติมคำตอบ", WRITTEN: "ข้อเขียน" } as const;

const answerText = (answer: unknown): string => {
  const a = answer as { kind: string; correctKeys?: string[]; accepts?: string[]; finalAnswer?: string };
  if (a.kind === "MCQ") return `ตอบ ${a.correctKeys?.join(", ")}`;
  if (a.kind === "SHORT_ANSWER") return `ตอบ ${a.accepts?.join(" / ")}`;
  return `คำตอบสุดท้าย ${a.finalAnswer ?? ""}`;
};

/** ตัวอย่างร่างจากโรงงาน: 4 แท็บ อนุมัติ/ไม่ผ่านทีละส่วน */
export default async function FactoryJobPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdminViewer())) return <AdminLogin />;
  const { id } = await params;
  const job = await factoryService.getJobPreview(id);
  if (!job) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackButton fallbackHref="/factory" label="กลับหน้าโรงงาน" />
        {job.sheetId && (
          <Button asChild size="sm" variant="outline" className="rounded-xl">
            <Link href={`/sheets/${job.sheetId}`}>
              <ExternalLink className="mr-1 h-3.5 w-3.5" aria-hidden /> หน้าแผ่นนี้
            </Link>
          </Button>
        )}
      </div>
      <div>
        <h1 className="text-xl font-semibold md:text-2xl">{job.sheetTitle}</h1>
        <p className="text-sm text-muted-foreground">
          {job.subjectCode} · สถานะ {job.status}
        </p>
      </div>

      {job.errors.length > 0 && (
        <Card className="rounded-3xl border-rose-200 dark:border-rose-900">
          <CardContent className="p-4 text-sm">
            <p className="mb-1 font-medium">ปัญหาล่าสุด</p>
            <ul className="list-disc pl-5 text-muted-foreground">
              {job.errors.map((e, i) => (
                <li key={i} className="break-words">{e}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="guide">
        <TabsList className="flex h-auto w-full flex-wrap">
          <TabsTrigger value="guide">สรุป</TabsTrigger>
          <TabsTrigger value="cheatsheet">ชีท 1 หน้า</TabsTrigger>
          <TabsTrigger value="answerKey">เฉลยชีท</TabsTrigger>
          <TabsTrigger value="questions">ข้อสอบ ({job.questions.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="guide" className="flex flex-col gap-3">
          <PartReview jobId={job.id} part="guide" status={job.parts.guide} />
          <Card className="rounded-3xl shadow-soft">
            <CardContent className="p-5">
              <MarkdownLite content={job.guideMd || "_ยังไม่มี_"} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cheatsheet" className="flex flex-col gap-3">
          <PartReview jobId={job.id} part="cheatsheet" status={job.parts.cheatsheet} />
          <p className="text-xs text-muted-foreground">ยาว {job.cheatsheetMd.length} ตัวอักษร (ไม่เกิน 2500)</p>
          <Card className="rounded-3xl shadow-soft">
            <CardContent className="p-5">
              <MarkdownLite content={job.cheatsheetMd || "_ยังไม่มี_"} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="answerKey" className="flex flex-col gap-3">
          <PartReview jobId={job.id} part="answerKey" status={job.parts.answerKey} />
          <AnswerKey data={job.answerKey} revealAll />
        </TabsContent>

        <TabsContent value="questions" className="flex flex-col gap-3">
          <PartReview jobId={job.id} part="questions" status={job.parts.questions} />
          <ol className="flex flex-col gap-3">
            {job.questions.map((q, i) => (
              <li key={q.id}>
                <Card className="rounded-3xl shadow-soft">
                  <CardContent className="flex flex-col gap-2 p-4 text-sm">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">ข้อ {i + 1}</span>
                      <Badge variant="outline">{TYPE_TH[q.type]}</Badge>
                      {q.sourceRefs?.patternOf && <Badge variant="secondary">แบบเดียวกับชีท {q.sourceRefs.patternOf}</Badge>}
                      {q.sourceRefs?.refs.map((r) => (
                        <Badge key={r} variant="outline" className="text-[10px]">{r}</Badge>
                      ))}
                    </div>
                    <KatexText text={q.prompt} />
                    {q.options && (
                      <ul className="flex flex-col gap-0.5 pl-2">
                        {q.options.map((o) => (
                          <li key={o.key}>
                            {o.key}. <KatexText text={o.text} />
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="font-medium text-emerald-700 dark:text-emerald-400">{answerText(q.answer)}</p>
                    {q.explanation && (
                      <p className="text-muted-foreground">
                        <KatexText text={q.explanation} />
                      </p>
                    )}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        </TabsContent>
      </Tabs>

      {job.log.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">บันทึกการผลิต ({job.log.length})</summary>
          <ul className="mt-2 flex flex-col gap-0.5">
            {job.log.map((l, i) => (
              <li key={i}>
                {new Date(l.at).toLocaleString("th-TH")} — {l.msg}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
