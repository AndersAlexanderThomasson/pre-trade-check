import { mkdir, rename, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const apiDir = path.join(root, "src/app/api");
const parked = path.join(root, ".api-parked");

function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit", env: { ...process.env, ...env } });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} failed: ${code}`))));
  });
}

await rm(parked, { recursive: true, force: true });
await rename(apiDir, parked);
try {
  await rm(path.join(root, "out"), { recursive: true, force: true });
  await run("npx", ["next", "build"], {
    CAPACITOR_BUILD: "1",
    NEXT_PUBLIC_OFFLINE: "1",
  });
} finally {
  await rename(parked, apiDir);
}

await mkdir(path.join(root, "out"), { recursive: true });
console.log("android web build ready in out/");
