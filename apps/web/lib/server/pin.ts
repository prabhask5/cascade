import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";

// argon2id with OWASP's recommended parameters (19 MiB, 2 passes), in WebAssembly: the same
// code on every processor the image is built for, with nothing compiled per machine.
const PARAMETERS = { parallelism: 1, iterations: 2, memorySize: 19_456, hashLength: 32 };

/** A PIN is 6 to 12 digits. */
export const isValidPin = (pin: string): boolean => /^\d{6,12}$/.test(pin);

/** What the sign-in screen needs to draw itself: a dot for each digit. */
export interface PinShape {
  kind: "digits";
  length: number;
}
export const shapeOf = (pin: string): PinShape => ({ kind: "digits", length: pin.length });

export function hashPin(pin: string): Promise<string> {
  return argon2id({ ...PARAMETERS, password: pin, salt: randomBytes(16), outputType: "encoded" });
}

export async function verifyPin(pinHash: string, pin: string): Promise<boolean> {
  try {
    return await argon2Verify({ password: pin, hash: pinHash });
  } catch {
    return false;
  }
}

export const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}
