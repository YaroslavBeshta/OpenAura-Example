import cors from "cors";
import express from "express";
import { config } from "./config.js";
import "./db.js";
import { authRouter } from "./routes/auth.js";
import { invoicesRouter } from "./routes/invoices.js";
import { OpenAuraError } from "./openaura/client.js";

const app = express();

app.use(
  cors({
    origin: config.corsOrigin,
    allowedHeaders: ["Content-Type", "Authorization", "X-Tenant-Id"],
  }),
);
app.use(express.json());

app.get("/healthz", (_req, res) => {
  res.json({
    status: "ok",
    openauraConfigured: Boolean(config.openaura.appApiKey),
  });
});

app.use("/api/auth", authRouter);
app.use("/api/tenants/:tenantId/invoices", invoicesRouter);

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error(err);
    if (err instanceof OpenAuraError) {
      res.status(502).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: "Internal server error" });
  },
);

app.listen(config.port, () => {
  console.log(`AuraBooks API listening on http://localhost:${config.port}`);
  console.log(`OpenAura → ${config.openaura.url}`);
});
