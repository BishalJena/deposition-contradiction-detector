import type { ParsedTranscript, QuoteGrounding } from "./types";

function charToLine(rawText: string, charIndex: number): number {
  let line = 1;
  const limit = Math.max(0, Math.min(charIndex, rawText.length));
  for (let i = 0; i < limit; i++) {
    if (rawText.charCodeAt(i) === 10) line++;
  }
  return line;
}

function normalizeChar(ch: string): string {
  switch (ch) {
    case "\u2018":
    case "\u2019":
    case "\u201A":
    case "\u2032":
      return "'";
    case "\u201C":
    case "\u201D":
    case "\u201E":
    case "\u2033":
      return '"';
    case "\u2013":
    case "\u2014":
    case "\u2212":
      return "-";
    default:
      return ch.normalize("NFKC").toLowerCase();
  }
}

/**
 * Normalizes text while maintaining a 1-to-1 character index map back to rawText.
 */
function buildNormalizedWithMap(raw: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  let lastWasSpace = true;

  for (let i = 0; i < raw.length; i++) {
    const ch = normalizeChar(raw[i]);
    if (/\s/.test(ch)) {
      if (!lastWasSpace) {
        norm += " ";
        map.push(i);
        lastWasSpace = true;
      }
    } else {
      for (let j = 0; j < ch.length; j++) {
        norm += ch[j];
        map.push(i);
      }
      lastWasSpace = false;
    }
  }
  if (norm.endsWith(" ")) {
    norm = norm.slice(0, -1);
    map.pop();
  }
  return { norm, map };
}

interface TokenSpan {
  token: string;
  start: number;
  end: number;
}

function tokenizeWithSpans(raw: string): TokenSpan[] {
  const spans: TokenSpan[] = [];
  const normalized = raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-");
  const re = /[a-z0-9]+(?:'[a-z0-9]+)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(normalized)) !== null) {
    spans.push({
      token: m[0].toLowerCase(),
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return spans;
}

function findTurnForSpan(
  transcript: ParsedTranscript,
  startChar: number,
  endChar: number
): number | null {
  for (const turn of transcript.turns) {
    if (turn.role === "non_testimony") continue;
    if (startChar >= turn.startChar && startChar <= turn.endChar) {
      return turn.index;
    }
    if (endChar >= turn.startChar && endChar <= turn.endChar) {
      return turn.index;
    }
  }
  return null;
}

function formatCitation(
  transcript: ParsedTranscript,
  turnIndex: number | null,
  startLine: number,
  endLine: number
): string {
  const linePart = startLine === endLine ? `L${startLine}` : `L${startLine}–${endLine}`;
  if (turnIndex !== null) {
    const turn = transcript.turns.find((t) => t.index === turnIndex);
    if (turn) return `${turn.label} · ${linePart}`;
  }
  return linePart;
}

/**
 * Verifies a candidate quote against the real transcript text.
 * Uses a 3-tier hierarchy (EXACT -> NORMALIZED -> CONTIGUOUS FUZZY RUN) and never bag-of-words.
 * Ungrounded quotes return multiplier 0.0 (Hard Quarantine Gate).
 */
export function groundQuote(
  quote: string,
  transcript: ParsedTranscript,
  preferredTurnIndex: number | null
): QuoteGrounding {
  const trimmed = quote.trim().replace(/^["'\u201C\u201D]+|["'\u201C\u201D]+$/g, "").trim();
  const raw = transcript.rawText;

  if (!trimmed || trimmed.length < 2) {
    return {
      quality: "UNGROUNDED",
      multiplier: 0,
      matchedText: "",
      startChar: -1,
      endChar: -1,
      startLine: -1,
      endLine: -1,
      turnIndex: null,
      citation: "Unverified",
    };
  }

  // Search preferred turn window first, then full transcript
  const searchWindows: Array<{ text: string; baseOffset: number }> = [];
  if (preferredTurnIndex !== null) {
    const turn = transcript.turns.find(
      (t) => t.index === preferredTurnIndex && t.role !== "non_testimony"
    );
    if (turn) {
      searchWindows.push({
        text: raw.slice(turn.startChar, turn.endChar),
        baseOffset: turn.startChar,
      });
    }
  }
  searchWindows.push({ text: raw, baseOffset: 0 });

  // Tier 1: Exact substring match
  for (const win of searchWindows) {
    const idx = win.text.indexOf(trimmed);
    if (idx !== -1) {
      const startChar = win.baseOffset + idx;
      const endChar = startChar + trimmed.length;
      const startLine = charToLine(raw, startChar);
      const endLine = charToLine(raw, Math.max(startChar, endChar - 1));
      const turnIndex = findTurnForSpan(transcript, startChar, endChar);
      return {
        quality: "EXACT",
        multiplier: 1.0,
        matchedText: raw.slice(startChar, endChar),
        startChar,
        endChar,
        startLine,
        endLine,
        turnIndex,
        citation: formatCitation(transcript, turnIndex, startLine, endLine),
      };
    }
  }

  // Tier 2: Normalized match (case, smart quotes, em-dashes, collapsed whitespace)
  const { norm: normQuote } = buildNormalizedWithMap(trimmed);
  if (normQuote.length >= 2) {
    for (const win of searchWindows) {
      const { norm: normWin, map } = buildNormalizedWithMap(win.text);
      const idx = normWin.indexOf(normQuote);
      if (idx !== -1 && idx + normQuote.length - 1 < map.length) {
        const startChar = win.baseOffset + map[idx];
        const endChar = win.baseOffset + map[idx + normQuote.length - 1] + 1;
        const startLine = charToLine(raw, startChar);
        const endLine = charToLine(raw, Math.max(startChar, endChar - 1));
        const turnIndex = findTurnForSpan(transcript, startChar, endChar);
        return {
          quality: "NORMALIZED",
          multiplier: 0.95,
          matchedText: raw.slice(startChar, endChar),
          startChar,
          endChar,
          startLine,
          endLine,
          turnIndex,
          citation: formatCitation(transcript, turnIndex, startLine, endLine),
        };
      }
    }
  }

  // Tier 3: Contiguous token-run fuzzy match (prevents bag-of-words false matches)
  const quoteTokens = tokenizeWithSpans(trimmed).map((t) => t.token);
  if (quoteTokens.length >= 3) {
    for (const win of searchWindows) {
      const docTokens = tokenizeWithSpans(win.text);
      if (docTokens.length === 0) continue;

      let bestRatio = 0;
      let bestStartIdx = -1;
      let bestEndIdx = -1;

      // Sliding window sized around quoteTokens.length (allowing small insertions/omissions)
      const maxWinLen = Math.min(docTokens.length, Math.ceil(quoteTokens.length * 1.35) + 2);
      const minWinLen = Math.max(2, Math.floor(quoteTokens.length * 0.7));

      for (let i = 0; i < docTokens.length; i++) {
        // Quick filter: window start token should appear in quote's first 3 tokens
        if (!quoteTokens.slice(0, 3).includes(docTokens[i].token)) continue;

        for (let len = minWinLen; len <= maxWinLen && i + len <= docTokens.length; len++) {
          // Ordered subsequence matching inside contiguous window
          let qi = 0;
          let matched = 0;
          for (let di = i; di < i + len && qi < quoteTokens.length; di++) {
            const foundAt = quoteTokens.indexOf(docTokens[di].token, qi);
            if (foundAt !== -1 && foundAt - qi <= 2) {
              matched++;
              qi = foundAt + 1;
            }
          }
          const coverage = matched / quoteTokens.length;
          const precision = matched / len;
          const f1 = coverage + precision > 0 ? (2 * coverage * precision) / (coverage + precision) : 0;
          if (coverage >= 0.78 && f1 > bestRatio) {
            bestRatio = f1;
            bestStartIdx = i;
            bestEndIdx = i + len - 1;
          }
        }
      }

      if (bestRatio >= 0.78 && bestStartIdx !== -1 && bestEndIdx !== -1) {
        const startChar = win.baseOffset + docTokens[bestStartIdx].start;
        const endChar = win.baseOffset + docTokens[bestEndIdx].end;
        const startLine = charToLine(raw, startChar);
        const endLine = charToLine(raw, Math.max(startChar, endChar - 1));
        const turnIndex = findTurnForSpan(transcript, startChar, endChar);
        return {
          quality: "FUZZY",
          multiplier: 0.8,
          matchedText: raw.slice(startChar, endChar),
          startChar,
          endChar,
          startLine,
          endLine,
          turnIndex,
          citation: formatCitation(transcript, turnIndex, startLine, endLine),
        };
      }
    }
  }

  return {
    quality: "UNGROUNDED",
    multiplier: 0,
    matchedText: "",
    startChar: -1,
    endChar: -1,
    startLine: -1,
    endLine: -1,
    turnIndex: null,
    citation: "Unverified",
  };
}
