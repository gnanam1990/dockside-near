/**
 * M70 (Burn The Chat): the Ask model settings pass strict startup validation. Without them the API
 * starts in replay mode; with them it starts in live mode. The credential is redacted from every
 * diagnostic, and a model endpoint that would carry it in cleartext stops startup, naming only the
 * variable.
 */
import { describe, expect, it } from "vitest";
import { loadConfig, redactConfig } from "../src/index.js";

// Not a real credential: only checked for redaction.
const FAKE_CREDENTIAL = "not-real-ask-credential";

const code = (env: Record<string, string>) => {
  try {
    loadConfig(env);
    return "OK";
  } catch (e) {
    const x = e as { code?: string; details?: { name?: string } };
    return `${x.code}:${x.details?.name ?? ""}`;
  }
};

describe("M70 Ask model configuration", () => {
  it("starts in replay mode when the Ask variables are absent", () => {
    const c = loadConfig({});
    expect(c.DOCKSIDE_ASK_MODEL_API_KEY).toBeUndefined();
    expect(c.DOCKSIDE_ASK_MODEL_NAME).toBeUndefined();
    expect(c.DOCKSIDE_ASK_MODEL_BASE_URL).toBeUndefined();
  });

  it("accepts the live Ask variables at startup", () => {
    const c = loadConfig({
      DOCKSIDE_ASK_MODEL_API_KEY: FAKE_CREDENTIAL,
      DOCKSIDE_ASK_MODEL_NAME: "test-model",
      DOCKSIDE_ASK_MODEL_BASE_URL: "https://model.example/v1",
    });
    expect(c.DOCKSIDE_ASK_MODEL_NAME).toBe("test-model");
    expect(c.DOCKSIDE_ASK_MODEL_BASE_URL).toBe("https://model.example/v1");
    expect(code({ DOCKSIDE_ASK_MODEL_API_KEY: FAKE_CREDENTIAL, DOCKSIDE_ASK_MODEL_NAME: "m" })).toBe("OK");
    expect(code({ DOCKSIDE_ASK_MODEL_BASE_URL: "http://127.0.0.1:9100/v1" })).toBe("OK");
    expect(code({ DOCKSIDE_ASK_MODEL_BASE_URL: "" })).toBe("OK");
  });

  it("redacts the model credential from diagnostics", () => {
    const c = loadConfig({ DOCKSIDE_ASK_MODEL_API_KEY: FAKE_CREDENTIAL, DOCKSIDE_ASK_MODEL_NAME: "m" });
    const shown = redactConfig(c);
    expect(shown["DOCKSIDE_ASK_MODEL_API_KEY"]).toBe("[REDACTED]");
    expect(JSON.stringify(shown)).not.toContain(FAKE_CREDENTIAL);
  });

  it("refuses a cleartext model endpoint off loopback, naming only the variable", () => {
    expect(code({ DOCKSIDE_ASK_MODEL_BASE_URL: "http://model.example/v1" })).toBe(
      "CONFIG_INVALID:DOCKSIDE_ASK_MODEL_BASE_URL",
    );
    expect(code({ DOCKSIDE_ASK_MODEL_BASE_URL: "not a url" })).toBe(
      "CONFIG_INVALID:DOCKSIDE_ASK_MODEL_BASE_URL",
    );
    expect(code({ DOCKSIDE_ASK_MODEL_BASE_URL: "ftp://model.example/v1" })).toBe(
      "CONFIG_INVALID:DOCKSIDE_ASK_MODEL_BASE_URL",
    );
  });

  it("refuses a model endpoint that carries a secret in its user, query or fragment, without echoing it", () => {
    for (const url of [
      "https://user:leaky@model.example/v1",
      "https://model.example/v1?key=leaky",
      "https://model.example/v1#leaky",
    ]) {
      expect(code({ DOCKSIDE_ASK_MODEL_BASE_URL: url })).toBe("CONFIG_INVALID:DOCKSIDE_ASK_MODEL_BASE_URL");
      try {
        loadConfig({ DOCKSIDE_ASK_MODEL_BASE_URL: url });
      } catch (e) {
        expect(JSON.stringify({ e, m: (e as Error).message })).not.toContain("leaky");
      }
    }
  });

  it("treats blank Ask settings as unset", () => {
    const c = loadConfig({
      DOCKSIDE_ASK_MODEL_API_KEY: "  ",
      DOCKSIDE_ASK_MODEL_NAME: "",
      DOCKSIDE_ASK_MODEL_BASE_URL: "   ",
    });
    expect(c.DOCKSIDE_ASK_MODEL_API_KEY).toBeUndefined();
    expect(c.DOCKSIDE_ASK_MODEL_NAME).toBeUndefined();
    expect(c.DOCKSIDE_ASK_MODEL_BASE_URL).toBeUndefined();
    expect(loadConfig({ DOCKSIDE_ASK_MODEL_NAME: " test-model " }).DOCKSIDE_ASK_MODEL_NAME).toBe(
      "test-model",
    );
  });
});
