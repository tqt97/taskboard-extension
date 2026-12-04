import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DATA } from "../src/lib/types";

describe("chrome storage boundary", () => {
  beforeEach(() => {
    vi.resetModules();
    const store: Record<string, unknown> = {};
    const local = {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...store };
        const requested = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(
          requested
            .filter((key) => store[key] !== undefined)
            .map((key) => [key, store[key]]),
        );
      },
      set: async (payload: Record<string, unknown>) => {
        Object.assign(store, payload);
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys])
          delete store[key];
      },
    };
    vi.stubGlobal("chrome", {
      storage: { local },
      runtime: { sendMessage: vi.fn(() => Promise.resolve()) },
    } as unknown as typeof chrome);
  });

  it("persists and reloads canonical task data", async () => {
    const { loadData, saveData } = await import("../src/lib/storage");
    const data = structuredClone(EMPTY_DATA);
    data.tasks = [
      {
        id: "runtime-task",
        title: "Runtime storage",
        description: "",
        note: undefined,
        level: "medium",
        checklist: [],
        comments: [],
        priority: "high",
        status: "todo",
        memberIds: [],
        deadline: "2026-01-03T00:00:00.000Z",
        links: {},
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];

    await saveData(data);
    const loaded = await loadData();

    expect(loaded.tasks[0].id).toBe("runtime-task");
    expect(loaded.tasks[0].priority).toBe("high");
  });
});
