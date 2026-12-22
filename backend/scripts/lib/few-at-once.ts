/** Does the same with every item, a few at once. After a failure nothing new begins, what still runs may finish, and the first reason is thrown. */
export const fewAtOnce = async <T>(items: readonly T[], most: number, todo: (item: T) => Promise<unknown>): Promise<void> => {
  const waiting = [...items], failures: unknown[] = [];
  await Promise.all(Array.from({ length: most }, async () => {
    while (waiting.length && !failures.length) try { await todo(waiting.shift()!); } catch (error) { failures.push(error); }
  }));
  if (failures.length) throw failures[0];
};
