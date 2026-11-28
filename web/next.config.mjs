import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

export default (phase) => ({
  skipTrailingSlashRedirect: true,
  images: {unoptimized: true},
  serverExternalPackages: ["miniflare"],
  outputFileTracingExcludes: {
    "/api/**/*": [
      "./node_modules/miniflare/**/*",
      "./node_modules/workerd/**/*",
      "./node_modules/@cloudflare/workerd-*/**/*",
    ],
  },
  ...(phase === PHASE_PRODUCTION_BUILD ? {devIndicators: false} : {}),
});
