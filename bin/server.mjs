import { startServer } from "../src/server.mjs";
startServer({ port: Number(process.env.PORT || 8787) });
