import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { errorOf, parseSession } from "@/lib/auth";

describe("session (L-R3)", () => {
  it("is valid exactly until it expires", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4e12 }), fc.integer({ min: -1e9, max: 1e9 }), (exp, delta) => {
        const text = JSON.stringify({ token: "t", role: "viewer", email: "a@b.c", expiresAt: new Date(exp).toISOString() });
        const s = parseSession(text, exp + delta);
        expect(s !== null).toBe(delta < 0);
      }),
    );
  });

  it("rejects broken or partial data", () => {
    expect(parseSession(null, 0)).toBeNull();
    expect(parseSession("{nope", 0)).toBeNull();
    expect(parseSession(JSON.stringify({ token: "t" }), 0)).toBeNull();
    expect(parseSession(JSON.stringify({ token: "t", role: "guest", expiresAt: "soon" }), 0)).toBeNull();
  });
});

describe("errors (L-R1)", () => {
  it("maps Core API codes to messages", () => {
    expect(errorOf(401, "NE1105")).toBe("credentials");
    expect(errorOf(429, "NE1103")).toBe("rate_limited");
    expect(errorOf(503, undefined)).toBe("server");
    expect(errorOf(422, undefined)).toBe("invalid");
    expect(errorOf(404, undefined)).toBe("unavailable");
    expect(errorOf(409, undefined)).toBe("exists");
  });
});
