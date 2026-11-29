// fetch() that gives up after 20 seconds. Without a limit, one request stuck on a bad
// connection would leave the app "syncing" forever.
export const timedFetch: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  const outer = init?.signal;
  if (outer) outer.addEventListener('abort', () => controller.abort());
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};
