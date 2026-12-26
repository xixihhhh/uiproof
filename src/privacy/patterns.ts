import type { PrivacyAudit, PrivacyCategory, PrivacyRedactionItem } from "../types.js";

export interface PrivacyPatternRule {
  category: Exclude<PrivacyCategory, "password" | "explicit-selector">;
  label: string;
  regex: RegExp;
  replacement: string;
}

export const PRIVACY_PATTERNS: PrivacyPatternRule[] = [
  {
    category: "jwt",
    label: "JWT",
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    replacement: "eyJ•••.•••.•••",
  },
  {
    category: "api-key",
    label: "API key",
    regex:
      /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{12,}|AIza[0-9A-Za-z_-]{30,})\b/g,
    replacement: "sk-••••REDACTED••••",
  },
  {
    category: "email",
    label: "email",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: "••••@••••.•••",
  },
  {
    category: "phone",
    label: "phone",
    regex: /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b|\b1[3-9]\d{9}\b/g,
    replacement: "•••-•••-••••",
  },
  {
    category: "currency",
    label: "currency amount",
    regex: /(?:\$|€|£|¥)\s?\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\$\d+(?:\.\d{2})?/g,
    replacement: "$•,•••.••",
  },
];

export interface TextScanResult {
  redactedText: string;
  counts: Partial<Record<PrivacyCategory, number>>;
  totalMatches: number;
}

/**
 * Pure text PII detector/masker used both in unit tests and mirrored inside the browser privacy shield.
 */
export function redactSensitiveText(
  input: string,
  options: { maskCurrency?: boolean } = {}
): TextScanResult {
  let output = input;
  const counts: Partial<Record<PrivacyCategory, number>> = {};
  let totalMatches = 0;

  for (const rule of PRIVACY_PATTERNS) {
    if (rule.category === "currency" && !options.maskCurrency) {
      continue;
    }
    const freshRegex = new RegExp(rule.regex.source, rule.regex.flags);
    let ruleHits = 0;
    output = output.replace(freshRegex, () => {
      ruleHits += 1;
      return rule.replacement;
    });
    if (ruleHits > 0) {
      counts[rule.category] = (counts[rule.category] ?? 0) + ruleHits;
      totalMatches += ruleHits;
    }
  }

  return { redactedText: output, counts, totalMatches };
}

const CATEGORY_LABELS: Record<PrivacyCategory, [string, string]> = {
  email: ["email", "emails"],
  phone: ["phone number", "phone numbers"],
  "api-key": ["API token", "API tokens"],
  jwt: ["JWT", "JWTs"],
  password: ["password field", "password fields"],
  currency: ["currency figure", "currency figures"],
  "explicit-selector": ["marked private element", "marked private elements"],
};

export function buildPrivacyAudit(
  enabled: boolean,
  counts: Partial<Record<PrivacyCategory, number>>
): PrivacyAudit {
  if (!enabled) {
    return {
      enabled: false,
      totalRedacted: 0,
      breakdown: [],
      summary: "Privacy Shield disabled (--no-privacy)",
    };
  }

  const order: PrivacyCategory[] = [
    "email",
    "api-key",
    "jwt",
    "phone",
    "password",
    "currency",
    "explicit-selector",
  ];

  const breakdown: PrivacyRedactionItem[] = [];
  let totalRedacted = 0;

  for (const category of order) {
    const count = counts[category] ?? 0;
    if (count > 0) {
      breakdown.push({ category, count });
      totalRedacted += count;
    }
  }

  if (totalRedacted === 0) {
    return {
      enabled: true,
      totalRedacted: 0,
      breakdown: [],
      summary: "Privacy Shield active — 0 PII elements detected",
    };
  }

  const parts = breakdown.map(({ category, count }) => {
    const [singular, plural] = CATEGORY_LABELS[category];
    return `${count} ${count === 1 ? singular : plural}`;
  });

  return {
    enabled: true,
    totalRedacted,
    breakdown,
    summary: `Redacted ${parts.join(", ")} before capture`,
  };
}

export function mergePrivacyAudits(audits: PrivacyAudit[]): PrivacyAudit {
  if (!audits.length) {
    return buildPrivacyAudit(true, {});
  }
  const anyEnabled = audits.some((a) => a.enabled);
  if (!anyEnabled) {
    return buildPrivacyAudit(false, {});
  }
  const merged: Partial<Record<PrivacyCategory, number>> = {};
  for (const audit of audits) {
    for (const item of audit.breakdown) {
      // Take max across viewports of the same page or sum across distinct categories?
      // Summing gives total redactions performed across all captures!
      merged[item.category] = (merged[item.category] ?? 0) + item.count;
    }
  }
  return buildPrivacyAudit(true, merged);
}
