// @vitest-environment jsdom
// Local customization: New-folder creation in DirectoryBrowser. Upstream's own
// browse coverage lives in the pristine DirectoryBrowser.test.tsx.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { BrowseResponse } from "../../lib/types";

const browseFilesystem = vi.fn();
const getHomePath = vi.fn();
const createDirectory = vi.fn();

vi.mock("../../lib/api", () => ({
  browseFilesystem: (...args: unknown[]) => browseFilesystem(...args),
  getHomePath: () => getHomePath(),
}));

vi.mock("../../lib/customFs", () => ({
  createDirectory: (...args: unknown[]) => createDirectory(...args),
}));

import { DirectoryBrowser } from "../DirectoryBrowser";

function response(entries: BrowseResponse["entries"]): BrowseResponse & { ok: boolean } {
  return { entries, has_more: false, ok: true };
}

function dir(name: string, path = `/home/user/${name}`) {
  return { name, path, is_dir: true, is_git_repo: false };
}

afterEach(() => {
  window.localStorage.clear();
  browseFilesystem.mockReset();
  getHomePath.mockReset();
  createDirectory.mockReset();
});

async function rendered(onSelect = vi.fn()) {
  getHomePath.mockResolvedValue("/home/user");
  browseFilesystem.mockImplementation(async (path: string) =>
    path === "/home/user/created" ? response([]) : response([dir("project")]),
  );
  render(<DirectoryBrowser onSelect={onSelect} />);
  await screen.findByRole("option", { name: /project/i });
}

const openForm = () => fireEvent.click(screen.getByRole("button", { name: "New folder" }));
const nameInput = () => screen.getByLabelText("New folder name");
const createButton = () => screen.getByRole("button", { name: "Create folder" });

describe("DirectoryBrowser new folder", () => {
  it("creates the folder inside the current directory, then enters it", async () => {
    const onSelect = vi.fn();
    createDirectory.mockResolvedValue({ ok: true, path: "/home/user/created" });
    await rendered(onSelect);

    openForm();
    fireEvent.change(nameInput(), { target: { value: "created" } });
    fireEvent.click(createButton());

    await waitFor(() => expect(createDirectory).toHaveBeenCalledWith("/home/user", "created"));
    await waitFor(() => expect(browseFilesystem).toHaveBeenCalledWith("/home/user/created", 100, undefined, false));
    // Entering the created folder is not selecting it as the working directory.
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "created" })).toBeTruthy();
    expect(screen.queryByLabelText("New folder name")).toBeNull();
  });

  it("submits on Enter like the Create button", async () => {
    const onSelect = vi.fn();
    createDirectory.mockResolvedValue({ ok: true, path: "/home/user/created" });
    await rendered(onSelect);

    openForm();
    fireEvent.change(nameInput(), { target: { value: "created" } });
    fireEvent.keyDown(nameInput(), { key: "Enter" });

    await waitFor(() => expect(createDirectory).toHaveBeenCalledWith("/home/user", "created"));
  });

  it("keeps the form open with the typed name when the server refuses", async () => {
    await rendered();
    createDirectory.mockResolvedValue({
      ok: false,
      message: "A folder named 'created' already exists there",
    });

    openForm();
    fireEvent.change(nameInput(), { target: { value: "created" } });
    fireEvent.click(createButton());

    await waitFor(() => expect(screen.getByRole("alert")?.textContent ?? "").toMatch(/already exists/i));
    expect(nameInput()).toHaveProperty("value", "created");
    expect(createDirectory).toHaveBeenCalledTimes(1);
    expect(browseFilesystem).not.toHaveBeenCalledWith("/home/user/created", 100, undefined, false);
  });

  it("refuses an empty name without calling the server", async () => {
    await rendered();

    openForm();
    fireEvent.change(nameInput(), { target: { value: "   " } });

    expect(createButton()).toHaveProperty("disabled", true);
    fireEvent.keyDown(nameInput(), { key: "Enter" });
    expect(createDirectory).not.toHaveBeenCalled();
  });

  it("holds a second submit while one create is pending", async () => {
    createDirectory.mockResolvedValue({ ok: true, path: "/home/user/created" });
    await rendered();

    openForm();
    fireEvent.change(nameInput(), { target: { value: "created" } });
    let resolveCreate!: (value: { ok: true; path: string }) => void;
    createDirectory.mockReturnValue(
      new Promise((resolve) => {
        resolveCreate = resolve;
      }),
    );
    fireEvent.click(createButton());
    await waitFor(() => expect(createButton()).toHaveProperty("disabled", true));
    expect(createDirectory).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(nameInput(), { key: "Enter" });
    expect(createDirectory).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate({ ok: true, path: "/home/user/created" });
    });
    await waitFor(() => expect(browseFilesystem).toHaveBeenCalledWith("/home/user/created", 100, undefined, false));
  });

  it("cancel closes the form and clears the typed name", async () => {
    await rendered();

    openForm();
    fireEvent.change(nameInput(), { target: { value: "draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel new folder" }));

    expect(screen.queryByLabelText("New folder name")).toBeNull();
    expect(createDirectory).not.toHaveBeenCalled();

    openForm();
    expect(nameInput()).toHaveProperty("value", "");
  });

  it("stays off while the listing is broken, since the parent is unreachable", async () => {
    getHomePath.mockResolvedValue("/home/user");
    browseFilesystem.mockResolvedValue({ entries: [], has_more: false, ok: false });
    render(<DirectoryBrowser onSelect={vi.fn()} />);

    await waitFor(() => expect(screen.getByText(/can't access this folder/i)).toBeTruthy());
    expect(screen.getByRole("button", { name: "New folder" })).toHaveProperty("disabled", true);
  });
});
