import { toNodeHandler } from "better-auth/node";
import { auth } from "../../lib/auth.js";

// Better Auth reads the raw request stream; Vercel's body parser must stay disabled.
export const config = { api: { bodyParser: false } };
export default toNodeHandler(auth.handler);
