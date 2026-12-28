/**
 * Runs tasks one at a time. Transactions from one account must not overlap,
 * because each needs the next sequence number.
 */
export function createQueue() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = last.then(task, task);
    last = run.catch(() => {});
    return run;
  };
}
