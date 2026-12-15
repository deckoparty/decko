// Synthetic bearer only: ppt.aa. followed by 64 "a"s. No external services.
import { local } from "./local.mjs";
const { mf } = await local();
console.log((await mf.ready).origin);
const stop = () => mf.dispose().then(() => process.exit());
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
setTimeout(stop, 15 * 60_000).unref();
