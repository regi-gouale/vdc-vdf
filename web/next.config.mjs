import { PHASE_PRODUCTION_BUILD } from "next/constants.js";

export default (phase) => ({
  ...(process.env.VDC_VERCEL === "1" ? {} : {output: "export", trailingSlash: true}),
  images: {unoptimized: true},
  ...(phase === PHASE_PRODUCTION_BUILD ? {devIndicators: false} : {}),
});
