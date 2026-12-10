import express, { type Express, type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { ZodError } from "zod";
import pinoHttp from "pino-http";
import router from "./routes";
import authRouter from "./routes/auth";
import { logger } from "./lib/logger";
import { authMiddleware } from "./middlewares/authMiddleware";
import { csrfProtection } from "./lib/security";
import { HttpError } from "./lib/errors";

const app: Express = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
// The browser and API share one origin. Cross-origin credential access is not enabled.
app.use(helmet());
// Count malformed/oversized requests too, before allocating and parsing bodies.
app.use("/api", (_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
app.use("/api", rateLimit({ windowMs: 600000, limit: 1000, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many requests. Please wait a moment and try again." } }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "16kb" }));
app.use(cookieParser());
app.use(authMiddleware);
// Public account mutations have their own browser-bound CSRF challenge.
// Signed-in account changes apply session CSRF inside this router.
app.use("/api", authRouter);
app.use(csrfProtection);

app.use("/api", router);
app.use((_req, res) => { res.status(404).json({ error: "Endpoint not found." }); });
const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  if (res.headersSent) return;
  if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
  if (error instanceof ZodError) {
    res.status(400).json({ error: "Please check the supplied values.", details: error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) }); return;
  }
  const code = (error as { code?: string; cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code;
  if (code === "23505") { res.status(409).json({ error: "This record already exists in your municipality." }); return; }
  if (code === "23503") { res.status(409).json({ error: "This record is linked to another record. Remove that association first." }); return; }
  const bodyErrorType = (error as { type?: string })?.type;
  if (bodyErrorType === "charset.unsupported" || bodyErrorType === "encoding.unsupported") {
    res.status(415).json({ error: "The request encoding is not supported. Send UTF-8 JSON." }); return;
  }
  if (error instanceof SyntaxError || bodyErrorType === "entity.too.large") {
    res.status(400).json({ error: "The request body is invalid or too large." }); return;
  }
  req.log.error({ errorName: error instanceof Error ? error.name : "UnknownError", errorCode: code }, "Request failed");
  res.status(500).json({ error: "The request could not be completed. Please retry." });
};
app.use(errorHandler);

export default app;
