/// <reference types="vite/client" />
import type { BetaInfo } from '../scripts/beta-lib.mjs';

declare global {
  const __APP_VERSION__: string;
  const __BETA__: BetaInfo | null;
  const __BUILD_TIME__: string;
  const __COMMIT__: string;
}
