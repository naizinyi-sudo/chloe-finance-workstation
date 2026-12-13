import type { Metadata } from "next";
import "./globals.css";
import { isDemo } from "@/lib/demo";

// Rendered per request so the demo banner follows DEMO_MODE at runtime (one build serves the real app and the demo).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Chloe Finance Workstation",
  description: "Private financing case analysis workstation",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased font-sans">
        {isDemo() && (
          <div role="alert" className="sticky top-0 z-50 bg-red-700 px-4 py-2 text-center text-sm font-semibold text-white">
            PUBLIC DEMO: synthetic sample data only. Do not enter real customer information. · 公开演示：仅含虚构样本数据，请勿输入真实客户资料。
          </div>
        )}
        {children}
      </body>
    </html>
  );
}
