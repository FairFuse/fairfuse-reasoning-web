export async function runWithConcurrencyLimit(tasks: Array<() => Promise<void>>, concurrencyLimit: number) {
  const safeLimit = Math.max(1, concurrencyLimit);
  let nextIndex = 0;

  const runNext = async (): Promise<void> => {
    const currentIndex = nextIndex;
    nextIndex += 1;

    if (currentIndex >= tasks.length) {
      return;
    }

    await tasks[currentIndex]();
    await runNext();
  };

  const workers = Array.from({ length: Math.min(safeLimit, tasks.length) }, () => runNext());
  await Promise.all(workers);
}
