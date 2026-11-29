"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { factoryPost } from "@/components/factory/job-actions";

type Part = "guide" | "cheatsheet" | "answerKey" | "questions";
type Status = "DRAFT" | "PUBLISHED" | "ARCHIVED" | null;

/** แถบอนุมัติ/ไม่ผ่าน ของแต่ละส่วนในหน้าตัวอย่างร่าง */
export function PartReview({ jobId, part, status }: { jobId: string; part: Part; status: Status }) {
  const router = useRouter();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  if (status === "PUBLISHED") return <Badge className="self-start">อนุมัติแล้ว — ขึ้นเว็บแล้ว</Badge>;
  if (status !== "DRAFT") return <Badge variant="outline" className="self-start">ไม่มีร่าง</Badge>;

  const send = async (action: "approve" | "reject") => {
    setBusy(true);
    const ok = await factoryPost(jobId, action, action === "approve" ? { part } : { part, note: note || undefined });
    setBusy(false);
    if (ok) {
      toast.success(action === "approve" ? "อนุมัติแล้ว" : "ส่งให้ Mac ผลิตส่วนนี้ใหม่แล้ว");
      setRejecting(false);
      setNote("");
      router.refresh();
    }
  };

  return (
    <div className="no-print flex flex-col gap-2 rounded-2xl border border-dashed p-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" className="rounded-xl" disabled={busy} onClick={() => send("approve")}>
          <Check className="mr-1 h-3.5 w-3.5" aria-hidden /> อนุมัติ
        </Button>
        <Button size="sm" variant="outline" className="rounded-xl" disabled={busy} onClick={() => setRejecting((v) => !v)}>
          <X className="mr-1 h-3.5 w-3.5" aria-hidden /> ไม่ผ่าน
        </Button>
      </div>
      {rejecting && (
        <div className="flex flex-col gap-2">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="เหตุผล (ไม่ใส่ก็ได้) เช่น ขาดสูตรหาพื้นที่ / ข้อ 4 เฉลยผิด"
            className="min-h-16 rounded-2xl text-sm"
            maxLength={500}
          />
          <Button size="sm" variant="destructive" className="self-start rounded-xl" disabled={busy} onClick={() => send("reject")}>
            ส่งกลับไปผลิตใหม่
          </Button>
        </div>
      )}
    </div>
  );
}
