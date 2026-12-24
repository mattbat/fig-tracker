import type { BetaInfo } from '../scripts/beta-lib.mjs';

export const BETA: BetaInfo | null = __BETA__;

export function versionLabel(beta = BETA): string {
  return beta ? `${__APP_VERSION__} beta · ${beta.branch} · ${__COMMIT__}` : __APP_VERSION__;
}
