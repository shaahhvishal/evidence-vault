import path from "node:path";
import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
export default {
  output: "export", // static export: CloudFront rewrites /x -> /x.html
  outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."),
  transpilePackages: ["@evidence-vault/shared"],
  webpack(config) {
    // shared/hash-chain dynamically imports node:crypto; never used in the browser
    config.resolve.fallback = { ...config.resolve.fallback, crypto: false };
    return config;
  },
};
