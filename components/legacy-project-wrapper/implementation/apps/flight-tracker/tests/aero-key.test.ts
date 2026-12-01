import { chmodSync, linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { loadAeroKey } from "../src/aero-key";

const enabled = { AVIATION_TRACKING_ENABLED: "1" };
const secret = "synthetic-aeroapi-key";
const scratch: string[] = [];
afterEach(() => {
  for (const directory of scratch.splice(0)) rmSync(directory, { recursive: true, force: true });
});
function fixture() {
  const home = mkdtempSync(join(tmpdir(), "aviation-key-"));
  scratch.push(home);
  const config = join(home, ".config");
  const dir = join(config, "aviation");
  const key = join(dir, "aero_key.txt");
  const account = () => ({ uid: process.getuid!(), homedir: home });
  mkdirSync(config, { mode: 0o755 });
  mkdirSync(dir, { mode: 0o700 });
  chmodSync(dir, 0o700);
  return { dir, key, account };
}

it("uses the explicit runtime account and accepts a plain key with one terminal newline", () => {
  const { key, account } = fixture();
  expect(loadAeroKey(enabled, [], account)).toBeUndefined();
  writeFileSync(key, secret + "\r\n", { mode: 0o600 });
  expect(loadAeroKey(enabled, [], account)).toBe(secret);
});

it("refuses insecure directories and key modes, links and incorrect ownership", () => {
  const { dir, key, account } = fixture();
  const other = join(dir, "other");
  writeFileSync(other, secret, { mode: 0o600 });
  symlinkSync(other, key);
  expect(() => loadAeroKey(enabled, [], account)).toThrow("credential file is invalid");
  rmSync(key);
  linkSync(other, key);
  expect(() => loadAeroKey(enabled, [], account)).toThrow("credential file is invalid");
  rmSync(other);
  chmodSync(key, 0o640);
  expect(() => loadAeroKey(enabled, [], account)).toThrow("credential file is invalid");
  chmodSync(key, 0o600);
  const wrongOwner = () => ({ ...account(), uid: account().uid + 1 });
  expect(() => loadAeroKey(enabled, ["--tracking-container=" + wrongOwner().uid], wrongOwner, key)).toThrow("credential file is invalid");
  chmodSync(dir, 0o750);
  expect(() => loadAeroKey(enabled, [], account)).toThrow("credential file is invalid");
});

it.each(["two\nlines", "AVIATION_TRACKING_AEROAPI_KEY=placeholder", "A".repeat(4097)])(
  "rejects malformed key contents with a fixed diagnostic (%#)", value => {
    const { key, account } = fixture();
    writeFileSync(key, value, { mode: 0o600 });
    expect(() => loadAeroKey(enabled, [], account)).toThrow(
      "AeroAPI credential file is invalid or inaccessible. Verify the configured account, path and permissions.",
    );
  },
);

it("uses only the bound file in containers and bypasses key reads when disabled or in E2E", () => {
  const { key, account } = fixture();
  const incidentalAccount = vi.fn(account);
  const mounted = ["--tracking-container=" + account().uid];
  expect(() => loadAeroKey(enabled, mounted, incidentalAccount, key)).toThrow("credential file is invalid");
  writeFileSync(key, secret, { mode: 0o600 });
  expect(loadAeroKey(enabled, mounted, incidentalAccount, key)).toBe(secret);
  expect(loadAeroKey(enabled, ["--tracking-container"], incidentalAccount, key)).toBeUndefined();
  expect(loadAeroKey({}, [], incidentalAccount)).toBeUndefined();
  expect(loadAeroKey({ ...enabled, AVIATION_E2E_RUN_ID: "dummy" }, [], incidentalAccount)).toBeUndefined();
  expect(incidentalAccount).not.toHaveBeenCalled();
});

it("uses an enrolled compiled client and never falls back to the provider file", () => {
  const { dir, key, account } = fixture();
  writeFileSync(key, secret, { mode: 0o600 });
  const client = join(dir, "client");
  writeFileSync(client, '#!/usr/bin/env node\nconsole.log(JSON.stringify({schema:"aviation/credential-response@1",data:{service:"flight-tracker",found:true,revision:1,value:"synthetic-central-aeroapi"}}));\n', {mode:0o700});
  expect(loadAeroKey({...enabled,AVIATION_CREDENTIAL_CLIENT:client}, [], account)).toBe("synthetic-central-aeroapi");
  writeFileSync(client, '#!/usr/bin/env node\nprocess.exit(1);\n', {mode:0o700});
  expect(() => loadAeroKey({...enabled,AVIATION_CREDENTIAL_CLIENT:client}, [], account)).toThrow("Credential service request failed");
});
