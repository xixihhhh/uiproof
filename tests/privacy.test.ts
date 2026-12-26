import { describe, expect, it } from "vitest";
import {
  buildPrivacyAudit,
  mergePrivacyAudits,
  redactSensitiveText,
} from "../src/privacy/patterns.js";

describe("Post-PixelLeak privacy patterns", () => {
  it("redacts emails, phones, API keys, and JWTs by default while leaving currency alone", () => {
    const sample =
      "Contact alice.chen@internal-corp.io or +1 (415) 555-0199. Key sk-live-9f8a7b6c5d4e3f2a1b0c9d8e. Total $1,490.00";
    const res = redactSensitiveText(sample);

    expect(res.redactedText).not.toContain("alice.chen@internal-corp.io");
    expect(res.redactedText).not.toContain("555-0199");
    expect(res.redactedText).not.toContain("sk-live-9f8a7b6c5d4e3f2a1b0c9d8e");
    expect(res.redactedText).toContain("$1,490.00");
    expect(res.counts.email).toBe(1);
    expect(res.counts.phone).toBe(1);
    expect(res.counts["api-key"]).toBe(1);
    expect(res.totalMatches).toBe(3);
  });

  it("redacts currency figures when maskCurrency is enabled and detects JWTs + GitHub/AWS keys", () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    const sample = `Salary $245,000.00 token=${jwt} gh=ghp_1234567890abcdefghij123456 aws=AKIAIOSFODNN7EXAMPLE`;
    const res = redactSensitiveText(sample, { maskCurrency: true });

    expect(res.redactedText).not.toContain("$245,000.00");
    expect(res.redactedText).not.toContain("eyJhbGci");
    expect(res.redactedText).not.toContain("ghp_123456");
    expect(res.redactedText).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(res.counts.currency).toBe(1);
    expect(res.counts.jwt).toBe(1);
    expect(res.counts["api-key"]).toBe(2);
  });

  it("formats human-readable privacy audit summaries and merges across captures", () => {
    const a1 = buildPrivacyAudit(true, { email: 2, "api-key": 1 });
    const a2 = buildPrivacyAudit(true, { email: 2, phone: 1 });
    const merged = mergePrivacyAudits([a1, a2]);

    expect(merged.enabled).toBe(true);
    expect(merged.totalRedacted).toBe(6);
    expect(merged.summary).toBe("Redacted 4 emails, 1 API token, 1 phone number before capture");
  });
});
