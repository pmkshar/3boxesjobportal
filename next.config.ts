import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "img.freepik.com",
      },
    ],
  },
  async rewrites() {
    return [
      // The Android app's compiled API base is the 34-char string
      // "https://3boxesjobportal.vercel.app" (an old, broken deployment of
      // this project). Its libapp.so was binary-patched to the same-length
      // "https://3boxesjobs.com/m/m/m/m/m/m" — this rewrite maps those
      // calls back onto the real API routes.
      {
        source: "/m/m/m/m/m/m/api/:path*",
        destination: "/api/:path*",
      },
    ];
  },
};

export default nextConfig;
