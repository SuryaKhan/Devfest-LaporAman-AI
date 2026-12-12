import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(__dirname, ".uploads");
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_CATEGORIES = [
  "Jalan Berlubang",
  "Lampu Jalan Mati",
  "Drainase Tersumbat",
  "Trotoar Rusak",
  "Rambu Lalu Lintas",
  "Fasilitas Umum Lainnya",
];

const ALLOWED_PRIORITIES = ["tinggi", "sedang", "rendah"];

const ALLOWED_DEPARTMENTS = [
  "Dinas Bina Marga",
  "Dinas Perhubungan",
  "Dinas Sumber Daya Air",
  "Dinas Pertamanan & Penerangan",
  "Dinas Cipta Karya",
];

interface AnalyzeDamageBody {
  imageBase64?: string;
  mimeType?: string;
  locationName?: string;
  citizenNote?: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));
  app.use("/uploads", express.static(UPLOADS_DIR));

  app.get("/api/public-config", (_req, res) => {
    res.json({
      googleMapsApiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || "",
    });
  });

  app.post("/api/upload-image", (req, res) => {
    try {
      const { imageBase64, mimeType } = (req.body || {}) as {
        imageBase64?: string;
        mimeType?: string;
      };
      if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
        return res.status(400).json({ error: "Missing image payload." });
      }
      const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      const buffer = Buffer.from(cleanBase64, "base64");
      if (buffer.length > 8 * 1024 * 1024) {
        return res.status(413).json({ error: "Image exceeds 8MB limit." });
      }
      const filename = `rep-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      return res.json({ url: `/uploads/${filename}` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to save image.";
      return res.status(500).json({ error: message });
    }
  });

  app.post("/api/analyze-damage", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: "GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.",
        });
      }

      const body = (req.body || {}) as AnalyzeDamageBody;
      const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
      const mimeType = typeof body.mimeType === "string" && body.mimeType.startsWith("image/")
        ? body.mimeType
        : "image/jpeg";
      const locationName = typeof body.locationName === "string" ? body.locationName.slice(0, 160) : "";
      const citizenNote = typeof body.citizenNote === "string" ? body.citizenNote.slice(0, 600) : "";

      if (!imageBase64 && !citizenNote) {
        return res.status(400).json({
          error: "Provide either an infrastructure image or a written description to analyze.",
        });
      }

      const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];

      if (imageBase64) {
        const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
        parts.push({
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        });
      }

      parts.push({
        text: [
          "Analyze this urban public infrastructure report for a municipal Command Center in Indonesia.",
          locationName ? `Reported location: ${locationName}` : "",
          citizenNote ? `Citizen note: ${citizenNote}` : "",
          "Provide concise, objective Indonesian technical findings, classify into the closest category, determine priority ('tinggi', 'sedang', or 'rendah') based on public safety hazard, and recommend the municipal department.",
        ]
          .filter(Boolean)
          .join("\n"),
      });

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction:
            "You are a municipal infrastructure triage engineer for LaporAman AI. Respond strictly in valid JSON matching the requested schema. Keep descriptions concise, objective, and in Indonesian.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: "Short descriptive title of the damage in Indonesian (max 90 characters).",
              },
              category: {
                type: Type.STRING,
                description: `Must be one of: ${ALLOWED_CATEGORIES.join(", ")}`,
              },
              priority: {
                type: Type.STRING,
                description: "Urgency level: 'tinggi', 'sedang', or 'rendah'.",
              },
              aiAnalysis: {
                type: Type.STRING,
                description: "Objective technical inspection summary in Indonesian (2-3 sentences).",
              },
              aiReason: {
                type: Type.STRING,
                description: "Short rationale explaining why this urgency priority was assigned.",
              },
              suggestedDepartment: {
                type: Type.STRING,
                description: `Must be one of: ${ALLOWED_DEPARTMENTS.join(", ")}`,
              },
            },
            required: ["title", "category", "priority", "aiAnalysis", "aiReason", "suggestedDepartment"],
          },
        },
      });

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;

      const category = ALLOWED_CATEGORIES.includes(String(parsed.category))
        ? String(parsed.category)
        : "Fasilitas Umum Lainnya";

      const priority = ALLOWED_PRIORITIES.includes(String(parsed.priority).toLowerCase())
        ? String(parsed.priority).toLowerCase()
        : "sedang";

      const suggestedDepartment = ALLOWED_DEPARTMENTS.includes(String(parsed.suggestedDepartment))
        ? String(parsed.suggestedDepartment)
        : "Dinas Bina Marga";

      return res.json({
        title: String(parsed.title || "Kerusakan Infrastruktur Publik").slice(0, 140),
        category,
        priority,
        aiAnalysis: String(parsed.aiAnalysis || "Terdeteksi potensi kerusakan fasilitas publik yang memerlukan inspeksi lapangan.").slice(0, 1200),
        aiReason: String(parsed.aiReason || "Membutuhkan verifikasi petugas teknis sesuai tingkat risiko lalu lintas.").slice(0, 500),
        suggestedDepartment,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to analyze infrastructure report.";
      console.error("AI analysis error:", message);
      return res.status(500).json({ error: message });
    }
  });

  app.get("/api/reverse-geocode", async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return res.status(400).json({ error: "Invalid latitude or longitude coordinates." });
      }

      const mapsApiKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY;
      if (!mapsApiKey) {
        return res.status(500).json({ error: "Google Maps API key is not configured." });
      }

      const url = new URL("https://geocode.googleapis.com/v4/geocode/location");
      url.searchParams.append("location.latitude", String(lat));
      url.searchParams.append("location.longitude", String(lng));
      url.searchParams.append("languageCode", "id");

      const geoResp = await fetch(url.toString(), {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": mapsApiKey,
          "X-Goog-FieldMask": "results.placeId,results.formattedAddress,results.addressComponents",
          "X-Goog-Maps-Solution-ID": "gmp_mcp_codeassist_v1_aistudio",
        },
      });

      const geoJson = (await geoResp.json()) as {
        results?: Array<{
          formattedAddress?: string;
          addressComponents?: Array<{ longText?: string; types?: string[] }>;
        }>;
        error?: { status?: string; message?: string };
      };

      if (geoResp.status === 429 || geoJson?.error?.status === "RESOURCE_EXHAUSTED") {
        return res.status(429).json({
          status: "RESOURCE_EXHAUSTED",
          error: geoJson?.error?.message || "Google Maps Geocoding quota exceeded.",
        });
      }

      if (!geoResp.ok) {
        return res.status(geoResp.status).json({
          error: geoJson?.error?.message || "Reverse geocoding request failed.",
        });
      }

      const first = geoJson.results?.[0];
      if (!first) {
        return res.json({ locationName: "", district: "" });
      }

      const components = first.addressComponents || [];
      const routeComp = components.find((c) => c.types?.includes("route"))?.longText || "";
      const streetNum = components.find((c) => c.types?.includes("street_number"))?.longText || "";
      const sublocality =
        components.find((c) => c.types?.includes("sublocality_level_1") || c.types?.includes("sublocality"))?.longText || "";
      const city =
        components.find((c) => c.types?.includes("administrative_area_level_2") || c.types?.includes("locality"))?.longText || "";

      const streetLine = [routeComp, streetNum ? `No. ${streetNum}` : ""].filter(Boolean).join(" ").trim();
      const locationName = streetLine || (first.formattedAddress?.split(",")[0] || "").trim();
      const district = [sublocality, city].filter(Boolean).join(", ").trim();

      return res.json({
        locationName: locationName.slice(0, 160),
        district: district.slice(0, 80),
        formattedAddress: first.formattedAddress || "",
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Reverse geocoding failed.";
      return res.status(500).json({ error: message });
    }
  });

  app.post("/api/trend-summary", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({ error: "GEMINI_API_KEY is not configured on the server." });
      }

      const { reports } = (req.body || {}) as {
        reports?: Array<{
          category: string;
          priority: string;
          status: string;
          district: string;
          supportCount: number;
        }>;
      };

      if (!Array.isArray(reports) || reports.length === 0) {
        return res.status(400).json({ error: "Provide at least one report to summarize trends." });
      }

      const compactInput = reports.slice(0, 80).map((r) => ({
        category: String(r.category || "").slice(0, 50),
        priority: String(r.priority || "").slice(0, 16),
        status: String(r.status || "").slice(0, 20),
        district: String(r.district || "").slice(0, 60),
        supportCount: Number(r.supportCount || 0),
      }));

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Analyze these municipal infrastructure report statistics (in JSON) and produce an actionable Indonesian executive trend summary for the city Command Center:\n${JSON.stringify(compactInput)}`,
        config: {
          systemInstruction:
            "You are a municipal urban infrastructure data analyst. Return strictly valid JSON in Indonesian.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: "Concise 1-sentence executive insight in Indonesian.",
              },
              hotspotDistricts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Top 2-3 districts needing immediate attention.",
              },
              topRecommendation: {
                type: Type.STRING,
                description: "Concrete crew or budget prioritization recommendation in Indonesian.",
              },
              summaryText: {
                type: Type.STRING,
                description: "2-3 sentences summarizing category trends, high-urgency backlog, and citizen support hotspots.",
              },
            },
            required: ["headline", "hotspotDistricts", "topRecommendation", "summaryText"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as Record<string, unknown>;
      return res.json({
        headline: String(parsed.headline || "Ringkasan Tren Infrastruktur Kota"),
        hotspotDistricts: Array.isArray(parsed.hotspotDistricts)
          ? parsed.hotspotDistricts.map((x) => String(x)).slice(0, 5)
          : [],
        topRecommendation: String(parsed.topRecommendation || "Prioritaskan penanganan laporan urgensi tinggi dengan dukungan warga tertinggi."),
        summaryText: String(parsed.summaryText || "Distribusi laporan menunjukkan kebutuhan inspeksi berkala pada koridor utama."),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to generate trend summary.";
      return res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });

    if (process.env.DISABLE_HMR === "true") {
      app.get("/@vite/client", async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest("/@vite/client");
          if (!transformed) return next();
          const safeCode = transformed.code.replace(
            /const transport = normalizeModuleRunnerTransport\([\s\S]*?\)\s*;\s*(?=let willUnload = false;)/,
            "const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\n",
          );
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-store");
          return res.send(safeCode);
        } catch (err) {
          return next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`LaporAman AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
