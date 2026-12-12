import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY belum tersedia di server. Silakan periksa panel Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getFriendlyErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("GEMINI_API_KEY belum tersedia")) {
    return { status: 500, message: raw };
  }
  if (raw.includes("403") || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message:
        "Kunci API Gemini tidak valid atau ditolak. Periksa pengaturan kunci API di Settings > Secrets.",
    };
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Batas kuota Gemini API sementara tercapai. Silakan coba lagi beberapa saat lagi.",
    };
  }
  return {
    status: 500,
    message: raw || "Terjadi kesalahan saat memproses permintaan AI.",
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "22mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/ai/extract-tasks", async (req, res) => {
    try {
      const {
        text,
        fileBase64,
        fileMimeType,
        imageBase64,
        imageMimeType,
        referenceIso,
        timezone,
      } = req.body as {
        text?: string;
        fileBase64?: string;
        fileMimeType?: string;
        imageBase64?: string;
        imageMimeType?: string;
        referenceIso?: string;
        timezone?: string;
      };

      const attachmentBase64 = fileBase64 || imageBase64;
      const attachmentMimeType = fileMimeType || imageMimeType;

      const cleanText = (text ?? "").trim();
      if (!cleanText && !attachmentBase64) {
        res.status(400).json({
          error: "Masukkan teks catatan/chat atau unggah PDF/screenshot LMS terlebih dahulu.",
        });
        return;
      }

      const ai = getGeminiClient();
      const nowRef = referenceIso || new Date().toISOString();
      const tz = timezone || "Asia/Jakarta";

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (attachmentBase64 && attachmentMimeType) {
        parts.push({
          inlineData: {
            mimeType: attachmentMimeType,
            data: attachmentBase64,
          },
        });
      }

      parts.push({
        text: `Waktu referensi saat ini: ${nowRef} (Zona waktu pengguna: ${tz}).
Analisis input (bisa berupa teks chat, screenshot, atau PDF dashboard LMS kampus seperti CeLOE Telkom University).
Lakukan dua ekstraksi terstruktur dalam Bahasa Indonesia:
1. "courses": Jika ada daftar mata kuliah (Course overview / My courses), ekstrak semua mata kuliah lengkap dengan nama mata kuliah yang bersih, kode kelas/kurikulum (mis. "SS1TK-07-REG-02 [ORN]"), nama dosen pengampu (jika terlihat), defaultPriority ("Kritis", "Tinggi", "Sedang", "Rendah"), dan lmsUrl (gunakan URL spesifik jika terlihat di dokumen, atau "https://lms.telkomuniversity.ac.id/my/" jika berasal dari LMS Telkom University, atau string kosong jika bukan dari LMS). Jika tidak ada mata kuliah di input, kembalikan array kosong [].
2. "tasks": Ekstrak semua tugas, kuis, pengumpulan proyek, dan jadwal tenggat (termasuk dari bagian Timeline / Upcoming events LMS maupun teks chat).
   - Jika ada tanggal/jam relatif ("besok jam 5 sore", "malam ini jam 23.59", "2 jam lagi"), hitung ISO 8601 lengkap secara akurat terhadap waktu referensi (${nowRef}).
   - Jika tugas berasal dari salah satu mata kuliah yang ditemukan, isi "courseName" dan "courseCode" persis sama dengan entri di "courses", dan set category ke "Kuliah".
   - Jika ada tautan aktivitas/tugas spesifik terlihat, isi "lmsUrl", jika tidak biarkan string kosong "".
   - Pecah setiap tugas menjadi 2 sampai 4 langkah kecil ("microTasks") yang langsung bisa dikerjakan.
   - Tentukan cadence pengingat: "intensif" untuk kritis/mendesak, "berkala" untuk mendekat, "standar" untuk jangka panjang.

Input teks pengguna:
${cleanText || "(Analisis penuh dari dokumen PDF atau gambar LMS terlampir)"}`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction:
            "Anda adalah asisten akademik dan manajemen waktu mahasiswa yang sangat teliti membaca dokumen LMS (seperti Moodle/CeLOE), screenshot jadwal, dan catatan tugas. Selalu keluarkan JSON valid sesuai skema dalam Bahasa Indonesia.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: "Ringkasan singkat mata kuliah dan tumpukan deadline yang ditemukan.",
              },
              overloadWarning: {
                type: Type.STRING,
                description:
                  "Peringatan jika ada bentrok waktu atau deadline terlalu berdekatan, atau string kosong jika aman.",
              },
              courses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    code: { type: Type.STRING },
                    lecturer: { type: Type.STRING },
                    lmsUrl: { type: Type.STRING },
                    defaultPriority: {
                      type: Type.STRING,
                      description: "Pilih salah satu: Kritis, Tinggi, Sedang, Rendah",
                    },
                  },
                  required: ["name", "code", "lecturer", "lmsUrl", "defaultPriority"],
                },
              },
              tasks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    notes: { type: Type.STRING },
                    category: {
                      type: Type.STRING,
                      description: "Pilih salah satu: Kuliah, Kerja, Proyek, Pribadi",
                    },
                    courseName: { type: Type.STRING },
                    courseCode: { type: Type.STRING },
                    lmsUrl: { type: Type.STRING },
                    priority: {
                      type: Type.STRING,
                      description: "Pilih salah satu: Kritis, Tinggi, Sedang, Rendah",
                    },
                    deadlineIso: {
                      type: Type.STRING,
                      description: "Timestamp ISO 8601 lengkap dengan offset zona waktu atau Z.",
                    },
                    estimatedMinutes: { type: Type.INTEGER },
                    cadence: {
                      type: Type.STRING,
                      description: "Pilih salah satu: intensif, berkala, standar",
                    },
                    microTasks: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: [
                    "title",
                    "notes",
                    "category",
                    "courseName",
                    "courseCode",
                    "lmsUrl",
                    "priority",
                    "deadlineIso",
                    "estimatedMinutes",
                    "cadence",
                    "microTasks",
                  ],
                },
              },
            },
            required: ["summary", "overloadWarning", "courses", "tasks"],
          },
        },
      });

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson);
      res.json(parsed);
    } catch (err) {
      const { status, message } = getFriendlyErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/optimize-schedule", async (req, res) => {
    try {
      const { tasks, referenceIso, workStartHour, workEndHour } = req.body as {
        tasks: Array<{
          id: string;
          title: string;
          category: string;
          priority: string;
          deadlineIso: string;
          estimatedMinutes: number;
          pendingMicroTasksCount: number;
        }>;
        referenceIso: string;
        workStartHour?: number;
        workEndHour?: number;
      };

      if (!Array.isArray(tasks) || tasks.length === 0) {
        res.status(400).json({ error: "Tidak ada tugas aktif untuk dijadwalkan ulang." });
        return;
      }

      const ai = getGeminiClient();
      const startHour = workStartHour ?? 8;
      const endHour = workEndHour ?? 22;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Waktu saat ini: ${referenceIso}.
Jam fokus efektif harian pengguna: pukul ${startHour}:00 hingga ${endHour}:00.
Berikut daftar tugas aktif yang menumpuk (JSON):
${JSON.stringify(tasks, null, 2)}

Tugas Anda:
1. Deteksi bentrokan deadline atau beban kerja berlebih (overload).
2. Susun blok waktu (timeBlocks) berurutan mulai dari waktu saat ini agar tugas paling mendesak selesai sebelum deadline-nya, lengkap dengan saran fokus spesifik per blok.
3. Berikan ringkasan strategi eksekusi yang menenangkan dan realistis dalam Bahasa Indonesia.`,
        config: {
          systemInstruction:
            "Anda adalah perencana jadwal eksekusi tugas berbasis AI. Berikan blok waktu berurutan yang realistis dan bebas bentrok dalam JSON valid.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              overloadWarnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              timeBlocks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    taskId: { type: Type.STRING },
                    taskTitle: { type: Type.STRING },
                    category: { type: Type.STRING },
                    startIso: { type: Type.STRING },
                    endIso: { type: Type.STRING },
                    durationMinutes: { type: Type.INTEGER },
                    focusAdvice: { type: Type.STRING },
                  },
                  required: [
                    "taskId",
                    "taskTitle",
                    "category",
                    "startIso",
                    "endIso",
                    "durationMinutes",
                    "focusAdvice",
                  ],
                },
              },
            },
            required: ["summary", "overloadWarnings", "timeBlocks"],
          },
        },
      });

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson);
      res.json({
        ...parsed,
        generatedAtIso: new Date().toISOString(),
      });
    } catch (err) {
      const { status, message } = getFriendlyErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/ai/smart-nudge", async (req, res) => {
    try {
      const { taskTitle, category, remainingMinutes, estimatedMinutes, pendingMicroTasks } =
        req.body as {
          taskTitle: string;
          category: string;
          remainingMinutes: number;
          estimatedMinutes: number;
          pendingMicroTasks: string[];
        };

      if (!taskTitle) {
        res.status(400).json({ error: "Judul tugas wajib diisi." });
        return;
      }

      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Buat pesan pengingat pintar berbasis waktu untuk tugas berikut:
- Judul: ${taskTitle}
- Kategori: ${category}
- Sisa waktu menuju deadline: ${remainingMinutes} menit (jika negatif berarti sudah lewat)
- Estimasi pengerjaan tersisa: ${estimatedMinutes} menit
- Langkah tersisa: ${pendingMicroTasks.length > 0 ? pendingMicroTasks.join("; ") : "Finalisasi & kumpulkan"}

Buat judul notifikasi singkat, isi pengingat yang empatik namun tegas sesuai urgensi waktu, serta 1 langkah eksekusi pertama (<= 15 kata) agar pengguna langsung bergerak.`,
        config: {
          systemInstruction:
            "Anda adalah sistem notifikasi pengingat deadline pintar. Buat pesan pengingat Bahasa Indonesia yang singkat, taktis, dan bebas kepanikan.",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              nudgeTitle: { type: Type.STRING },
              nudgeBody: { type: Type.STRING },
              immediateStep: { type: Type.STRING },
            },
            required: ["nudgeTitle", "nudgeBody", "immediateStep"],
          },
        },
      });

      const rawJson = (response.text ?? "{}").trim();
      res.json(JSON.parse(rawJson));
    } catch (err) {
      const { status, message } = getFriendlyErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`TenggatCerdas server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
