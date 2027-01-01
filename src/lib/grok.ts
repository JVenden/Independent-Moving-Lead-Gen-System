import type { LeadFormValues } from "./schema";
import type { Quote } from "./pricing";
import { BUSINESS } from "./business";

/**
 * Optional AI assist for dispatch, using xAI's Grok (Responses API).
 *
 * For each new lead Grok writes:
 *   - a one-line summary of the job for whoever reads the alert,
 *   - things to double-check before confirming the price,
 *   - a short reply dispatch can copy and send to the customer.
 *
 * Nothing is ever sent to the customer automatically: the reply is a draft
 * inside the dispatch alert. If XAI_API_KEY is unset, the call fails or it is
 * too slow, this returns null and the alert goes out exactly as before.
 *
 * Privacy: only the job details and the customer's first name are sent to
 * xAI. Phone number, email and last name never leave our server this way.
 *
 * Plain fetch rather than the xai-sdk-ts package: that SDK needs Node 22.13+
 * and ESM, while this app deploys on Node 20. The endpoint is the same.
 */

export type LeadInsight = {
  summary: string;
  checks: string[];
  replyDraft: string;
};

const API_URL = "https://api.x.ai/v1/responses";
const DEFAULT_MODEL = "grok-4.7";
// Leave room in the serverless time limit for saving and sending the alert.
const TIMEOUT_MS = 7000;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string", description: "One line, under 25 words." },
    checks: {
      type: "array",
      items: { type: "string" },
      description: "0-3 short things dispatch should confirm before booking.",
    },
    replyDraft: {
      type: "string",
      description: "Text message to the customer, under 320 characters.",
    },
  },
  required: ["summary", "checks", "replyDraft"],
} as const;

function instructions() {
  return [
    `You help the dispatcher of ${BUSINESS.name}, a small local moving company.`,
    "You get one new lead from the website quote form, already priced.",
    "Write a one-line job summary, up to 3 specific things worth confirming",
    "(for example heavy items, stairs, long distance, tight date, or a price flagged for review),",
    "and a friendly, plain text message dispatch could send the customer.",
    "The reply must: greet them by first name, thank them, restate the quoted range exactly as given,",
    "ask one useful question to firm up the price, and sign off with the business name.",
    "If okToText is false, write the reply as a short phone-call script instead of a text message,",
    "since the customer did not agree to texts.",
    "Never promise a final price, availability or anything not in the lead. No emojis, no links.",
  ].join(" ");
}

function leadForModel(lead: LeadFormValues, quote: Quote) {
  return JSON.stringify({
    firstName: lead.fullName.trim().split(/\s+/)[0],
    serviceType: lead.serviceType,
    laborType: lead.laborType ?? null,
    homeSize: lead.homeSize,
    fromZip: lead.fromZip,
    toZip: lead.toZip || null,
    approxMiles: quote.miles,
    moveDate: lead.moveDate,
    today: new Date().toISOString().slice(0, 10),
    stairs: lead.stairs,
    packing: lead.packing,
    heavyItems: lead.heavyItems,
    quotedRange: `$${quote.min}-$${quote.max}`,
    priceNeedsReview: quote.needsReview,
    okToText: lead.smsConsent,
    referralSource: lead.referralSource || null,
  });
}

function extractText(body: unknown): string {
  const output = (body as { output?: unknown })?.output;
  if (!Array.isArray(output)) return "";
  let text = "";
  for (const item of output) {
    if (item?.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (part?.type === "output_text" && typeof part.text === "string") text += part.text;
    }
  }
  return text;
}

function parseInsight(text: string): LeadInsight | null {
  try {
    const v = JSON.parse(text);
    if (typeof v?.summary !== "string" || typeof v?.replyDraft !== "string") return null;
    const checks = Array.isArray(v.checks)
      ? v.checks.filter((c: unknown): c is string => typeof c === "string").slice(0, 3)
      : [];
    return { summary: v.summary.trim(), checks, replyDraft: v.replyDraft.trim() };
  } catch {
    return null;
  }
}

/** Returns Grok's notes on the lead, or null if AI is off or anything goes wrong. */
export async function getLeadInsight(
  lead: LeadFormValues,
  quote: Quote
): Promise<LeadInsight | null> {
  const apiKey = process.env.XAI_API_KEY || process.env.GROK_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        model: process.env.XAI_MODEL || DEFAULT_MODEL,
        instructions: instructions(),
        input: leadForModel(lead, quote),
        reasoning: { effort: "low" },
        store: false,
        text: {
          format: { type: "json_schema", name: "lead_insight", schema: SCHEMA, strict: true },
        },
      }),
    });
    if (!res.ok) {
      console.error("[grok]", res.status, (await res.text()).slice(0, 500));
      return null;
    }
    const insight = parseInsight(extractText(await res.json()));
    if (!insight) console.error("[grok] unexpected response shape");
    return insight;
  } catch (err) {
    console.error("[grok] request failed", err);
    return null;
  }
}

export function formatInsight(insight: LeadInsight) {
  return [
    "",
    "🤖 Grok notes",
    insight.summary,
    ...insight.checks.map((c) => `• ${c}`),
    "",
    "✉️ Suggested reply (check and edit before using):",
    insight.replyDraft,
  ].join("\n");
}
