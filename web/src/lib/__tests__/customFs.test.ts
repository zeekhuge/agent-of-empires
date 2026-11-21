// @vitest-environment jsdom
// Local customization: the createDirectory wrapper keeps the server's error
// message, which the shared fetchJson helper would throw away.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDirectory } from "../customFs";

const fetchSpy = vi.fn<typeof fetch>();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createDirectory", () => {
  it("posts the parent and name, and returns the created path", async () => {
    fetchSpy.mockResolvedValue(json({ path: "/home/user/created" }, 201));

    const result = await createDirectory("/home/user", "created");

    expect(result).toEqual({ ok: true, path: "/home/user/created" });
    const [url, init] = fetchSpy.mock.calls[0] as Parameters<typeof fetch>;
    expect(url).toBe("/api/filesystem/mkdir");
    expect(init?.method).toBe("POST");
    expect(JSON.parse((init?.body as string) ?? "{}")).toEqual({ parent: "/home/user", name: "created" });
  });

  it("carries the server's message on a refusal", async () => {
    fetchSpy.mockResolvedValue(
      json({ error: "directory_exists", message: "A folder named 'created' already exists there" }, 409),
    );

    const result = await createDirectory("/home/user", "created");

    expect(result).toEqual({ ok: false, message: "A folder named 'created' already exists there" });
  });

  it("answers a generic message when the response body is unusable", async () => {
    fetchSpy.mockResolvedValue(new Response("", { status: 500 }));
    expect(await createDirectory("/home/user", "created")).toEqual({
      ok: false,
      message: "Could not create the folder",
    });

    fetchSpy.mockRejectedValue(new Error("offline"));
    expect(await createDirectory("/home/user", "created")).toEqual({
      ok: false,
      message: "Could not create the folder",
    });
  });
});
