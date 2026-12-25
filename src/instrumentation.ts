/**
 * Server startup hook — Next.js calls `register()` once per server instance
 * before it handles requests. Hosts the Jira auto-sync scheduler here so
 * it actually runs (it was previously defined but never started).
 *
 * Next compiles this file for both the Node and Edge runtimes; the runtime
 * guard below is required so Node-only modules (fs, crypto) never enter the
 * Edge bundle.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  // Opt out with SOULPLAN_JIRA_SCHEDULER=off (e.g. multi-replica deploys
  // where you'd rather run one dedicated sync worker).
  if (process.env.SOULPLAN_JIRA_SCHEDULER === 'off') {
    console.log('[soulplan] Jira auto-sync scheduler disabled by env');
    return;
  }
  const { startScheduler } = await import('./lib/jira/scheduler');
  startScheduler();
  console.log('[soulplan] Jira auto-sync scheduler started (5 min interval)');
}
