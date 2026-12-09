import { describe, expect, it } from "vitest";
import { hashPasswordForStorage } from "../lib/passwords";
async function verifyPbkdf2Password(candidate: string, storedHash: string): Promise<boolean> {
  const [saltHex, expectedHex] = storedHash.split(":");
  const salt = new Uint8Array(saltHex.match(/.{1,2}/g)?.map((byte) => parseInt(byte, 16)) || []);
  const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(candidate), "PBKDF2", false, ["deriveBits"]);
  const derived = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, keyMaterial, 256);
  const actualHex = Array.from(new Uint8Array(derived)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return actualHex === expectedHex;
}

describe("password hashing", () => {
  it("creates salted PBKDF2 hashes accepted by the edge verifier", async () => {
    const stored = await hashPasswordForStorage("correct horse battery");
    expect(stored).toMatch(/^[a-f0-9]{32}:[a-f0-9]{64}$/);
    await expect(verifyPbkdf2Password("correct horse battery", stored)).resolves.toBe(true);
    await expect(verifyPbkdf2Password("wrong password", stored)).resolves.toBe(false);
  });
});
