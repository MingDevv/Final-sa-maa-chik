import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { FlaggedBadge } from "@/components/factory/flagged-badge";
import { ReportButton } from "@/components/factory/report-button";
import { PrintGuideButton } from "@/components/study-guide/print-button";
import { MarkdownLite } from "@/components/study-guide/markdown-lite";
import { localizedToString } from "@/lib/types";
import { sheetService } from "@/server/factory/sheet-service";
import { isAdminViewer } from "@/server/factory/viewer";

export const dynamic = "force-dynamic";

/** ชีทสรุป 1 หน้า: จัดหน้า A4 สองคอลัมน์ กดพิมพ์/บันทึก PDF ได้หน้าเดียว */
export default async function CheatsheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isAdmin = await isAdminViewer();
  const sheet = await sheetService.getForViewer(id, isAdmin);
  if (!sheet?.cheatsheetMd) notFound();

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
      <style>{`
        @page { size: A4; margin: 10mm; }
        @media print {
          body, main { padding: 0 !important; margin: 0 !important; }
          .cheatsheet { font-size: 8.5pt; line-height: 1.25; columns: 2; column-gap: 6mm; }
          .cheatsheet * { gap: 1.5pt !important; margin-top: 0 !important; margin-bottom: 0 !important; }
          .cheatsheet h2 { font-size: 10pt; padding-top: 3pt; break-after: avoid; }
          .cheatsheet li { line-height: 1.25; }
          .cheatsheet .katex { font-size: 1em; }
          .cheatsheet-title h1 { font-size: 12pt; }
        }
      `}</style>
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <BackButton fallbackHref={`/sheets/${sheet.id}`} label="กลับหน้าแผ่น" />
        <div className="flex flex-wrap items-center gap-2">
          {sheet.flagged.parts.includes("CHEATSHEET") && <FlaggedBadge />}
          {isAdmin && <ReportButton target="CHEATSHEET" sheetId={sheet.id} withQuote />}
          <PrintGuideButton />
        </div>
      </div>
      <div className="cheatsheet-title flex flex-wrap items-baseline justify-between gap-x-3 border-b pb-1">
        <h1 className="text-lg font-semibold">ชีทสรุป 1 หน้า — {sheet.title}</h1>
        <span className="text-xs text-muted-foreground">
          {localizedToString(sheet.subject.name)} · {sheet.subject.code}
        </span>
      </div>
      <div className="cheatsheet text-sm md:columns-2 md:gap-8">
        <MarkdownLite content={sheet.cheatsheetMd} />
      </div>
    </div>
  );
}
