import { toNodeHandler } from "better-auth/node";
import { auth } from "../../lib/auth.js";

// Better Auth reads the raw request stream; Vercel's body parser must stay disabled.
export const config = { api: { bodyParser: false } };

const betterAuthHandler = toNodeHandler(auth.handler);

export default function handler(req, res) {
  // Vercel's file-based API routing can resolve the one-segment auth catch-all
  // while nested Better Auth endpoints need an explicit rewrite. Restore only
  // the two supported nested paths before handing the request to Better Auth.
  const requestUrl = new URL(req.url || "/", "http://localhost");
  const authPath = requestUrl.searchParams.get("__authPath");
  const allowedNestedPaths = new Set([
    "/api/auth/sign-up/email",
    "/api/auth/sign-in/email"
  ]);

  if (allowedNestedPaths.has(authPath)) {
    requestUrl.searchParams.delete("__authPath");
    req.url = authPath + requestUrl.search;
  }

  return betterAuthHandler(req, res);
}
