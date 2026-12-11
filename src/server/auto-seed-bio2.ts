import { db } from "@/lib/db";
import { BIO2_GUIDE_TITLE, BIO2_STUDY_GUIDE_MD } from "@/data/bio2-study-guide";
import BIO2_SET from "@/data/bio2-questions.json";

/**
 * ชีววิทยา 2 บทที่ 1 (สารพันธุกรรมและความหลากหลาย) — ชีตสรุป + ชุดข้อสอบ 77 ข้อ ลงวิชา ว32241
 * เว็บสร้าง/อัปเดตเองตอนมีคนเปิดหน้าวิชา/ชีตสรุป/ข้อสอบ (รันบน Vercel ได้โดยไม่ต้องต่อ DB เอง)
 * แก้ข้อสอบ: แก้ไฟล์ bio2-questions.json แล้วเพิ่ม "version" | แก้ชีต: แก้ bio2-study-guide.ts
 */
export const BIO2_SUBJECT_CODE = "ว32241";
export const BIO2_SET_ID_PREFIX = "bio2-ch1-";
export const BIO2_SET_ID = "bio2-ch1-set-1";

type SetData = {
  version: number;
  title: { th: string; en?: string };
  description: string;
  recommendedMinutes: number;
  difficulty: string;
  questions: Array<{
    prompt: string;
    options: Array<{ key: string; text: string }>;
    answer: { correctKey: string };
    explanation: string;
    points: number;
    sortOrder: number;
    imageKey?: string;
  }>;
};

const GUIDE_HEADING = `# ${BIO2_GUIDE_TITLE}`;
const TOPIC_TITLE_TH = "บทที่ 1 สารพันธุกรรมและความหลากหลาย";

let isSeeding = false;
let hasSeededSuccessfully = false;

export function isBio2SetId(setId: string): boolean {
  return setId.startsWith(BIO2_SET_ID_PREFIX);
}

export async function ensureBio2Content(): Promise<void> {
  if (hasSeededSuccessfully || isSeeding) return;
  isSeeding = true;
  try {
    const subject = await db.subject.findUnique({
      where: { code: BIO2_SUBJECT_CODE },
      include: { studyGuide: true },
    });
    if (!subject) return; // ยังไม่มีวิชา — ไม่สร้างวิชาเอง

    // ชีตสรุป: สร้างถ้ายังไม่มี / อัปเดตถ้าเป็นชีตของเราเองแต่เนื้อหาเก่า
    const guide = subject.studyGuide;
    if (!guide || !guide.content.trim()) {
      await db.studyGuide.upsert({
        where: { subjectId: subject.id },
        create: { subjectId: subject.id, content: BIO2_STUDY_GUIDE_MD },
        update: { content: BIO2_STUDY_GUIDE_MD },
      });
    } else if (guide.content.startsWith(GUIDE_HEADING) && guide.content !== BIO2_STUDY_GUIDE_MD) {
      await db.studyGuide.update({
        where: { subjectId: subject.id },
        data: { content: BIO2_STUDY_GUIDE_MD },
      });
    }

    // หาหัวข้อของเรา (ถ้าซ้ำจากการ seed พร้อมกันหลาย instance → เก็บอันแรก ย้ายชุดข้อสอบมา แล้วลบที่ซ้ำ)
    const topics = await db.topic.findMany({
      where: { subjectId: subject.id, title: { path: ["th"], equals: TOPIC_TITLE_TH } },
      orderBy: { createdAt: "asc" },
    });
    let topic = topics[0] ?? null;
    if (topic && topics.length > 1) {
      const dupIds = topics.slice(1).map((t) => t.id);
      await db.questionSet.updateMany({ where: { topicId: { in: dupIds } }, data: { topicId: topic.id } });
      await db.sourceDocument.updateMany({ where: { topicId: { in: dupIds } }, data: { topicId: topic.id } });
      await db.topic.deleteMany({ where: { id: { in: dupIds } } });
    }
    if (!topic) {
      topic = await db.topic.create({
        data: {
          subjectId: subject.id,
          title: { th: TOPIC_TITLE_TH, en: "Heredity and Genetic Material" },
          sortOrder: 1,
          status: "PUBLISHED",
        },
      });
    }

    await ensureSet(BIO2_SET_ID, BIO2_SET as SetData, subject.id, topic.id);
    hasSeededSuccessfully = true;
  } catch (error) {
    console.warn("[auto-seed-bio2] Seeding encountered warning:", error);
  } finally {
    isSeeding = false;
  }
}

function questionRows(setId: string, data: SetData) {
  return data.questions.map((q) => ({
    setId,
    type: "MCQ" as const,
    prompt: q.prompt,
    imageKey: q.imageKey ?? null,
    options: q.options as never,
    answer: { kind: "MCQ", correctKeys: [q.answer.correctKey], correctKey: q.answer.correctKey },
    explanation: q.explanation,
    points: q.points,
    sortOrder: q.sortOrder,
  }));
}

function difficultyOf(data: SetData) {
  return data.difficulty === "HARD" || data.difficulty === "EASY" ? data.difficulty : "MEDIUM";
}

async function ensureSet(id: string, data: SetData, subjectId: string, topicId: string) {
  try {
    const existing = await db.questionSet.findUnique({
      where: { id },
      include: { _count: { select: { questions: true } } },
    });
    if (existing && existing.version >= data.version && existing._count.questions === data.questions.length) {
      return;
    }

    if (!existing) {
      const term = await db.examTerm.findFirst({ where: { status: "ACTIVE" } });
      await db.$transaction(async (tx) => {
        await tx.questionSet.create({
          data: {
            id,
            title: data.title as never,
            description: data.description,
            version: data.version,
            subjectId,
            topicId,
            termId: term?.id ?? null,
            difficulty: difficultyOf(data),
            recommendedMinutes: data.recommendedMinutes,
            status: "PUBLISHED",
            revealMode: "AFTER_EACH",
            shuffleQuestions: true,
            shuffleOptions: true,
          },
        });
        await tx.question.createMany({ data: questionRows(id, data) });
      });
      return;
    }

    // เวอร์ชันเก่า → แทนข้อทั้งหมด (updateMany ล็อกแถวไว้ instance อื่นจะได้ไม่ทำซ้ำ)
    await db.$transaction(async (tx) => {
      const claimed = await tx.questionSet.updateMany({
        where: { id, version: existing.version },
        data: {
          title: data.title as never,
          description: data.description,
          version: data.version,
          difficulty: difficultyOf(data),
          recommendedMinutes: data.recommendedMinutes,
        },
      });
      if (claimed.count === 0) return;
      await tx.question.deleteMany({ where: { setId: id } });
      await tx.question.createMany({ data: questionRows(id, data) });
    });
  } catch (error) {
    // อีก instance อาจสร้างไปพร้อมกันแล้ว (id ชน) — ไม่เป็นไร
    console.warn(`[auto-seed-bio2] set ${id}:`, error);
  }
}
