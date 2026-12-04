import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// The browser calls the Core API through `/core/*` on our own origin (no CORS needed, in
// development or on Vercel). The target is NEXT_PUBLIC_API_URL (Render), or the local API.
const api = (process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:8000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/core/:path*", destination: `${api}/:path*` }];
  },
};

// Reads src/i18n/request.ts.
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
