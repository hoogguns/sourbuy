/**
 * Runs once when the server starts. Starts the once-a-day market check (lib/market/scheduler.ts).
 * The runtime test must be written exactly like this so Next can drop the import from non-Node builds.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startMarketScheduler } = await import("./lib/market/scheduler");
    startMarketScheduler();
  }
}
