# Security Policy

## Post-PixelLeak Local-First Guarantee

`uiproof` was designed from day one with a strict **Local-First, Zero-Upload** security posture:

1. **Privacy Shield is ON by default**: Before taking any screenshot, `uiproof` automatically scans the DOM and replaces emails, phone numbers, API tokens (`sk-*`, `ghp_*`, `AKIA*`, `xox*`, `AIza*`), JWTs, password inputs, and `[data-private]` / `[data-uiproof-redact]` elements with opaque redacted chips. Original sensitive characters are replaced in-DOM prior to rasterization so zero raw PII pixels enter the PNG.
2. **Zero external uploads**: `uiproof` never uploads screenshots, HTML reports, or telemetry to any third-party host, external image bucket, or public GitHub repository.
3. **Offline HTML reports**: Generated `report.html` files embed all styles, scripts, and redacted images inline with zero CDN requests.

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.1.x` | ✅ Yes     |

## Reporting a Vulnerability

If you discover a security issue — especially a Privacy Shield bypass, false-negative secret pattern, or unexpected external network call — please report it responsibly:

- Open a **Private Security Advisory** on GitHub (`Security` → `Advisories` → `Report a vulnerability`), or
- Contact the maintainer via GitHub `@xixihhhh`.

Please do not disclose unpatched vulnerabilities in public issues. We aim to acknowledge reports within 48 hours and ship a fix promptly.
