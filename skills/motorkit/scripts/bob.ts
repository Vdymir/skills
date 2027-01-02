/**
 * Runs Bob, the modeler that reads the .pipe files: https://github.com/bndrwe/bob
 *
 *   bun bob.ts spec            # the language in one page
 *   bun bob.ts spec loft       # one word of it
 *   bun bob.ts eval part.pipe  # the report of a file
 *
 * The first time it downloads the version below and checks it. Bob runs without network where the
 * system allows it, and on a Mac it only writes in this folder and in the temporary one.
 */
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const version = "1.3.3";
const builds: Readonly<Record<string, readonly [file: string, sha256: string]>> = {
  "darwin arm64": [
    "bob-macos-arm64",
    "e2151eb35fbc8c014687c91228abc399c2a3ba27283eae95d50677c12745cb25",
  ],
  "darwin x64": [
    "bob-macos-x86_64",
    "e9a35134e9ffd17d82cc9fc6a6680e0e8ef3549ca472907d8f9ab4509de7e5d8",
  ],
  "linux x64": [
    "bob-linux-x86_64",
    "4dddf1efefe726e28ce609f941261d51837717cc09961dfd063032f098e5d7d0",
  ],
  "win32 x64": [
    "bob-windows-x86_64.exe",
    "86e5ce47b3ca822bfc3ecc7a715b67b7b1fca246243f981ea88007e21193f766",
  ],
};

async function download(): Promise<string> {
  const build = builds[`${process.platform} ${process.arch}`];
  if (build === undefined) throw new Error(`Bob has no build for ${process.platform} ${process.arch}`);
  const [file, sha256] = build;
  const folder = join(import.meta.dir, "..", "bin", version);
  const path = join(folder, file);
  if (existsSync(path)) return path;
  const url = `https://github.com/bndrwe/bob/releases/download/v${version}/${file}`;
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  const bytes = new Uint8Array(await answer.arrayBuffer());
  const found = createHash("sha256").update(bytes).digest("hex");
  if (found !== sha256) throw new Error(`${url} is not the file that was checked: ${found}`);
  mkdirSync(folder, { recursive: true });
  // Several agents may start at once, and none of them may find half of a file.
  const partial = `${path}.${process.pid}`;
  writeFileSync(partial, bytes);
  chmodSync(partial, 0o755);
  renameSync(partial, path);
  return path;
}
let bob: Promise<string> | undefined;

/** What goes before the program to leave it without network. */
function confine(): string[] {
  if (process.platform === "darwin") {
    const folders = [process.cwd(), tmpdir()].map((path) => `(subpath ${JSON.stringify(realpathSync(path))})`);
    const rules = [
      "(version 1) (allow default) (deny network*) (deny file-write*)",
      `(allow file-write* ${folders.join(" ")} (subpath "/dev"))`,
    ];
    return ["sandbox-exec", "-p", rules.join(" ")];
  }
  const bare = ["unshare", "--map-root-user", "--net"];
  const isAllowed =
    process.platform === "linux" &&
    Bun.which("unshare") !== null &&
    Bun.spawnSync([...bare, "true"], { stdout: "ignore", stderr: "ignore" }).success;
  return isAllowed ? bare : [];
}

/** Runs it once, with the text that it reads from its input. */
export async function runBob(args: readonly string[], input = ""): Promise<{ text: string; isFine: boolean }> {
  const program = await (bob ??= download());
  const run = Bun.spawn([...confine(), program, ...args], {
    stdin: new TextEncoder().encode(input),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [text, problems] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
  ]);
  return { text: text + problems, isFine: (await run.exited) === 0 };
}

if (import.meta.main) {
  const { text, isFine } = await runBob(process.argv.slice(2));
  console.log(text.trimEnd());
  process.exitCode = isFine ? 0 : 1;
}
