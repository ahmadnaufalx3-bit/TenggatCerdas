import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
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

  app.post("/api/lms/sync-ical", async (req, res) => {
    try {
      const { calendarUrl, icsContent } = req.body as {
        calendarUrl?: unknown;
        icsContent?: unknown;
      };

      let rawIcs = "";

      if (typeof icsContent === "string" && icsContent.trim()) {
        if (icsContent.length > 2_500_000) {
          res.status(400).json({ error: "Ukuran file kalender .ics terlalu besar (maks. 2.5 MB)." });
          return;
        }
        rawIcs = icsContent;
      } else if (typeof calendarUrl === "string" && calendarUrl.trim()) {
        const trimmedUrl = calendarUrl.trim();
        if (trimmedUrl.length > 2000) {
          res.status(400).json({ error: "URL kalender terlalu panjang." });
          return;
        }

        let parsedUrl: URL;
        try {
          parsedUrl = new URL(trimmedUrl);
        } catch {
          res.status(400).json({ error: "Format URL kalender tidak valid." });
          return;
        }

        if (parsedUrl.protocol !== "https:") {
          res.status(400).json({ error: "URL kalender LMS harus menggunakan protokol HTTPS." });
          return;
        }

        const safeHost = await validatePublicHost(parsedUrl.hostname);
        if (!safeHost.ok) {
          res.status(400).json({ error: safeHost.reason });
          return;
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12_000);
        try {
          const upstream = await fetch(parsedUrl.toString(), {
            method: "GET",
            redirect: "error",
            signal: controller.signal,
            headers: {
              Accept: "text/calendar, text/plain, */*",
              "User-Agent": "TenggatCerdas-CalendarSync/1.0",
            },
          });

          const contentLength = Number(upstream.headers.get("content-length") || "0");
          if (contentLength > 2_500_000) {
            res.status(413).json({ error: "Berkas kalender dari LMS melebihi batas 2.5 MB." });
            return;
          }

          rawIcs = await upstream.text();
          if (rawIcs.length > 2_500_000) {
            res.status(413).json({ error: "Berkas kalender dari LMS melebihi batas 2.5 MB." });
            return;
          }

          const cfMitigated = upstream.headers.get("cf-mitigated") === "challenge";
          const looksLikeCloudflare =
            cfMitigated ||
            rawIcs.includes("cdn-cgi/challenge-platform") ||
            (rawIcs.includes("<title>Just a moment...</title>") && rawIcs.includes("_cf_chl_opt"));

          if (looksLikeCloudflare) {
            res.status(422).json({
              code: "CLOUDFLARE_BLOCKED",
              error:
                "Server CeLOE memakai perlindungan Cloudflare anti-bot sehingga menolak pengambilan otomatis dari cloud. Klik '1. Unduh .ics lewat Browser' di bawah (1 klik), lalu pilih hasilnya lewat '2. Unggah File .ics'.",
            });
            return;
          }

          if (!upstream.ok) {
            res.status(502).json({
              error: `Server LMS merespons status ${upstream.status}. Pastikan URL export calendar masih aktif atau unggah file .ics secara manual.`,
            });
            return;
          }
        } catch (fetchErr) {
          const errName = fetchErr instanceof Error ? fetchErr.name : "";
          const errMsg = fetchErr instanceof Error ? fetchErr.message : "";
          if (errName === "AbortError" || errName === "TimeoutError") {
            res.status(504).json({
              error:
                "Koneksi ke server LMS habis waktu. Server kampus mungkin membatasi akses dari cloud—Anda tetap bisa mengunduh file .ics dari CeLOE dan mengunggahnya di sini.",
            });
            return;
          }
          if (errMsg.toLowerCase().includes("redirect")) {
            res.status(502).json({
              error:
                "Server LMS mengalihkan tautan ke halaman login SSO. Buat ulang URL Export Calendar di CeLOE atau unggah file .ics secara langsung.",
            });
            return;
          }
          res.status(502).json({
            error:
              "Tidak dapat menjangkau server LMS secara langsung. Silakan unduh file .ics lewat browser Anda lalu unggah di sini.",
          });
          return;
        } finally {
          clearTimeout(timeoutId);
        }
      } else {
        res.status(400).json({
          error: "Masukkan URL kalender .ics dari CeLOE atau unggah berkas .ics terlebih dahulu.",
        });
        return;
      }

      if (!rawIcs.includes("BEGIN:VCALENDAR")) {
        const looksLikeHtml =
          rawIcs.trim().toLowerCase().startsWith("<!doctype") ||
          rawIcs.trim().toLowerCase().startsWith("<html");
        res.status(422).json({
          error: looksLikeHtml
            ? "Tautan mengembalikan halaman web/login, bukan data kalender .ics. Pastikan Anda menyalin 'Calendar URL' (bukan link halaman biasa) atau unggah file .ics."
            : "Isi berkas bukan format kalender iCalendar (.ics) yang valid.",
        });
        return;
      }

      const events = parseIcalEvents(rawIcs, Date.now());
      res.json({
        events,
        fetchedAtIso: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal memproses kalender LMS.";
      res.status(500).json({ error: msg });
    }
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

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.toLowerCase();
  if (net.isIPv4(ip)) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("::ffff:")) {
      return isPrivateOrReservedIpv4(ip.slice("::ffff:".length));
    }
    if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
      return true;
    }
    return false;
  }
  return true;
}

async function validatePublicHost(
  hostname: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const host = hostname.trim().toLowerCase();
  if (!host) {
    return { ok: false, reason: "Hostname URL kalender tidak valid." };
  }
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    net.isIP(host) !== 0
  ) {
    return { ok: false, reason: "Alamat host lokal atau IP langsung tidak diizinkan." };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      return { ok: false, reason: "Domain LMS tidak dapat ditemukan." };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { ok: false, reason: "Alamat tujuan berada di jaringan privat yang diblokir." };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "Gagal memverifikasi domain server LMS." };
  }
}

function unescapeIcalText(raw: string): string {
  return raw
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parseIcalDate(value: string, tzid?: string): string | null {
  const clean = value.trim();
  const utcMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, m, d, hh, mm, ss] = utcMatch;
    const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss)));
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  const localDtMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (localDtMatch) {
    const [, y, m, d, hh, mm, ss] = localDtMatch;
    // Default Moodle Indonesia timezone offset +07:00 unless explicit TZID is UTC
    const offsetHours = tzid && tzid.toUpperCase().includes("UTC") ? 0 : 7;
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh) - offsetHours, Number(mm), Number(ss));
    const dt = new Date(ms);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  const dateOnlyMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch;
    // All-day LMS calendar date: default to 23:59 WIB (+07:00)
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d), 23 - 7, 59, 0);
    const dt = new Date(ms);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
  }

  const fallback = new Date(clean);
  return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
}

function extractSafeHttpsUrl(raw?: string): string {
  if (!raw) return "";
  const match = raw.match(/https?:\/\/[^\s"'<>]+/i);
  if (!match) return "";
  try {
    const u = new URL(match[0]);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : "";
  } catch {
    return "";
  }
}

interface ParsedIcalEvent {
  eventKey: string;
  title: string;
  notes: string;
  courseCode: string;
  deadlineIso: string;
  lmsUrl: string;
}

function parseIcalEvents(rawIcs: string, nowMs: number): ParsedIcalEvent[] {
  const unfolded = rawIcs.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  const events: ParsedIcalEvent[] = [];
  let inEvent = false;
  let current: Record<string, { value: string; params: string }> = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "BEGIN:VEVENT") {
      inEvent = true;
      current = {};
      continue;
    }
    if (trimmed === "END:VEVENT") {
      inEvent = false;
      const rawSummary = unescapeIcalText(current.SUMMARY?.value || "");
      // Skip pure "opens" events so only actual deadlines/close events become tasks
      if (rawSummary && !/\s+opens$/i.test(rawSummary)) {
        const dtStartProp = current.DTSTART;
        const dtEndProp = current.DTEND;
        const dueProp = current.DUE;

        const parseProp = (prop?: { value: string; params: string }) => {
          if (!prop) return null;
          const tzMatch = prop.params.match(/TZID=([^;:]+)/i);
          return parseIcalDate(prop.value, tzMatch?.[1]);
        };

        const startIso = parseProp(dtStartProp);
        const endIso = parseProp(dtEndProp);
        const dueIso = parseProp(dueProp);
        const deadlineIso = dueIso || endIso || startIso;

        if (deadlineIso) {
          const deadlineMs = new Date(deadlineIso).getTime();
          // Keep upcoming events & recent 14 days
          if (deadlineMs >= nowMs - 14 * 86_400_000) {
            const cleanTitle = rawSummary
              .replace(/\s+is due$/i, "")
              .replace(/\s+closes$/i, " (Batas Akhir)")
              .trim()
              .slice(0, 220);

            const rawDesc = stripHtmlTags(unescapeIcalText(current.DESCRIPTION?.value || ""));
            const rawCategories = unescapeIcalText(current.CATEGORIES?.value || "");
            const courseCode = rawCategories.split(",")[0]?.trim().slice(0, 80) || "";
            const urlFromProp = extractSafeHttpsUrl(unescapeIcalText(current.URL?.value || ""));
            const urlFromDesc = extractSafeHttpsUrl(rawDesc);
            const uid = unescapeIcalText(current.UID?.value || "");

            const eventKey = crypto
              .createHash("sha256")
              .update(uid || `${cleanTitle}|${courseCode}|${deadlineIso}`)
              .digest("hex")
              .slice(0, 20);

            events.push({
              eventKey,
              title: cleanTitle || "Tugas LMS CeLOE",
              notes: rawDesc.slice(0, 1500),
              courseCode,
              deadlineIso,
              lmsUrl: urlFromProp || urlFromDesc,
            });
          }
        }
      }
      current = {};
      continue;
    }

    if (!inEvent || !line) continue;
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;

    const left = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const semiIdx = left.indexOf(";");
    const propName = (semiIdx >= 0 ? left.slice(0, semiIdx) : left).toUpperCase();
    const params = semiIdx >= 0 ? left.slice(semiIdx + 1) : "";

    current[propName] = { value, params };
  }

  events.sort((a, b) => new Date(a.deadlineIso).getTime() - new Date(b.deadlineIso).getTime());
  return events.slice(0, 100);
}
