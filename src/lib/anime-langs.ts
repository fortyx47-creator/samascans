export const LANG_LABELS: Record<string, string> = {
  vf: "VF (Français)",
  vf1: "VF 1 (Crunchyroll)",
  vf2: "VF 2 (Netflix / ADN)",
  vqc: "VFQ",
  vostfr: "VO • VOSTFR (Japonais STFR)",
  vj: "VO Pure • Japonais RAW",
  vkr: "VO Pure • Coréen Original",
  vcn: "VO Pure • Chinois Original",
  va: "VO • Simulcast (Sub EN)",
  var: "VO • Sub AR",
};

export const SHORT_LANG_BADGES: Record<string, string> = {
  vf: "VF",
  vf1: "VF 1",
  vf2: "VF 2",
  vqc: "VFQ",
  vostfr: "VOSTFR",
  vj: "VO RAW (JP)",
  vkr: "VO (KR)",
  vcn: "VO (CN)",
  va: "VO (VA)",
  var: "VO (AR)",
};

export function isVoLanguage(code: string): boolean {
  const c = (code || "").toLowerCase();
  return ["vo", "vostfr", "vj", "vkr", "vcn", "va", "var"].includes(c);
}
