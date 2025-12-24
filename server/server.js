import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import axios from "axios";
import { GoogleGenAI } from "@google/genai"; // ✅ Correct import

dotenv.config();

const app = express();
const PORT = 5000;

const ASSEMBLYAI_KEY = process.env.ASSEMBLYAI_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

app.use(cors());
app.use(express.json({ limit: "50mb" }));

// ===== KEY STATUS =====
console.log("AssemblyAI Key:", ASSEMBLYAI_KEY ? "Loaded ✅" : "Missing ❌");
console.log("Gemini Key:", GEMINI_API_KEY ? "Loaded ✅" : "Missing ❌");

// ===== INIT GEMINI SDK =====
const gemini = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

// ===== GEMINI AI FUNCTION =====
async function getGeminiAnswer(question) {
  try {
    const response = await gemini.models.generateContent({
      model: "gemini-2.5-flash", // use a model your key has access to
      contents: question           // just a string
    });

    return response.text || "Gemini AI failed to generate an answer.";
  } catch (err) {
    console.error("Gemini API Error ❌:", err.message);
    return "Gemini AI failed to generate an answer.";
  }
}

// ===== VOICE ENDPOINT =====
app.post("/api/voice", async (req, res) => {
  try {
    const { audioBase64 } = req.body;
    if (!audioBase64) return res.status(400).json({ error: "No audio provided" });

    // Convert base64 → buffer
    const audioBuffer = Buffer.from(
      audioBase64.replace(/^data:audio\/\w+;base64,/, ""),
      "base64"
    );

    // 1️⃣ Upload audio to AssemblyAI
    const uploadRes = await axios.post(
      "https://api.assemblyai.com/v2/upload",
      audioBuffer,
      { headers: { authorization: ASSEMBLYAI_KEY, "Content-Type": "application/octet-stream" } }
    );
    console.log("Audio uploaded ✅");

    // 2️⃣ Start transcription
    const transcriptRes = await axios.post(
      "https://api.assemblyai.com/v2/transcript",
      { audio_url: uploadRes.data.upload_url },
      { headers: { authorization: ASSEMBLYAI_KEY } }
    );
    console.log("Transcription started ✅");

    const transcriptId = transcriptRes.data.id;

    // 3️⃣ Poll transcription
    let question = "";
    while (!question) {
      const check = await axios.get(
        `https://api.assemblyai.com/v2/transcript/${transcriptId}`,
        { headers: { authorization: ASSEMBLYAI_KEY } }
      );

      if (check.data.status === "completed") {
        question = check.data.text;
        console.log("Transcription completed ✅");
      } else if (check.data.status === "failed") {
        return res.status(500).json({ error: "Transcription failed" });
      } else {
        await new Promise((r) => setTimeout(r, 2000));
      }
    }

    // 4️⃣ Get answer from Gemini SDK
    const answer = await getGeminiAnswer(question);

    // ===== FINAL RESPONSE =====
    res.json({ question, answer });

  } catch (err) {
    console.error("Backend Error ❌:", err.response?.data || err.message);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ===== START SERVER =====
app.listen(PORT, () => console.log(`Backend running on port ${PORT} ✅`));
