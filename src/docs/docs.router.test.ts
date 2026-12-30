import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import express from "express";
import type { Router } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { z } from "zod";
import { app } from "../app.ts";
import { prisma } from "../db/prisma.ts";
import type { Schemas } from "../middleware/validate.ts";

type JsonSchema = Record<string, unknown>;
type Ref = { $ref?: string };
type Parameter = {
  name: string;
  in: string;
  required?: boolean;
  schema: JsonSchema;
};
type Content = { "application/json": { schema: JsonSchema } };
type Operation = {
  parameters?: (Parameter & Ref)[];
  requestBody?: { required?: boolean; content: Content };
  responses: Record<string, { content?: Content } & Ref>;
};
type Description = { paths: Record<string, Record<string, Operation>> };

const DESCRIPTION_PATH = "docs/openapi.yaml";
const descriptionText = readFileSync(DESCRIPTION_PATH, "utf8");
const description = parse(descriptionText) as Description;

// Follows a $ref and keeps the keys beside it: in OpenAPI 3.1 both apply.
function resolve<T extends object>(value: T & Ref): T {
  const { $ref, ...siblings } = value;
  if ($ref === undefined) {
    return value;
  }
  let target: unknown = description;
  for (const key of $ref.replace("#/", "").split("/")) {
    target = (target as Record<string, unknown>)[key];
  }
  if (target === undefined) {
    throw new Error(`${$ref} is not in ${DESCRIPTION_PATH}`);
  }
  const resolved = resolve(target as T & Ref);
  for (const key of Object.keys(siblings)) {
    if (key in resolved && key !== "description") {
      throw new Error(`"${key}" is both beside ${$ref} and in its target`);
    }
  }
  return { ...resolved, ...siblings };
}

const describedOperations = new Map(
  Object.entries(description.paths).flatMap(([path, operations]) =>
    Object.entries(operations).map(
      ([method, operation]): [string, Operation] => [
        `${method} ${path}`,
        operation,
      ],
    ),
  ),
);

function getOperation(endpoint: string): Operation {
  const operation = describedOperations.get(endpoint);
  if (operation === undefined) {
    throw new Error(`${endpoint} is not in ${DESCRIPTION_PATH}`);
  }
  return operation;
}

// Express has no public API to list routes, so this reads its internals.
type Layer = {
  rawPath?: unknown;
  route?: {
    path: unknown;
    stack: { method?: string; handle: { schemas?: Schemas } }[];
  };
  handle: { stack?: Layer[] };
};

function toText(path: unknown): string {
  if (typeof path !== "string") {
    throw new Error(
      "Cannot read a route path. Did the internals of Express change?",
    );
  }
  return path;
}

function findEndpoints(layers: Layer[], prefix = ""): Map<string, Schemas> {
  const endpoints = new Map<string, Schemas>();
  for (const { rawPath, route, handle } of layers) {
    if (route) {
      const path =
        `${prefix}${toText(route.path)}`
          .replace(/\/+/g, "/")
          .replace(/(?<=.)\/$/, "")
          .replace(/:(\w+)/g, "{$1}") || "/";
      for (const { method, handle: handler } of route.stack) {
        const endpoint = `${method ?? "all"} ${path}`;
        endpoints.set(endpoint, {
          ...endpoints.get(endpoint),
          ...handler.schemas,
        });
      }
    } else if (handle.stack) {
      for (const [endpoint, schemas] of findEndpoints(
        handle.stack,
        `${prefix}${toText(rawPath)}`.replace(/\/$/, ""),
      )) {
        endpoints.set(endpoint, schemas);
      }
    }
  }
  return endpoints;
}

const endpoints = new Map(
  [
    ...findEndpoints((app.router as unknown as { stack: Layer[] }).stack),
  ].filter(([endpoint]) => !/ \/docs(\/|$)/.test(endpoint)),
);

describe("documentation pages", () => {
  it("shows the page without a session", async () => {
    const res = await request(app).get("/docs").redirects(1);

    expect(res.status).toBe(200);
    expect(res.text).toContain("swagger-ui");
  });

  it("returns the description without a session", async () => {
    const res = await request(app).get("/docs/openapi.yaml").buffer();

    expect(res.status).toBe(200);
    expect(res.text).toBe(descriptionText);
  });

  it("returns the description when the project is in a dot folder", async () => {
    // Inside the project, so that the copy finds node_modules.
    const projectCopy = mkdtempSync(path.resolve(".docs-test-"));
    try {
      const routerFile = "src/docs/docs.router.ts";
      for (const file of [routerFile, DESCRIPTION_PATH]) {
        cpSync(file, path.join(projectCopy, file));
      }
      const routerUrl = pathToFileURL(path.join(projectCopy, routerFile)).href;
      const { docsRouter } = (await import(routerUrl)) as {
        docsRouter: Router;
      };

      const res = await request(express().use("/docs", docsRouter))
        .get("/docs/openapi.yaml")
        .buffer();

      expect(res.status).toBe(200);
      expect(res.text).toBe(descriptionText);
    } finally {
      rmSync(projectCopy, { recursive: true, force: true });
    }
  });
});

describe("endpoints", () => {
  it("are the same in the code and in the description", () => {
    expect([...describedOperations.keys()].sort()).toEqual(
      [...endpoints.keys()].sort(),
    );
  });
});

// Keeps only the rules, in one form for Zod and for the description.
function toRules(value: JsonSchema): JsonSchema {
  const rules: JsonSchema = {};
  for (const [key, rule] of Object.entries(resolve(value))) {
    if (["$schema", "description", "example", "examples"].includes(key)) {
      continue;
    }
    if (key === "properties") {
      rules[key] = Object.fromEntries(
        Object.entries(rule as Record<string, JsonSchema>).map(
          ([name, property]) => [name, toRules(property)],
        ),
      );
    } else if (key === "required") {
      rules[key] = [...(rule as string[])].sort();
    } else {
      rules[key] = rule;
    }
  }
  // Zod adds these two; they are not rules of this API.
  if (rules["format"] === "email") {
    delete rules["pattern"];
  }
  if (rules["maximum"] === Number.MAX_SAFE_INTEGER) {
    delete rules["maximum"];
  }
  return rules;
}

function codeRules(schema: Schemas["body"]): JsonSchema | undefined {
  return schema && toRules(z.toJSONSchema(schema, { io: "input" }));
}

function describedParameterRules(
  operation: Operation,
  location: string,
): JsonSchema | undefined {
  const parameters = (operation.parameters ?? [])
    .map((parameter) => resolve<Parameter>(parameter))
    .filter((parameter) => parameter.in === location);
  if (parameters.length === 0) {
    return undefined;
  }
  const required = parameters.filter((parameter) => parameter.required);
  return toRules({
    type: "object",
    properties: Object.fromEntries(
      parameters.map(({ name, schema }) => [name, schema]),
    ),
    ...(required.length > 0 && { required: required.map(({ name }) => name) }),
  });
}

describe("input rules", () => {
  it("include the rules beside a $ref", () => {
    expect(
      toRules({
        $ref: "#/components/schemas/MediaStatus",
        default: "planned",
      }),
    ).toEqual({
      type: "string",
      enum: ["planned", "in_progress", "completed"],
      default: "planned",
    });
  });

  it("reject a rule beside a $ref that contradicts the target", () => {
    expect(() =>
      toRules({ $ref: "#/components/schemas/MediaStatus", type: "integer" }),
    ).toThrow("type");
  });

  it.each([...endpoints])("match the code: %s", (endpoint, schemas) => {
    const operation = getOperation(endpoint);
    const body = operation.requestBody;

    expect(body && toRules(body.content["application/json"].schema)).toEqual(
      codeRules(schemas.body),
    );
    expect(body?.required).toBe(schemas.body && true);
    expect(describedParameterRules(operation, "query")).toEqual(
      codeRules(schemas.query),
    );
    expect(describedParameterRules(operation, "path")).toEqual(
      codeRules(schemas.params),
    );
  });
});

const credentials = { email: "user@example.com", password: "password123" };
const MALFORMED_JSON = '{"title":';

let agent = request.agent(app);
let itemUrl = "";

beforeEach(async () => {
  // Sessions and media items are deleted together with their user.
  await prisma.user.deleteMany();

  agent = request.agent(app);
  await agent.post("/auth/register").send(credentials);
  await agent
    .post("/media")
    .send({ title: "Dune", type: "book", status: "completed", rating: 5 });
  const item = await prisma.mediaItem.findFirstOrThrow();
  itemUrl = `/media/${item.id}`;
});

function malformed(test: request.Test): request.Test {
  return test.set("Content-Type", "application/json").send(MALFORMED_JSON);
}

// Requests that cause each described response. Add a request here when an
// endpoint or a response is added.
const requests: Record<string, Record<string, (() => request.Test)[]>> = {
  "post /auth/register": {
    201: [
      () =>
        request(app)
          .post("/auth/register")
          .send({ ...credentials, email: "new@example.com" }),
    ],
    400: [
      () => request(app).post("/auth/register").send({}),
      () => malformed(request(app).post("/auth/register")),
    ],
    409: [() => request(app).post("/auth/register").send(credentials)],
  },
  "post /auth/login": {
    200: [() => request(app).post("/auth/login").send(credentials)],
    400: [
      () => request(app).post("/auth/login").send({}),
      () => malformed(request(app).post("/auth/login")),
    ],
    401: [
      () =>
        request(app)
          .post("/auth/login")
          .send({ ...credentials, password: "wrong-password" }),
    ],
  },
  "post /auth/logout": { 204: [() => agent.post("/auth/logout")] },
  "get /auth/me": {
    200: [() => agent.get("/auth/me")],
    401: [() => request(app).get("/auth/me")],
  },
  "get /media": {
    200: [
      () => agent.get("/media"),
      () => agent.get("/media?sort=-rating"),
      () => agent.get("/media?type=book"),
    ],
    400: [
      () => agent.get("/media?page=0"),
      () => agent.get("/media?sort=title"),
      () => agent.get("/media?type=music"),
    ],
    401: [() => request(app).get("/media")],
  },
  "post /media": {
    201: [
      () => agent.post("/media").send({ title: "Hades", type: "game" }),
      () =>
        agent.post("/media").send({
          title: "Her",
          type: "movie",
          status: "completed",
          rating: 4,
        }),
    ],
    400: [
      () => agent.post("/media").send({}),
      () => malformed(agent.post("/media")),
    ],
    401: [() => request(app).post("/media").send({})],
  },
  "get /media/{id}": {
    200: [() => agent.get(itemUrl)],
    400: [() => agent.get("/media/abc")],
    401: [() => request(app).get(itemUrl)],
    404: [() => agent.get("/media/999999")],
  },
  "patch /media/{id}": {
    200: [() => agent.patch(itemUrl).send({ status: "planned" })],
    400: [
      () => agent.patch(itemUrl).send({}),
      () => malformed(agent.patch(itemUrl)),
    ],
    401: [() => request(app).patch(itemUrl).send({})],
    404: [() => agent.patch("/media/999999").send({ title: "Dune" })],
  },
  "delete /media/{id}": {
    204: [() => agent.delete(itemUrl)],
    400: [() => agent.delete("/media/abc")],
    401: [() => request(app).delete(itemUrl)],
    404: [() => agent.delete("/media/999999")],
  },
};

const ajv = new Ajv2020({ strict: false, validateFormats: false });
// Makes the "#/components/..." references of the description work.
ajv.addSchema(description, "openapi", undefined, false);

function toAbsoluteRefs(schema: JsonSchema): JsonSchema {
  return JSON.parse(
    JSON.stringify(schema).replaceAll('"$ref":"#/', '"$ref":"openapi#/'),
  ) as JsonSchema;
}

describe("responses", () => {
  it.each([...endpoints.keys()])("match the code: %s", async (endpoint) => {
    const { responses } = getOperation(endpoint);
    const endpointRequests = requests[endpoint] ?? {};

    expect(
      Object.keys(responses).sort(),
      "described status codes and the requests in this test",
    ).toEqual(Object.keys(endpointRequests).sort());

    // 204 and other successes run last, because they can change the item.
    const byStatusDescending = Object.entries(endpointRequests).reverse();
    for (const [status, sends] of byStatusDescending) {
      const response = resolve(responses[status] ?? {});
      const schema = response.content?.["application/json"].schema;
      for (const send of sends) {
        const res = await send();

        expect(res.status).toBe(Number(status));
        if (schema === undefined) {
          expect(res.text).toBe("");
        } else {
          const valid = ajv.validate(toAbsoluteRefs(schema), res.body);
          expect(valid, `${status}: ${ajv.errorsText()}`).toBe(true);
        }
      }
    }
  });
});
