"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** เรียก API ของโรงงาน แล้วรีเฟรชหน้า — คืน true ถ้าสำเร็จ */
export async function factoryPost(jobId: string, action: string, body: unknown = {}): Promise<boolean> {
  const res = await fetch(`/api/factory/jobs/${jobId}/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    toast.error(json?.error ?? "ทำรายการไม่สำเร็จ");
    return false;
  }
  return true;
}

/** ปุ่มของงานที่รอหมิงตัดสิน: ลองใหม่ (โมเดลใหญ่ + หมายเหตุ) / ทิ้ง */
export function JobActions({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (action: "retry" | "discard") => {
    if (action === "discard" && !window.confirm("ทิ้งงานนี้? ร่างที่ยังไม่อนุมัติจะถูกเก็บเข้ากรุ")) return;
    setBusy(true);
    const ok = await factoryPost(jobId, action, action === "retry" ? { useBigModel: true, note: note || undefined } : {});
    setBusy(false);
    if (ok) {
      toast.success(action === "retry" ? "ส่งให้ Mac ลองใหม่แล้ว" : "ทิ้งงานแล้ว");
      setNote("");
      router.refresh();
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="หมายเหตุให้ AI (ไม่ใส่ก็ได้) เช่น ข้อ 7 ใช้สูตรผิด"
        className="min-h-16 rounded-2xl text-sm"
        maxLength={500}
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="rounded-xl" disabled={busy} onClick={() => run("retry")}>
          <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden /> ลองใหม่ (โมเดลใหญ่)
        </Button>
        <Button size="sm" variant="outline" className="rounded-xl" disabled={busy} onClick={() => run("discard")}>
          <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden /> ทิ้ง
        </Button>
      </div>
    </div>
  );
}
