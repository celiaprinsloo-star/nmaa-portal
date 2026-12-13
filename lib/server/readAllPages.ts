import "server-only";

export async function readAllPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null; count: number | null }>,
) {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await read(rows.length, rows.length + 99);
    if (error || !data) return { data: null, error: error ?? { message: "Unable to load records." } };
    rows.push(...data);
    if (!data.length || rows.length >= (count ?? rows.length)) return { data: rows, error: null };
  }
}
