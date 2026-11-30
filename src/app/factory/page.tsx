import { Factory } from "lucide-react";
import { AdminLogin } from "@/components/admin/admin-login";
import { FactoryBoard } from "@/components/factory/job-list";
import { factoryService } from "@/server/factory/factory-service";
import { reportService } from "@/server/factory/report-service";
import { isAdminViewer } from "@/server/factory/viewer";

export const dynamic = "force-dynamic";
export const metadata = { title: "โรงงาน" };

/** หน้าโรงงาน: สถานะ Mac, งานที่กำลังผลิต, รอตัดสิน, ร่างรออนุมัติ, แจ้งข้อผิด, กฎ (แอดมินเท่านั้น) */
export default async function FactoryPage() {
  if (!(await isAdminViewer())) return <AdminLogin />;
  const [jobs, heartbeat, reports, pendingRules] = await Promise.all([
    factoryService.listJobs(),
    factoryService.getHeartbeat(),
    reportService.list(),
    factoryService.listPendingRuleRequests(),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-3xl bg-purple-brand text-white shadow-soft" aria-hidden>
          <Factory className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-xl font-semibold md:text-2xl">โรงงานผลิตสื่อ</h1>
          <p className="text-sm text-muted-foreground">สแกนชีท → สรุป · ชีท 1 หน้า · เฉลย · ข้อสอบ (รีเฟรชเองทุก 30 วิ)</p>
        </div>
      </div>
      <FactoryBoard
        jobs={jobs.map((j) => ({ ...j, updatedAt: j.updatedAt.toISOString() }))}
        heartbeat={{ ...heartbeat, lastSeen: heartbeat.lastSeen?.toISOString() ?? null }}
        reports={reports.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() }))}
        pendingRules={pendingRules.map((p) => ({ id: p.id, kind: p.kind as "ADD_RULE" | "REMOVE_RULE", part: p.part, note: p.note }))}
      />
    </div>
  );
}
