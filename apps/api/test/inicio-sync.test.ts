import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inicioSyncCliente } from "@zen/shared";

describe("inicioSyncCliente", () => {
  it("1º de janeiro do ano anterior", () => {
    assert.equal(inicioSyncCliente("2026-12-09"), "2025-01-01");
    assert.equal(inicioSyncCliente("2027-01-01"), "2026-01-01");
  });
});
