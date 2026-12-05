import { vi } from "vitest";

type FakeFetch = (url: unknown, init?: RequestInit) => Promise<Response>;

// Replaces the global fetch with a mock running fake; tests undo it with vi.unstubAllGlobals
export function stubFetch(fake: FakeFetch) {
  vi.stubGlobal("fetch", vi.fn(fake));
}

// A fetch answering JSON with the given status
export function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(body), { status }));
}

// A fetch that never answers, rejecting only when aborted, as fetch does
export function hangingFetch(_url: unknown, init?: RequestInit) {
  return new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () =>
      reject(new DOMException("Aborted", "AbortError")),
    );
  });
}

// A fetch whose headers arrive but whose body never ends, erroring only when aborted, as fetch does
export function stallingBodyFetch(_url: unknown, init?: RequestInit) {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"name":'));
      init?.signal?.addEventListener("abort", () =>
        controller.error(new DOMException("Aborted", "AbortError")),
      );
    },
  });
  return Promise.resolve(new Response(body));
}
