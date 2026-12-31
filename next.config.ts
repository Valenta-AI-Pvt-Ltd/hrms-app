import type { NextConfig } from "next"

const isDev = process.env.NODE_ENV !== "production"

const csp = [
  "default-src 'self'",
  // Next.js needs inline scripts; dev mode also needs eval
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://avatars.githubusercontent.com",
  "font-src 'self' data:",
  // Dev server uses websockets for hot reload
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ")

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Location is allowed for this site only: check-in by location (geo-fencing) needs it
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
    // Enforced: blocks anything the policy does not allow
    { key: "Content-Security-Policy", value: csp },
]

const nextConfig: NextConfig = {
  // Do not tell every visitor which framework this is
  poweredByHeader: false,
  // Lets the dev server be opened from other computers on the network, e.g. DEV_ORIGINS="192.168.1.11"
  allowedDevOrigins: (process.env.DEV_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  // In dev, Next.js prints the values given to server functions: passwords, bank numbers
  logging: { serverFunctions: false },
  // Documents are up to 10 MB, and the form around the file needs a little more
  experimental: { proxyClientMaxBodySize: "11mb" },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.googleusercontent.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
    ],
  },
  serverExternalPackages: ["@prisma/client", "prisma", "bcryptjs"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The email builder also shows pictures from other sites, as the email itself will
      { source: "/:org/settings/email-templates/:path*", headers: [{ key: "Content-Security-Policy", value: csp.replace("img-src 'self'", "img-src 'self' https:") }] },
    ]
  },
}

export default nextConfig