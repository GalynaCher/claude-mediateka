import path from "node:path";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";

const DOCS_DIR = path.resolve(import.meta.dirname, "../../docs");

export const docsRouter = Router();

docsRouter.get("/openapi.yaml", (_req, res) => {
  // With an absolute path and no root, Express answers 404 when any folder in
  // the path starts with a dot.
  res.sendFile("openapi.yaml", { root: DOCS_DIR });
});
docsRouter.use(swaggerUi.serve);
docsRouter.get(
  "/",
  swaggerUi.setup(undefined, {
    customSiteTitle: "Mediateka API",
    swaggerOptions: {
      url: "/docs/openapi.yaml",
      // Do not send the description to the online validator of Swagger.
      validatorUrl: null,
    },
  }),
);
