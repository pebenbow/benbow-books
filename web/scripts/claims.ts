/**
 * See and manage claims.
 *
 *   npm run claims                    # who claimed what
 *   npm run claims -- release 39      # release the claim on book 39
 */
import { adminClient, run } from "./admin-client";

run(async () => {
  const [cmd, arg] = process.argv.slice(2);
  const db = adminClient();

  if (cmd === "release") {
    const bookId = Number(arg);
    if (!Number.isInteger(bookId)) throw new Error("Usage: npm run claims -- release <bookId>");
    const { data, error } = await db.from("claims").delete().eq("book_id", bookId).select("book_id");
    if (error) throw new Error(error.message);
    console.log(data.length ? `Released book ${bookId}.` : `Book ${bookId} wasn't claimed.`);
    return;
  }
  if (cmd) throw new Error("Usage: npm run claims [-- release <bookId>]");

  const [claims, family] = await Promise.all([
    db.from("claims").select("book_id, email, claimed_at, books(title, author)"),
    db.from("family_members").select("email, name"),
  ]);
  if (claims.error) throw new Error(claims.error.message);
  if (family.error) throw new Error(family.error.message);
  if (!claims.data.length) return console.log("No claims yet.");

  const nameByEmail = new Map(family.data.map((m) => [m.email, m.name]));
  type Row = { book_id: number; email: string; claimed_at: string; books: { title: string; author: string | null } | null };
  const rows = (claims.data as unknown as Row[]).map((c) => ({
    claimant: nameByEmail.get(c.email) ?? `${c.email} (no longer on list)`,
    book: c.books?.title ?? `#${c.book_id}`,
    author: c.books?.author ?? "",
    id: c.book_id,
    claimed: c.claimed_at.slice(0, 16).replace("T", " "),
  }));
  rows.sort((a, b) => a.claimant.localeCompare(b.claimant) || a.book.localeCompare(b.book));
  console.table(rows);
});
