import type { ParsedTranscript, TranscriptTurn } from "./types";

interface LineMeta {
  text: string;
  lineNumber: number; // 1-based
  startChar: number;
  endChar: number;
}

function buildLineIndex(rawText: string): LineMeta[] {
  const lines: LineMeta[] = [];
  let offset = 0;
  const parts = rawText.split("\n");
  for (let i = 0; i < parts.length; i++) {
    const line = parts[i];
    const startChar = offset;
    const endChar = offset + line.length;
    lines.push({
      text: line,
      lineNumber: i + 1,
      startChar,
      endChar,
    });
    offset = endChar + 1;
  }
  return lines;
}

function extractMetadata(rawText: string): {
  witnessName: string | null;
  depositionDate: string | null;
} {
  const header = rawText.slice(0, 2000);
  const witnessMatch = header.match(
    /(?:Deposition\s+of|Witness\s*:|Deponent\s*:)\s*([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,3})/i
  );
  const dateMatch = header.match(
    /\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})\b/i
  );
  return {
    witnessName: witnessMatch ? witnessMatch[1].trim() : null,
    depositionDate: dateMatch ? dateMatch[1].trim() : null,
  };
}

const NUMBERED_QA_RE = /^\s*\d{1,3}\s+(Q|A)(?:[\.:]|\s{2,})\s*(.*)$/;
const QA_COLON_RE = /^\s*(Q|A)[\.:]\s*(.*)$/;
const SPEAKER_Q_RE = /^\s*(?:BY\s+)?(?:MR\.|MS\.|MRS\.|DR\.|ATTORNEY|COUNSEL|EXAMINER)\s+[A-Z][A-Z.'\-\s]{1,30}:\s*(.*)$/;
const SPEAKER_A_RE = /^\s*(?:THE\s+WITNESS|WITNESS|DEPONENT):\s*(.*)$/i;
const OBJECTION_RE = /^\s*(?:\d{1,3}\s+)?(?:MR\.|MS\.|MRS\.|COUNSEL)\s+[A-Z][A-Z.'\-\s]{1,30}:\s*(?:Objection|Form|Calls for|Asked and answered|Move to strike|Lacks foundation)/i;
const PARENTHETICAL_RE = /^\s*(?:\d{1,3}\s+)?\((?:Recess|Off the record|Discussion off the record|Back on the record|Witness nods|Pause|Exhibit|Video|Brief pause)[^)]*\)\s*$/i;
const PAGE_HEADER_RE = /^\s*(?:Page\s+\d+(?:\s+of\s+\d+)?|VERITEXT[^\n]*|CONFIDENTIAL[^\n]*|Case\s+No\.[^\n]*|\d+\s+VERITEXT[^\n]*)\s*$/i;

function detectFormat(
  lines: LineMeta[]
): "numbered_qa" | "qa_colon" | "speaker_blocks" | "unstructured" {
  let numberedHits = 0;
  let qaColonHits = 0;
  let speakerHits = 0;

  for (const l of lines) {
    if (NUMBERED_QA_RE.test(l.text)) numberedHits++;
    else if (QA_COLON_RE.test(l.text)) qaColonHits++;
    else if (SPEAKER_Q_RE.test(l.text) || SPEAKER_A_RE.test(l.text)) speakerHits++;
  }

  if (numberedHits >= 2) return "numbered_qa";
  if (qaColonHits >= 2) return "qa_colon";
  if (speakerHits >= 2) return "speaker_blocks";
  return "unstructured";
}

function stripLinePrefix(
  line: string,
  format: "numbered_qa" | "qa_colon" | "speaker_blocks" | "unstructured"
): { kind: "Q" | "A" | "NON_TESTIMONY" | "CONT"; content: string } {
  if (PARENTHETICAL_RE.test(line) || OBJECTION_RE.test(line) || PAGE_HEADER_RE.test(line)) {
    return { kind: "NON_TESTIMONY", content: line.trim() };
  }

  if (format === "numbered_qa") {
    const m = line.match(NUMBERED_QA_RE);
    if (m) return { kind: m[1] === "Q" ? "Q" : "A", content: m[2].trim() };
    const bareNumbered = line.match(/^\s*\d{1,3}\s+(.*)$/);
    if (bareNumbered) return { kind: "CONT", content: bareNumbered[1].trim() };
    return { kind: "CONT", content: line.trim() };
  }

  if (format === "qa_colon") {
    const m = line.match(QA_COLON_RE);
    if (m) return { kind: m[1] === "Q" ? "Q" : "A", content: m[2].trim() };
    return { kind: "CONT", content: line.trim() };
  }

  if (format === "speaker_blocks") {
    const ma = line.match(SPEAKER_A_RE);
    if (ma) return { kind: "A", content: ma[1].trim() };
    const mq = line.match(SPEAKER_Q_RE);
    if (mq) return { kind: "Q", content: mq[1].trim() };
    return { kind: "CONT", content: line.trim() };
  }

  return { kind: "CONT", content: line.trim() };
}

function parseStructuredTurns(
  rawText: string,
  lines: LineMeta[],
  format: "numbered_qa" | "qa_colon" | "speaker_blocks"
): TranscriptTurn[] {
  const turns: TranscriptTurn[] = [];
  let current: {
    questionParts: string[];
    answerParts: string[];
    startLine: number;
    endLine: number;
    startChar: number;
    endChar: number;
    phase: "Q" | "A";
  } | null = null;

  const flush = () => {
    if (!current) return;
    const idx = turns.length + 1;
    turns.push({
      index: idx,
      label: `Q${idx}/A${idx}`,
      question: current.questionParts.join(" ").replace(/\s+/g, " ").trim(),
      answer: current.answerParts.join(" ").replace(/\s+/g, " ").trim(),
      rawText: rawText.slice(current.startChar, current.endChar),
      startLine: current.startLine,
      endLine: current.endLine,
      startChar: current.startChar,
      endChar: current.endChar,
      role: "qa",
    });
    current = null;
  };

  for (const line of lines) {
    if (!line.text.trim()) continue;
    const parsed = stripLinePrefix(line.text, format);

    if (parsed.kind === "NON_TESTIMONY") {
      // Keep non-testimony tagged separately if outside an active turn, or ignore inside answer text
      if (!current) {
        const idx = turns.length + 1;
        turns.push({
          index: idx,
          label: `Note ${idx}`,
          question: "",
          answer: parsed.content,
          rawText: line.text,
          startLine: line.lineNumber,
          endLine: line.lineNumber,
          startChar: line.startChar,
          endChar: line.endChar,
          role: "non_testimony",
        });
      }
      continue;
    }

    if (parsed.kind === "Q") {
      flush();
      current = {
        questionParts: [parsed.content],
        answerParts: [],
        startLine: line.lineNumber,
        endLine: line.lineNumber,
        startChar: line.startChar,
        endChar: line.endChar,
        phase: "Q",
      };
      continue;
    }

    if (parsed.kind === "A") {
      if (!current) {
        current = {
          questionParts: [],
          answerParts: [parsed.content],
          startLine: line.lineNumber,
          endLine: line.lineNumber,
          startChar: line.startChar,
          endChar: line.endChar,
          phase: "A",
        };
      } else {
        current.answerParts.push(parsed.content);
        current.endLine = line.lineNumber;
        current.endChar = line.endChar;
        current.phase = "A";
      }
      continue;
    }

    if (current && parsed.content) {
      if (current.phase === "Q") {
        current.questionParts.push(parsed.content);
      } else {
        current.answerParts.push(parsed.content);
      }
      current.endLine = line.lineNumber;
      current.endChar = line.endChar;
    }
  }

  flush();
  return turns;
}

function parseUnstructuredTurns(rawText: string, lines: LineMeta[]): TranscriptTurn[] {
  const turns: TranscriptTurn[] = [];
  let blockStart: LineMeta | null = null;
  let blockEnd: LineMeta | null = null;
  let buf: string[] = [];

  const flush = () => {
    if (!blockStart || !blockEnd || buf.length === 0) return;
    const text = buf.join(" ").replace(/\s+/g, " ").trim();
    if (!text) return;
    const idx = turns.length + 1;
    turns.push({
      index: idx,
      label: `Excerpt ${idx}`,
      question: "",
      answer: text,
      rawText: rawText.slice(blockStart.startChar, blockEnd.endChar),
      startLine: blockStart.lineNumber,
      endLine: blockEnd.lineNumber,
      startChar: blockStart.startChar,
      endChar: blockEnd.endChar,
      role: "unstructured",
    });
    blockStart = null;
    blockEnd = null;
    buf = [];
  };

  for (const line of lines) {
    if (!line.text.trim()) {
      flush();
      continue;
    }
    if (!blockStart) blockStart = line;
    blockEnd = line;
    buf.push(line.text.trim());
  }
  flush();

  return turns;
}

export function parseTranscript(rawText: string, label: string): ParsedTranscript {
  const normalizedRaw = rawText.replace(/\r\n/g, "\n");
  const lines = buildLineIndex(normalizedRaw);
  const { witnessName, depositionDate } = extractMetadata(normalizedRaw);
  const format = detectFormat(lines);

  let turns =
    format === "unstructured"
      ? parseUnstructuredTurns(normalizedRaw, lines)
      : parseStructuredTurns(normalizedRaw, lines, format);

  // Guaranteed fallback so real messy inputs never return 0 turns when text is non-empty
  if (turns.length === 0 && normalizedRaw.trim().length > 0) {
    turns = parseUnstructuredTurns(normalizedRaw, lines);
  }

  const wordCount = normalizedRaw.trim()
    ? normalizedRaw.trim().split(/\s+/).length
    : 0;

  return {
    label,
    witnessName,
    depositionDate,
    rawText: normalizedRaw,
    format: turns.every((t) => t.role === "unstructured") ? "unstructured" : format,
    turns,
    wordCount,
    lineCount: lines.length,
  };
}
