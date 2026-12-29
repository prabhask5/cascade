import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";

// argon2id with OWASP's recommended parameters (19 MiB, 2 passes), in WebAssembly: the same
// code on every processor the image is built for, with nothing compiled per machine.
const PARAMETERS = { parallelism: 1, iterations: 2, memorySize: 19_456, hashLength: 32 };

/** A passcode is 6 to 12 digits. */
export const isPasscode = (passcode: string): boolean => /^\d{6,12}$/.test(passcode);

/** What the sign-in screen needs to draw itself: a dot for each digit. */
export interface PasscodeShape {
  kind: "digits";
  length: number;
}
export const shapeOf = (passcode: string): PasscodeShape => ({
  kind: "digits",
  length: passcode.length,
});

export function hashPasscode(passcode: string): Promise<string> {
  return argon2id({
    ...PARAMETERS,
    password: passcode,
    salt: randomBytes(16),
    outputType: "encoded",
  });
}

export async function verifyPasscode(passcodeHash: string, passcode: string): Promise<boolean> {
  try {
    return await argon2Verify({ password: passcode, hash: passcodeHash });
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
