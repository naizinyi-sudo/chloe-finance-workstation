import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
// Only this app's own code, styles and images may load; nothing from other websites. Forms only post back to this app.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws://127.0.0.1:* ws://localhost:*" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // OCR and PDF libraries run as plain Node modules (local files, no network).
  serverExternalPackages: ["tesseract.js", "unpdf", "pdfkit"],
  experimental: {
    serverActions: { bodySizeLimit: "9mb" }, // documents up to 8 MB
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // "same-origin": never send this app's URLs to other sites, but keep a real Origin on this app's own form posts
          // ("no-referrer" made browsers send Origin: null on plain form submissions, which the server-action check rejects).
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // pages get the CSP; file downloads (PDF reports, documents) set their own headers so the browser's PDF viewer works
        source: "/:path((?!reports/[^/]+/file|documents/[^/]+/file|settings/backup/file/).*)",
        headers: [{ key: "Content-Security-Policy", value: CSP }],
      },
    ];
  },
};

export default nextConfig;
