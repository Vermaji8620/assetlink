import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { Providers } from "./providers";
import { themeInitScript } from "@/context/Theme";

export const metadata: Metadata = {
  title: { default: "AssetLink — Fixed Asset Management & Compliance", template: "%s · AssetLink" },
  description: "Fixed asset management, depreciation accounting and capital asset reporting for government agencies and nonprofits.",
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F5F7FB" }, { media: "(prefers-color-scheme: dark)", color: "#0A0D15" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
