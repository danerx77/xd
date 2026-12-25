/**
 * (1.16.0) Marka wydania w interfejsie. Wydanie „hdiff” (HDiff Folder Patcher) nie pokazuje „xdp” ani „xdelta”:
 * rozszerzenie kontenera patcha to .hdp (ten sam format co .xdp), a zdania o xdelta są pomijane.
 * To samo robi `Brand.Ui()` w lite/XdpLite.cs.
 */
export type Flavor = "full" | "hdiff";

export const patchExt = (flavor: Flavor): string => (flavor === "hdiff" ? ".hdp" : ".xdp");

export function ui(flavor: Flavor, text: string): string {
  if (flavor !== "hdiff") return text;
  return text.replace(/\s*[^.]*xdelta[^.]*\./gi, "").split(".xdp").join(".hdp");
}
