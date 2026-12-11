export interface ParsedClockTime {
  raw: string;
  minutesSinceMidnight: number; // 0..1439 (midnight = 0)
  explicitMeridiem: "am" | "pm" | null;
  inferredMeridiem: boolean;
  is24Hour: boolean;
}

export interface ParsedQuantity {
  raw: string;
  value: number;
  unit:
    | "usd"
    | "minutes"
    | "hours"
    | "days"
    | "months"
    | "years"
    | "feet"
    | "miles"
    | "percent"
    | "count";
}

export interface TemporalNumericComparison {
  times1: ParsedClockTime[];
  times2: ParsedClockTime[];
  timeDeltaMinutes: number | null;
  meridiemMismatch: boolean;
  quantities1: ParsedQuantity[];
  quantities2: ParsedQuantity[];
  numericPctDelta: number | null;
  numericUnit: ParsedQuantity["unit"] | null;
  numericPairSummary: string | null;
}

const WORD_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  couple: 2,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  "twenty-five": 25,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
};

const EVENING_CONTEXT_RE =
  /\b(evening|night|tonight|sleep|asleep|bed|bedtime|dinner|pizza|late|midnight|p\.?m\.?)\b/i;
const MORNING_CONTEXT_RE = /\b(morning|breakfast|sunrise|dawn|a\.?m\.?)\b/i;
const MONTH_BEFORE_RE =
  /\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s*$/i;

function circularMinuteDistance(m1: number, m2: number): number {
  const diff = Math.abs(m1 - m2) % 1440;
  return Math.min(diff, 1440 - diff);
}

export function extractClockTimes(text: string, ownContextHint = ""): ParsedClockTime[] {
  const results: ParsedClockTime[] = [];
  const lower = text.toLowerCase();
  const fullContext = `${ownContextHint} ${text}`.toLowerCase();
  const hasEveningCtx = EVENING_CONTEXT_RE.test(fullContext);
  const hasMorningCtx = MORNING_CONTEXT_RE.test(fullContext) && !hasEveningCtx;

  // Normalize midnight to 0 (with explicitMeridiem: null so it doesn't falsely conflict with 12:05 AM)
  if (/\bmidnight\b/.test(lower)) {
    results.push({
      raw: "midnight",
      minutesSinceMidnight: 0,
      explicitMeridiem: null,
      inferredMeridiem: false,
      is24Hour: false,
    });
  }
  if (/\bnoon\b/.test(lower)) {
    results.push({
      raw: "noon",
      minutesSinceMidnight: 12 * 60,
      explicitMeridiem: "pm",
      inferredMeridiem: false,
      is24Hour: false,
    });
  }

  const timeRe = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = timeRe.exec(lower)) !== null) {
    const hr = parseInt(m[1], 10);
    const min = m[2] ? parseInt(m[2], 10) : 0;
    const explicitRaw = m[3] ? m[3].replace(/\./g, "").toLowerCase() : null;
    const explicitMeridiem: "am" | "pm" | null =
      explicitRaw === "am" ? "am" : explicitRaw === "pm" ? "pm" : null;

    if (min > 59) continue;

    // Support 24-hour times when minutes are present and no AM/PM suffix (e.g. "14:30", "00:15")
    const is24Hour = !explicitMeridiem && Boolean(m[2]) && (hr === 0 || (hr >= 13 && hr <= 23));
    if (!is24Hour && (hr < 1 || hr > 12)) continue;

    const after = lower.slice(m.index + m[0].length, m.index + m[0].length + 18);
    const before = lower.slice(Math.max(0, m.index - 22), m.index);

    if (
      /^(?:st|nd|rd|th|\s*(?:years?|months?|days?|weeks?|hours?|hrs?|minutes?|mins?|feet|ft|miles?|dollars?|bucks|%|percent|times?|people|k\b|m\b))/i.test(
        after
      )
    ) {
      continue;
    }
    if (MONTH_BEFORE_RE.test(before) || /\$\s*$/.test(before)) continue;

    const hasTimeSignal = Boolean(
      is24Hour ||
        explicitMeridiem ||
        m[2] ||
        /\b(?:around|about|at|until|till|by|before|after|maybe|probably|roughly|approximately|sleep|bed|home|arrived|left|time|o'clock|~)\s*$/i.test(
          before
        ) ||
        /^\s*(?:o'clock|in the (?:morning|evening|afternoon)|at night)/i.test(after)
    );
    if (!hasTimeSignal) continue;

    let h24 = hr;
    let inferredMeridiem = false;

    if (is24Hour) {
      h24 = hr;
    } else if (explicitMeridiem === "pm") {
      h24 = hr === 12 ? 12 : hr + 12;
    } else if (explicitMeridiem === "am") {
      h24 = hr === 12 ? 0 : hr;
    } else if (/^\s*in the morning/i.test(after) || hasMorningCtx) {
      h24 = hr === 12 ? 0 : hr;
      inferredMeridiem = true;
    } else if (/^\s*(?:in the evening|at night|in the afternoon)/i.test(after) || hasEveningCtx) {
      if (hr >= 5 && hr <= 11) {
        h24 = hr + 12;
        inferredMeridiem = true;
      } else if (hr === 12) {
        h24 = 0;
        inferredMeridiem = true;
      }
    }

    results.push({
      raw: m[0].trim(),
      minutesSinceMidnight: (h24 * 60 + min) % 1440,
      explicitMeridiem,
      inferredMeridiem,
      is24Hour,
    });
  }

  return results;
}

export function extractQuantities(text: string): ParsedQuantity[] {
  const results: ParsedQuantity[] = [];

  // Currency with $: $50,000, $48.5k, $1.2m
  const usdRe = /\$\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|m|million)?\b/gi;
  let m: RegExpExecArray | null;
  while ((m = usdRe.exec(text)) !== null) {
    let val = parseFloat(m[1].replace(/,/g, ""));
    const suffix = m[2]?.toLowerCase();
    if (suffix === "k" || suffix === "thousand") val *= 1_000;
    if (suffix === "m" || suffix === "million") val *= 1_000_000;
    if (!Number.isNaN(val)) {
      results.push({ raw: m[0].trim(), value: val, unit: "usd" });
    }
  }

  // Currency without $: "50k", "50 thousand dollars", "48500 dollars"
  const bareUsdRe =
    /(?<!\$)\b([\d,]+(?:\.\d+)?)\s*(?:(k)\b|(thousand|million)?\s*(?:dollars?|bucks)\b)/gi;
  while ((m = bareUsdRe.exec(text)) !== null) {
    let val = parseFloat(m[1].replace(/,/g, ""));
    const kSuffix = m[2]?.toLowerCase();
    const scale = m[3]?.toLowerCase();
    if (kSuffix === "k" || scale === "thousand") val *= 1_000;
    if (scale === "million") val *= 1_000_000;
    if (!Number.isNaN(val)) {
      results.push({ raw: m[0].trim(), value: val, unit: "usd" });
    }
  }

  // "half an hour" -> 30 minutes
  if (/\bhalf\s+an\s+hour\b/i.test(text)) {
    results.push({ raw: "half an hour", value: 30, unit: "minutes" });
  }

  // Numeric + unit: 100 feet, 45 minutes, 3 years, 20%
  const unitRe =
    /\b([\d,]+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|days?|months?|years?|feet|ft|miles?|%|percent|times?)\b/gi;
  while ((m = unitRe.exec(text)) !== null) {
    const val = parseFloat(m[1].replace(/,/g, ""));
    const u = m[2].toLowerCase();
    if (Number.isNaN(val)) continue;
    let unit: ParsedQuantity["unit"] = "count";
    if (u.startsWith("min")) unit = "minutes";
    else if (u.startsWith("h")) unit = "hours";
    else if (u.startsWith("day")) unit = "days";
    else if (u.startsWith("mon")) unit = "months";
    else if (u.startsWith("year")) unit = "years";
    else if (u === "feet" || u === "ft") unit = "feet";
    else if (u.startsWith("mile")) unit = "miles";
    else if (u === "%" || u === "percent") unit = "percent";
    results.push({ raw: m[0].trim(), value: val, unit });
  }

  // Word-number + unit: "three years", "twenty-five minutes", "a couple of days"
  const wordNumPattern = Object.keys(WORD_NUMBERS).join("|");
  const wordRe = new RegExp(
    `\\b(${wordNumPattern})\\s+(?:of\\s+)?(minutes?|hours?|days?|months?|years?|feet|miles?|times?)\\b`,
    "gi"
  );
  while ((m = wordRe.exec(text)) !== null) {
    const val = WORD_NUMBERS[m[1].toLowerCase()];
    const u = m[2].toLowerCase();
    let unit: ParsedQuantity["unit"] = "count";
    if (u.startsWith("min")) unit = "minutes";
    else if (u.startsWith("h")) unit = "hours";
    else if (u.startsWith("day")) unit = "days";
    else if (u.startsWith("mon")) unit = "months";
    else if (u.startsWith("year")) unit = "years";
    else if (u === "feet") unit = "feet";
    else if (u.startsWith("mile")) unit = "miles";
    results.push({ raw: m[0].trim(), value: val, unit });
  }

  return results;
}

export function compareTemporalAndNumeric(
  claim1: string,
  answer1: string,
  question1: string,
  claim2: string,
  answer2: string,
  question2: string
): TemporalNumericComparison {
  // Isolate each claim's own question/answer context (prevents Q2 "evening" from mutating bare Q1 times)
  const times1 = extractClockTimes(claim1, `${question1} ${answer1}`);
  const times2 = extractClockTimes(claim2, `${question2} ${answer2}`);

  let timeDeltaMinutes: number | null = null;
  let meridiemMismatch = false;

  if (times1.length > 0 && times2.length > 0) {
    let bestDiff = Infinity;
    let bestPair: [ParsedClockTime, ParsedClockTime] | null = null;

    for (const t1 of times1) {
      for (const t2 of times2) {
        const diff = circularMinuteDistance(t1.minutesSinceMidnight, t2.minutesSinceMidnight);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestPair = [t1, t2];
        }
      }
    }

    if (bestPair && bestDiff !== Infinity) {
      timeDeltaMinutes = bestDiff;
      const [p1, p2] = bestPair;
      // Only flag meridiemMismatch on the MATCHED pair when explicit AM vs PM AND >= 3 hours apart
      // (so "11:50 PM" vs "12:05 AM" = 15m is NOT a meridiem conflict, while "8:00 AM" vs "8:05 PM" = 715m IS!)
      const oppositeExplicitMeridiem =
        (p1.explicitMeridiem === "am" && p2.explicitMeridiem === "pm") ||
        (p1.explicitMeridiem === "pm" && p2.explicitMeridiem === "am");
      if (oppositeExplicitMeridiem && bestDiff >= 180) {
        meridiemMismatch = true;
      }
    }
  }

  const quantities1 = extractQuantities(claim1);
  const quantities2 = extractQuantities(claim2);

  let numericPctDelta: number | null = null;
  let numericUnit: ParsedQuantity["unit"] | null = null;
  let numericPairSummary: string | null = null;

  // Check all same-unit pairs and keep the largest discrepancy
  for (const q1 of quantities1) {
    for (const q2 of quantities2) {
      if (q1.unit !== q2.unit) continue;
      const denom = Math.max(Math.abs(q1.value), Math.abs(q2.value));
      const pct = denom > 0 ? Math.abs(q1.value - q2.value) / denom : 0;
      if (numericPctDelta === null || pct > numericPctDelta) {
        numericPctDelta = pct;
        numericUnit = q1.unit;
        numericPairSummary = `${q1.raw} vs ${q2.raw}`;
      }
    }
  }

  return {
    times1,
    times2,
    timeDeltaMinutes,
    meridiemMismatch,
    quantities1,
    quantities2,
    numericPctDelta,
    numericUnit,
    numericPairSummary,
  };
}
