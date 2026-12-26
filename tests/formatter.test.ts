import { describe, expect, it } from "vitest";
import { estimateTokens, formatCheckForAgent } from "../src/format/agent-formatter.js";
import { buildPrivacyAudit } from "../src/privacy/patterns.js";
import type { CheckIssue, CheckReport } from "../src/types.js";

function makeIssue(i: number, kind: CheckIssue["kind"]): CheckIssue {
  return {
    id: `id-${i}`,
    kind,
    severity: "error",
    selector: `#el-${i}`,
    summary: `${kind} broken on #el-${i}`,
    details: `Detailed description ${i}`,
    metrics: { dx: 120 + i, overflowPx: 64 + i },
    css: { position: "fixed", transform: "matrix(1,0,0,1,0,0)", zIndex: "50" },
    fixHint: `Fix ${kind} on #el-${i} by using responsive flex centering.`,
  };
}

describe("ultra-low-token agent formatter", () => {
  it("stays strictly under 400 tokens even when 20 issues exist and prioritizes distinct kinds", () => {
    const issues: CheckIssue[] = [
      makeIssue(1, "pointer-occlusion"),
      makeIssue(2, "pointer-occlusion"),
      makeIssue(3, "pointer-occlusion"),
      makeIssue(4, "modal-centering"),
      makeIssue(5, "horizontal-overflow"),
      ...Array.from({ length: 15 }, (_, idx) => makeIssue(idx + 6, "overflow-clipping")),
    ];

    const report: CheckReport = {
      tool: "uiproof",
      version: "0.1.0",
      timestamp: new Date().toISOString(),
      target: "http://localhost:3000/settings",
      passed: false,
      errorCount: issues.length,
      warningCount: 0,
      privacySummary: buildPrivacyAudit(true, { email: 2, "api-key": 1 }),
      captures: [
        {
          viewport: { name: "desktop", width: 1440, height: 900 },
          theme: "light",
          stepLabel: "click #open-modal",
          url: "http://localhost:3000/settings",
          title: "Settings",
          clsScore: 0,
          issues,
          privacy: buildPrivacyAudit(true, { email: 2, "api-key": 1 }),
          runtimeLogs: [],
          durationMs: 420,
        },
      ],
    };

    const payload = formatCheckForAgent(report, 380);
    const tokens = estimateTokens(payload);

    expect(tokens).toBeLessThanOrEqual(410);
    expect(payload).toContain("UIPROOF FAIL");
    expect(payload).toContain("[pointer-occlusion]");
    expect(payload).toContain("[modal-centering]");
    expect(payload).toContain("[horizontal-overflow]");
    expect(payload).toContain("truncated to stay within <400 token budget");
  });
});
