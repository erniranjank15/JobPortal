const LLM_PROVIDER = process.env.LLM_PROVIDER || "ollama";
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2";
const GROQ_API_KEY = process.env.GROQ_API_KEY || "";
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.1-8b-instant";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-1.5-flash";

const MAX_RESUME_CHARS = 6000;
const MAX_JD_CHARS = 4000;

const buildPrompt = (jobDescription, resumeText) => `
You are an expert technical recruiter. Compare the candidate's resume against the job description.

Job Description:
${jobDescription.slice(0, MAX_JD_CHARS)}

Candidate Resume:
${resumeText.slice(0, MAX_RESUME_CHARS)}

Return ONLY a valid JSON object with these exact fields:
- matchScore: integer 0-100 (how well the candidate fits the role)
- verdict: one of "strong_match" | "partial_match" | "weak_match"
- reasoning: short 1-2 sentence explanation
- strengths: array of 2-4 strings (matching skills/experience)
- gaps: array of 2-4 strings (missing skills/experience)

Do not include markdown code fences. Do not include any text outside the JSON object.
`;

// Try parsing JSON from LLM response, falling back gracefully
const parseLLMJson = (text) => {
    try {
        const cleaned = text
            .replace(/```json/g, "")
            .replace(/```/g, "")
            .trim();
        const start = cleaned.indexOf("{");
        const end = cleaned.lastIndexOf("}");
        if (start === -1 || end === -1 || end < start) {
            throw new Error("No JSON object found");
        }
        const obj = JSON.parse(cleaned.slice(start, end + 1));
        return {
            matchScore: Number.isInteger(obj.matchScore)
                ? Math.min(100, Math.max(0, obj.matchScore))
                : 50,
            verdict: ["strong_match", "partial_match", "weak_match"].includes(obj.verdict)
                ? obj.verdict
                : "partial_match",
            reasoning: typeof obj.reasoning === "string" ? obj.reasoning : "AI evaluation unavailable",
            strengths: Array.isArray(obj.strengths) ? obj.strengths.slice(0, 4) : [],
            gaps: Array.isArray(obj.gaps) ? obj.gaps.slice(0, 4) : [],
        };
    } catch (err) {
        return {
            matchScore: 50,
            verdict: "partial_match",
            reasoning: "AI evaluation could not be parsed",
            strengths: [],
            gaps: [],
        };
    }
};

const callOllama = async (prompt) => {
    if (process.env.NODE_ENV === "production" && OLLAMA_BASE_URL.includes("localhost")) {
        throw new Error("Local Ollama is unavailable in production");
    }

    const res = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            prompt,
            stream: false,
            format: "json",
            options: { temperature: 0.2, num_predict: 512 },
        }),
    });

    if (!res.ok) {
        throw new Error(`Ollama HTTP ${res.status}`);
    }

    const data = await res.json();
    return data.response || "";
};

const callGroq = async (prompt) => {
    if (!GROQ_API_KEY) {
        throw new Error("GROQ_API_KEY not configured");
    }

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
            model: GROQ_MODEL,
            messages: [
                { role: "system", content: "You are an expert technical recruiter. Output only valid JSON." },
                { role: "user", content: prompt },
            ],
            temperature: 0.2,
            max_tokens: 512,
        }),
    });

    if (!res.ok) {
        throw new Error(`Groq HTTP ${res.status}`);
    }

    const data = await res.json();
    return data.choices?.[0]?.message?.content || "";
};

const callGemini = async (prompt) => {
    if (!GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY not configured");
    }

    const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.2, maxOutputTokens: 512 },
            }),
        }
    );

    if (!res.ok) {
        throw new Error(`Gemini HTTP ${res.status}`);
    }

    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
};

const callLLM = async (prompt) => {
    switch (LLM_PROVIDER) {
        case "groq":
            return callGroq(prompt);
        case "gemini":
            return callGemini(prompt);
        case "ollama":
        default:
            return callOllama(prompt);
    }
};

const STOP_WORDS = new Set([
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "will",
    "have", "has", "had", "you", "your", "our", "can", "all", "not", "but",
    "job", "role", "work", "must", "know", "years", "experience", "required",
    "description", "title", "company", "skills", "looking", "candidate",
]);

/**
 * Deterministic keyword/skill fallback when no external LLM is reachable.
 */
const computeKeywordFallback = (jobDescription, resumeText, jobSkills = []) => {
    const resumeLower = resumeText.toLowerCase();

    const explicitSkills = Array.isArray(jobSkills)
        ? jobSkills.map((s) => String(s).trim()).filter(Boolean)
        : [];

    const jdTokens = Array.from(
        new Set(
            jobDescription
                .toLowerCase()
                .replace(/[^a-z0-9+#.\s]/g, " ")
                .split(/\s+/)
                .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))
        )
    );

    const keywords = explicitSkills.length > 0 ? explicitSkills : jdTokens.slice(0, 15);
    if (keywords.length === 0) {
        return {
            matchScore: 50,
            verdict: "partial_match",
            reasoning: "Keyword match baseline (no LLM configured).",
            strengths: [],
            gaps: [],
        };
    }

    const matched = [];
    const missing = [];
    for (const kw of keywords) {
        if (resumeLower.includes(kw.toLowerCase())) {
            matched.push(kw);
        } else {
            missing.push(kw);
        }
    }

    const ratio = matched.length / keywords.length;
    const matchScore = Math.min(95, Math.max(10, Math.round(ratio * 100)));
    const verdict =
        matchScore >= 70 ? "strong_match" : matchScore >= 40 ? "partial_match" : "weak_match";

    return {
        matchScore,
        verdict,
        reasoning: `Matched ${matched.length} of ${keywords.length} key job requirements via keyword analysis.`,
        strengths: matched.slice(0, 4),
        gaps: missing.slice(0, 4),
    };
};

export const generateRecommendations = async (jobDescription, applicants, jobSkills = []) => {
    const results = [];

    for (const applicant of applicants) {
        const resumeText = applicant.resumeText || "";
        if (!resumeText.trim()) {
            results.push({
                applicantId: applicant._id,
                name: applicant.name,
                email: applicant.email,
                matchScore: 0,
                verdict: "weak_match",
                reasoning: applicant.resume
                    ? "Could not extract text from the uploaded resume."
                    : "No resume uploaded by this applicant.",
                strengths: [],
                gaps: ["Resume text unavailable"],
            });
            continue;
        }

        const prompt = buildPrompt(jobDescription, resumeText);

        let aiResult;
        try {
            const raw = await callLLM(prompt);
            aiResult = parseLLMJson(raw);
        } catch (err) {
            console.error(`LLM evaluation failed for applicant ${applicant._id} (${LLM_PROVIDER}):`, err.message);
            aiResult = computeKeywordFallback(jobDescription, resumeText, jobSkills);
        }

        results.push({
            applicantId: applicant._id,
            name: applicant.name,
            email: applicant.email,
            matchScore: aiResult.matchScore,
            verdict: aiResult.verdict,
            reasoning: aiResult.reasoning,
            strengths: aiResult.strengths,
            gaps: aiResult.gaps,
        });
    }

    results.sort((a, b) => b.matchScore - a.matchScore);
    return results;
};
