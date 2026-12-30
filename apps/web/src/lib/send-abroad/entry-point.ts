import { featureFlags } from "@/lib/feature-flags";

/**
 * Where "Enviar" leads in the menus; `null` hides it. The sending abroad takes
 * the place of the older `/enviar` when both flags are on: one item only.
 */
export function sendHref(): string | null {
  if (featureFlags.enviarExterior) return "/enviar-exterior";
  return featureFlags.enviar ? "/enviar" : null;
}
