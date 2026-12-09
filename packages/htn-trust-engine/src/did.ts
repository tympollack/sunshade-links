import nacl from "tweetnacl";

export interface DidDocument {
  id: string; // e.g. "did:sunshade:tenant_123"
  publicKeyHex?: string;
  created: string;
}

export interface DidVerificationResult {
  valid: boolean;
  did: string;
  algorithm: string;
  error?: string;
}

/**
 * Validates SunShade and W3C DID string formatting
 */
export function validateDidFormat(did: string): boolean {
  if (!did || typeof did !== "string") return false;
  // Standard format: did:<method>:<method-specific-id>
  const didRegex = /^did:[a-z0-9]+:[a-zA-Z0-9._:%-]+$/;
  return didRegex.test(did);
}

function hexToBytes(hex: string): Uint8Array {
  if (!/^[a-fA-F0-9]+$/.test(hex) || hex.length % 2 !== 0) {
    throw new Error("Invalid hex input");
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Verifies Ed25519 cryptographic signature against data and public key
 */
export function verifyEd25519Signature(
  data: string | Uint8Array,
  signatureHex: string,
  publicKeyHex: string
): boolean {
  try {
    const publicKey = hexToBytes(publicKeyHex);
    if (publicKey.length !== 32) {
      return false;
    }

    const signature = hexToBytes(signatureHex);
    const message = typeof data === "string" ? new TextEncoder().encode(data) : data;

    return nacl.sign.detached.verify(message, signature, publicKey);
  } catch {
    return false;
  }
}
