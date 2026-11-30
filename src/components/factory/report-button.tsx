"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Target = "QUESTION" | "GUIDE" | "CHEATSHEET" | "ANSWER_KEY";

/** ปุ่มแจ้งข้อผิด (เฉพาะแอดมิน) — ส่งไปให้โรงงานตรวจ */
export function ReportButton({
  target,
  questionId,
  sheetId,
  exerciseId,
  withQuote = false,
}: {
  target: Target;
  questionId?: string;
  sheetId?: string;
  exerciseId?: string;
  withQuote?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [quote, setQuote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!message.trim()) {
      setError("บอกด้วยว่าผิดตรงไหน");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/factory/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          target,
          questionId,
          sheetId,
          exerciseId,
          quote: withQuote && quote.trim() ? quote.trim() : undefined,
          message: message.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        setError(json?.error ?? "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
      } else {
        setDone(true);
        router.refresh();
      }
    } catch {
      setError("ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setError(null);
          if (done) {
            setDone(false);
            setMessage("");
            setQuote("");
          }
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="ghost" className="rounded-xl text-muted-foreground">
          <Flag className="mr-1 h-3.5 w-3.5" aria-hidden /> แจ้งข้อผิด
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle>แจ้งข้อผิด</DialogTitle>
          <DialogDescription>โรงงานจะตรวจให้ แล้วให้หมิงอนุมัติก่อนแก้จริง</DialogDescription>
        </DialogHeader>
        {done ? (
          <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400" role="status">ส่งให้โรงงานตรวจแล้ว</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-message">ผิดตรงไหน</Label>
              <Textarea id="report-message" value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} rows={3} />
            </div>
            {withQuote && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="report-quote">ข้อความที่ผิด (ก๊อปมาวาง)</Label>
                <Textarea id="report-quote" value={quote} maxLength={500} onChange={(e) => setQuote(e.target.value)} rows={2} />
              </div>
            )}
            {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          </div>
        )}
        <DialogFooter>
          {!done && (
            <Button type="button" className="rounded-xl" disabled={busy} onClick={submit}>
              {busy ? "กำลังส่ง…" : "ส่ง"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
