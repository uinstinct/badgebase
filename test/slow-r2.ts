// The service with a bucket that is slow to store some Fragments, to make two writers overtake each other.
// The bucket itself is the real one.
import { env } from "cloudflare:workers";
import worker from "../src/worker.ts";

const bucket = env.FRAGMENTS as R2Bucket;
const put = bucket.put.bind(bucket);
bucket.put = (async (...args: Parameters<R2Bucket["put"]>) => {
  const fragment = String(args[1]);
  if (fragment.includes("slow.example") && !fragment.includes("fast.example")) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return put(...args);
}) as R2Bucket["put"];

export default worker;
