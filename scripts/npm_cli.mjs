import process from "node:process";

export function resolveNpmInvocation(args, {
  execPath = process.execPath,
  npmExecPath = process.env.npm_execpath,
  platform = process.platform,
} = {}) {
  if (npmExecPath) {
    return {
      command: execPath,
      args: [npmExecPath, ...args],
    };
  }
  if (platform === "win32") {
    throw new Error("npm_execpath is unavailable; run this command through an npm script");
  }
  return { command: "npm", args };
}
