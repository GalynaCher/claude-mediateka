import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../app.ts";
import { prisma } from "../db/prisma.ts";

// An agent keeps the session cookie between requests, like a browser.
let agent = request.agent(app);

beforeEach(async () => {
  // Sessions and media items are deleted together with their user.
  await prisma.user.deleteMany();

  agent = request.agent(app);
  await agent
    .post("/auth/register")
    .send({ email: "user@example.com", password: "password123" });
});

describe("POST /media", () => {
  it("creates an item with the planned status by default", async () => {
    const res = await agent
      .post("/media")
      .send({ title: "Dune", type: "book" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      title: "Dune",
      type: "book",
      status: "planned",
      rating: null,
      completedAt: null,
    });
  });

  it("sets the completion date when creating a completed item", async () => {
    await agent
      .post("/media")
      .send({ title: "Dune", type: "book", status: "completed", rating: 5 });

    const item = await prisma.mediaItem.findFirstOrThrow();
    expect(item.completedAt).toBeInstanceOf(Date);
  });

  it("rejects an item without a title", async () => {
    const res = await agent.post("/media").send({ type: "book" });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.title");
  });
});

describe("GET /media/:id", () => {
  it("returns an item by id", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.get(`/media/${item.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: item.id, title: "Dune" });
  });

  it("returns 404 for an item that does not exist", async () => {
    const res = await agent.get("/media/999999");

    expect(res.status).toBe(404);
  });
});

describe("PATCH /media/:id", () => {
  it("updates the title of an item", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent
      .patch(`/media/${item.id}`)
      .send({ title: "Dune Messiah" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ title: "Dune Messiah", type: "book" });
  });

  it("rejects an empty update", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.patch(`/media/${item.id}`).send({});

    expect(res.status).toBe(400);
  });
});

describe("DELETE /media/:id", () => {
  it("deletes an item", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.delete(`/media/${item.id}`);

    expect(res.status).toBe(204);
    expect(await prisma.mediaItem.count()).toBe(0);
  });
});

describe("GET /media", () => {
  it("returns 401 without a session", async () => {
    const res = await request(app).get("/media");

    expect(res.status).toBe(401);
  });

  it("lists the newest items first by default", async () => {
    await agent.post("/media").send({ title: "First", type: "book" });
    await agent.post("/media").send({ title: "Second", type: "book" });
    await agent.post("/media").send({ title: "Third", type: "book" });

    const res = await agent.get("/media");

    expect(res.body).toMatchObject({
      items: [{ title: "Third" }, { title: "Second" }, { title: "First" }],
    });
  });

  it("filters items by status", async () => {
    await agent
      .post("/media")
      .send({ title: "Dune", type: "book", status: "completed" });
    await agent
      .post("/media")
      .send({ title: "Hades", type: "game", status: "planned" });

    const res = await agent.get("/media?status=completed");

    expect(res.body).toMatchObject({
      items: [{ title: "Dune" }],
      totalItems: 1,
    });
  });

  it("returns the requested page with the totals", async () => {
    await agent.post("/media").send({ title: "First", type: "book" });
    await agent.post("/media").send({ title: "Second", type: "book" });
    await agent.post("/media").send({ title: "Third", type: "book" });

    const res = await agent.get("/media?page=2&perPage=2");

    expect(res.body).toMatchObject({
      items: [{ title: "First" }],
      page: 2,
      perPage: 2,
      totalItems: 3,
      totalPages: 2,
    });
  });

  it("rejects an invalid page number", async () => {
    const res = await agent.get("/media?page=0");

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.page");
  });
});

describe("GET /media sorted by rating", () => {
  // From the oldest to the newest.
  const items = [
    { title: "Rated 3", type: "book", status: "completed", rating: 3 },
    { title: "Old rated 5", type: "movie", status: "completed", rating: 5 },
    { title: "Planned", type: "game", status: "planned" },
    { title: "Rated 1", type: "book", status: "completed", rating: 1 },
    { title: "Completed unrated", type: "series", status: "completed" },
    { title: "New rated 5", type: "book", status: "completed", rating: 5 },
    { title: "In progress", type: "game", status: "in_progress" },
  ];
  const unratedNewestFirst = ["In progress", "Completed unrated", "Planned"];
  const highestFirst = [
    "New rated 5",
    "Old rated 5",
    "Rated 3",
    "Rated 1",
    ...unratedNewestFirst,
  ];
  const lowestFirst = [
    "Rated 1",
    "Rated 3",
    "New rated 5",
    "Old rated 5",
    ...unratedNewestFirst,
  ];

  beforeEach(async () => {
    for (const item of items) {
      await agent.post("/media").send(item);
    }
  });

  async function listTitles(query: string): Promise<string[]> {
    const res = await agent.get(`/media?${query}`);
    expect(res.status).toBe(200);
    const { items } = res.body as { items: { title: string }[] };
    return items.map(({ title }) => title);
  }

  it("sorts from highest to lowest with unrated items last", async () => {
    expect(await listTitles("sort=-rating")).toEqual(highestFirst);
  });

  it("sorts from lowest to highest with unrated items last", async () => {
    expect(await listTitles("sort=rating")).toEqual(lowestFirst);
  });

  it("sorts the whole list before it is split into pages", async () => {
    const res = await agent.get("/media?sort=-rating&perPage=3&page=2");

    expect(res.body).toMatchObject({
      items: highestFirst.slice(3, 6).map((title) => ({ title })),
      totalItems: 7,
      totalPages: 3,
    });
  });

  it("works together with the status filter", async () => {
    expect(await listTitles("status=completed&sort=rating")).toEqual([
      "Rated 1",
      "Rated 3",
      "New rated 5",
      "Old rated 5",
      "Completed unrated",
    ]);
  });

  it.each(["rating", "-rating"])(
    "lists the newest unrated items first with sort=%s",
    async (sort) => {
      await agent
        .post("/media")
        .send({ title: "New planned", type: "book", status: "planned" });

      expect(await listTitles(`status=planned&sort=${sort}`)).toEqual([
        "New planned",
        "Planned",
      ]);
    },
  );

  it.each([
    "sort=title",
    "sort=%2Brating",
    "sort=",
    "sort=rating&sort=-rating",
  ])("rejects %s", async (query) => {
    const res = await agent.get(`/media?${query}`);

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty("errors.sort");
  });
});

describe("GET /media filtered by type", () => {
  // From the oldest to the newest.
  const items = [
    { title: "Alien", type: "movie", status: "completed", rating: 3 },
    { title: "Dune", type: "book", status: "completed", rating: 5 },
    { title: "Her", type: "movie", status: "completed", rating: 5 },
    { title: "Hades", type: "game", status: "planned" },
    { title: "Arrival", type: "movie", status: "planned" },
    { title: "Dark", type: "series", status: "in_progress" },
    { title: "Emma", type: "book", status: "planned" },
  ];

  beforeEach(async () => {
    for (const item of items) {
      await agent.post("/media").send(item);
    }
  });

  it.each([
    ["movie", ["Arrival", "Her", "Alien"]],
    ["book", ["Emma", "Dune"]],
    ["series", ["Dark"]],
    ["game", ["Hades"]],
  ])("lists only items of the type %s, newest first", async (type, titles) => {
    const res = await agent.get(`/media?type=${type}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      items: titles.map((title) => ({ title, type })),
      totalItems: titles.length,
      totalPages: 1,
    });
  });

  it("works together with the status filter and sorting", async () => {
    const res = await agent.get(
      "/media?type=movie&status=completed&sort=-rating",
    );

    expect(res.body).toMatchObject({
      items: [{ title: "Her" }, { title: "Alien" }],
      totalItems: 2,
    });
  });

  it("filters the whole list before it is split into pages", async () => {
    const res = await agent.get("/media?type=movie&perPage=2&page=2");

    expect(res.body).toMatchObject({
      items: [{ title: "Alien" }],
      totalItems: 3,
      totalPages: 2,
    });
  });

  it("returns an empty list when no item matches", async () => {
    const res = await agent.get("/media?type=game&status=completed");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      items: [],
      totalItems: 0,
      totalPages: 0,
    });
  });

  it.each(["type=music", "type=", "type=Book", "type=book&type=movie"])(
    "rejects %s",
    async (query) => {
      const res = await agent.get(`/media?${query}`);

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty("errors.type");
    },
  );
});

describe("another user's items", () => {
  beforeEach(async () => {
    const otherAgent = request.agent(app);
    await otherAgent
      .post("/auth/register")
      .send({ email: "other@example.com", password: "password123" });
    await otherAgent.post("/media").send({ title: "Hades", type: "game" });
  });

  it("returns 404 when reading another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.get(`/media/${item.id}`);

    expect(res.status).toBe(404);
  });

  it("returns 404 and changes nothing when updating another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.patch(`/media/${item.id}`).send({ title: "Mine" });

    expect(res.status).toBe(404);
    expect(await prisma.mediaItem.findFirstOrThrow()).toEqual(item);
  });

  it("returns 404 and keeps the item when deleting another user's item", async () => {
    const item = await prisma.mediaItem.findFirstOrThrow();

    const res = await agent.delete(`/media/${item.id}`);

    expect(res.status).toBe(404);
    expect(await prisma.mediaItem.count()).toBe(1);
  });

  it("lists only the user's own items", async () => {
    await agent.post("/media").send({ title: "Dune", type: "book" });

    const res = await agent.get("/media");

    expect(res.body).toMatchObject({
      items: [{ title: "Dune" }],
      totalItems: 1,
    });
  });
});
