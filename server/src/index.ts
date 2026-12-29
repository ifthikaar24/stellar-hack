import type { Express } from "express";
import { createApp } from "./api.ts";
import { connect } from "./chain.ts";
import { config } from "./config.ts";

const app: Express = createApp(config, connect(config));
app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`StockPacks server on http://localhost:${config.port}`);
});

/** Vercel calls the app directly instead of through the port. */
export default app;
