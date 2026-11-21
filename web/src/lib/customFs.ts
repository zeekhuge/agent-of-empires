// Folder creation for the directory browser (local customization on the
// `latest` branch). The discriminated result keeps the server's message,
// which upstream's fetchJson-null pattern would throw away.
export type CreateDirectoryResult = { ok: true; path: string } | { ok: false; message: string };

export async function createDirectory(parent: string, name: string): Promise<CreateDirectoryResult> {
  try {
    const res = await fetch("/api/filesystem/mkdir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parent, name }),
    });
    const data = (await res.json().catch(() => null)) as { path?: string; message?: string } | null;
    if (res.ok && typeof data?.path === "string" && data.path) return { ok: true, path: data.path };
    return { ok: false, message: data?.message ?? "Could not create the folder" };
  } catch {
    return { ok: false, message: "Could not create the folder" };
  }
}
