import { createApp } from "./app.ts";
import { connect } from "./chain.ts";
import { config } from "./config.ts";

const app = createApp(config, await connect(config));
app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`StockPacks server on http://localhost:${config.port}`);
});
