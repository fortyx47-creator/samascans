"use client";

const TOKEN_KEY = "samascan_reader_token_v1";
const PSEUDO_KEY = "samascan_reader_pseudo_v1";

export function getReaderToken(): string {
  if (typeof window === "undefined") return "";
  let token = window.localStorage.getItem(TOKEN_KEY);
  if (!token) {
    token =
      "rdr_" +
      Math.random().toString(36).slice(2, 10) +
      "_" +
      Date.now().toString(36);
    window.localStorage.setItem(TOKEN_KEY, token);
  }
  return token;
}

export function getReaderPseudo(): string {
  if (typeof window === "undefined") return "Lecteur VF";
  return window.localStorage.getItem(PSEUDO_KEY) || "Nakama_VF";
}

export function setReaderPseudo(pseudo: string): void {
  if (typeof window === "undefined") return;
  const clean = pseudo.trim().slice(0, 28) || "Nakama_VF";
  window.localStorage.setItem(PSEUDO_KEY, clean);
}
