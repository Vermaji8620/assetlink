const localBackendUrl = "http://127.0.0.1:4000";

function backendOrigin() {
  const configured = process.env.ASSETLINK_BACKEND_URL?.trim();
  if (!configured && process.env.VERCEL) {
    throw new Error("ASSETLINK_BACKEND_URL is required for Vercel deployments");
  }

  const url = new URL(configured || localBackendUrl);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    (process.env.VERCEL && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("ASSETLINK_BACKEND_URL must be a backend origin without credentials or a path; Vercel requires HTTPS");
  }
  return url.origin;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendOrigin()}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
