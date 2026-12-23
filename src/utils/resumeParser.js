import fs from "fs";

/**
 * Extract plain text from a PDF Buffer using pdf-parse (supports v2 PDFParse class and v1 function).
 */
export const extractTextFromBuffer = async (dataBuffer) => {
    if (!dataBuffer || dataBuffer.length === 0) {
        return "";
    }

    try {
        const pdfParseModule = await import("pdf-parse");

        if (typeof pdfParseModule.PDFParse === "function") {
            const parser = new pdfParseModule.PDFParse({ data: dataBuffer });
            try {
                const result = await parser.getText();
                return (result?.text || "").trim();
            } finally {
                await parser.destroy().catch(() => {});
            }
        }

        const pdfParseFn = pdfParseModule.default || pdfParseModule;
        if (typeof pdfParseFn === "function") {
            const data = await pdfParseFn(dataBuffer);
            return (data?.text || "").trim();
        }

        return "";
    } catch (err) {
        console.error("PDF text extraction failed:", err.message);
        return "";
    }
};

/**
 * Extract text from a locally stored PDF resume file.
 */
export const extractResumeTextFromFile = async (filePath) => {
    if (!filePath || !fs.existsSync(filePath)) {
        return "";
    }

    const ext = filePath.split(".").pop().toLowerCase();
    if (ext !== "pdf") {
        return "";
    }

    try {
        const dataBuffer = fs.readFileSync(filePath);
        return await extractTextFromBuffer(dataBuffer);
    } catch (err) {
        console.error("Resume file read failed:", err.message);
        return "";
    }
};

/**
 * Extract text from a remote PDF URL (e.g. Cloudinary resume URL).
 */
export const extractResumeTextFromUrl = async (url) => {
    if (!url || typeof url !== "string") {
        return "";
    }

    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) {
            console.error(`Failed to fetch resume URL (${res.status}): ${url}`);
            return "";
        }
        const arrayBuffer = await res.arrayBuffer();
        const dataBuffer = Buffer.from(arrayBuffer);
        return await extractTextFromBuffer(dataBuffer);
    } catch (err) {
        console.error("Remote resume extraction failed:", err.message);
        return "";
    }
};
