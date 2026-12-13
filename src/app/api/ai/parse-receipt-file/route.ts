import { NextRequest, NextResponse } from "next/server";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { extractExpenseWithAi } from "@/lib/ai/client";
import { readAiConfigFromRequest } from "@/lib/ai/request-config";
import { validateReceiptFileMagicBytes } from "@/lib/utils/security";

const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

async function extractReceiptTextFromBuffer(
  fileName: string,
  buffer: Buffer
): Promise<string> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith(".txt") || lower.endsWith(".md")) {
    return buffer.toString("utf8");
  }

  if (lower.endsWith(".pdf")) {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const result = await Promise.race([
      extractText(pdf, { mergePages: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("PDF parsing timed out.")), 10_000)
      ),
    ]);
    return result.text;
  }

  if (lower.endsWith(".docx")) {
    const res = await mammoth.extractRawText({ buffer });
    return res.value;
  }

  throw new Error("Unsupported file format. Upload PDF, DOCX, TXT, or MD.");
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No receipt file uploaded." }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Receipt file must be between 1 byte and 4 MB." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const magicCheck = validateReceiptFileMagicBytes(file.name, buffer);
    if (!magicCheck.ok) {
      return NextResponse.json({ error: magicCheck.reason }, { status: 400 });
    }

    const rawExtracted = await extractReceiptTextFromBuffer(file.name, buffer);
    const cleanedText = rawExtracted.replace(/\0/g, "").trim().slice(0, 20_000);

    if (cleanedText.length < 10) {
      return NextResponse.json(
        {
          error:
            "Could not extract selectable text from this receipt (image-only scans without embedded text are not supported).",
        },
        { status: 422 }
      );
    }

    const config = readAiConfigFromRequest(req);
    const parsed = await extractExpenseWithAi(cleanedText, config);

    return NextResponse.json({
      fileName: file.name,
      extractedText: cleanedText,
      ...parsed,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process uploaded receipt file.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
