import { CredentialStoreClient } from '@aviation/shared-sdk/credentials';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";

const mountedKey = "/run/aviation/aero_key.txt";
const maxKeyBytes = 4096;

function privateDirectory(directory: string, uid: number, ownerOnly: boolean): boolean {
  try {
    const entry = lstatSync(directory);
    const mode = entry.mode & 0o7777;
    if (!entry.isDirectory() || entry.uid !== uid || (ownerOnly ? mode !== 0o700 : (mode & 0o022) !== 0)) {
      throw new Error("Insecure directory");
    }
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

function readKey(path: string, uid: number): string | undefined {
  let fd: number;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const buffer = Buffer.alloc(maxKeyBytes + 3);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.uid !== uid || info.nlink !== 1 || (info.mode & 0o7777) !== 0o600
      || info.size > maxKeyBytes + 2) throw new Error("Insecure key file");
    let offset = 0;
    while (offset < buffer.length) {
      const bytes = readSync(fd, buffer, offset, buffer.length - offset, null);
      if (bytes === 0) break;
      offset += bytes;
    }
    const key = buffer.subarray(0, offset).toString("utf8").replace(/\r?\n$/, "");
    if (!/^[!-~]{1,4096}$/.test(key) || key.startsWith("AVIATION_TRACKING_AEROAPI_KEY=")) {
      throw new Error("Invalid key format");
    }
    return key;
  } finally {
    buffer.fill(0);
    closeSync(fd);
  }
}

export function loadAeroKey(
  environment: NodeJS.ProcessEnv,
  startupArgs: string[],
  account: () => { uid: number; homedir: string } = () => userInfo({ encoding: "utf8" }),
  mountPath = mountedKey,
): string | undefined {
  if (environment.AVIATION_TRACKING_ENABLED !== "1" || environment.AVIATION_E2E_RUN_ID) return undefined;
  if (environment.AVIATION_CREDENTIAL_CLIENT) {
    const key = new CredentialStoreClient({ executable: environment.AVIATION_CREDENTIAL_CLIENT,
      endpoint: environment.AVIATION_CREDENTIAL_ENDPOINT, socket: environment.AVIATION_CREDENTIAL_SOCKET,
      expectedService: 'flight-tracker' }).getSecret('AEROAPI_KEY');
    if (key && (!/^[!-~]{1,4096}$/.test(key) || key.startsWith("AVIATION_TRACKING_AEROAPI_KEY="))) throw new Error('Invalid AeroAPI credential.');
    return key;
  }
  const modes = startupArgs.filter(arg => arg === "--tracking-container" || arg.startsWith("--tracking-container="));
  try {
    if (modes.length) {
      if (modes.length !== 1) throw new Error("Ambiguous startup mode");
      if (modes[0] === "--tracking-container") return undefined;
      const match = /^--tracking-container=(\d{1,10})$/.exec(modes[0]);
      if (!match) throw new Error("Invalid ownership configuration");
      const key = readKey(mountPath, Number(match[1]));
      if (!key) throw new Error("Missing mounted key");
      return key;
    }
    const { uid, homedir } = account();
    const config = join(homedir, ".config");
    const directory = join(config, "aviation");
    if (!privateDirectory(config, uid, false) || !privateDirectory(directory, uid, true)) return undefined;
    return readKey(join(directory, "aero_key.txt"), uid);
  } catch {
    throw new Error("AeroAPI credential file is invalid or inaccessible. Verify the configured account, path and permissions.");
  }
}
