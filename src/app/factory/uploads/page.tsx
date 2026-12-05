import Link from "next/link";
import { ArrowLeft, Send } from "lucide-react";
import { AdminLogin } from "@/components/admin/admin-login";
import { UploadForm, type UploadRowDto } from "@/components/factory/upload-form";
import { factoryService } from "@/server/factory/factory-service";
import { uploadService } from "@/server/factory/upload-service";
import { subjectService } from "@/server/services/subject-service";
import { isAdminViewer } from "@/server/factory/viewer";

export const dynamic = "force-dynamic";
export const metadata = { title: "ส่งงานเข้าโรงงาน" };

/** ส่งไฟล์เข้าโรงงานจากมือถือ/คอม (แอดมินเท่านั้น) — Mac ดึงไปผลิตในรอบถัดไป */
export default async function FactoryUploadsPage() {
  if (!(await isAdminViewer())) return <AdminLogin />;
  const [subjects, uploads, heartbeat] = await Promise.all([
    subjectService.listAllSubjects(),
    uploadService.list(20),
    factoryService.getHeartbeat(),
  ]);
  const rows: UploadRowDto[] = uploads.map((u) => ({
    ...u,
    createdAt: u.createdAt.toISOString(),
    finishedAt: u.finishedAt?.toISOString() ?? null,
  }));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-3xl bg-purple-brand text-white shadow-soft" aria-hidden>
          <Send className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold md:text-2xl">ส่งงานเข้าโรงงาน</h1>
          <p className="text-sm text-muted-foreground">แนบชีทจากมือถือได้เลย ไม่ต้อง AirDrop</p>
        </div>
        <Link
          href="/factory"
          className="inline-flex shrink-0 items-center gap-1 rounded-2xl border border-border px-3 py-2 text-xs text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> ห้องผลิต
        </Link>
      </div>

      <UploadForm
        subjects={subjects.map((s) => ({ code: s.code, name: s.name }))}
        uploads={rows}
        heartbeat={{ online: heartbeat.online, lastSeen: heartbeat.lastSeen?.toISOString() ?? null, quota: heartbeat.quota }}
      />
    </div>
  );
}
