import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClaimButton } from "@/components/claim-button";
import { getBook, getBooks } from "@/lib/catalog";
import { shelfLabel } from "@/lib/format";

export async function generateStaticParams() {
  const books = await getBooks();
  return books.map((b) => ({ id: String(b.id) }));
}

// Static export: only IDs returned by generateStaticParams exist; anything else is a 404.
export const dynamicParams = false;

export default async function BookPage({ params }: PageProps<"/books/[id]">) {
  const { id } = await params;
  const bookId = Number(id);
  if (!Number.isInteger(bookId)) notFound();

  const book = await getBook(bookId);
  if (!book) notFound();

  const easton = book.easton_press === "yes" ? "Yes" : book.easton_press === "likely" ? "Likely (unconfirmed)" : "No";
  const facts: [string, string | null][] = [
    ["Publisher", book.publisher],
    ["Easton Press", easton],
    // Easton Press books are all filed under an "Easton Press" category; don't repeat it.
    ["Category", book.category === "Easton Press" ? null : book.category],
    ["Condition", book.condition],
    ["Shelf", shelfLabel(book.shelf)],
  ];

  return (
    <div className="space-y-6">
      <Link href="/" className="text-sm text-muted hover:text-foreground">
        &larr; Back to catalog
      </Link>
      <article className="grid gap-8 md:grid-cols-[1fr_1.4fr]">
        <div>
          <h1 className="font-serif text-3xl font-bold leading-tight">{book.title}</h1>
          {book.author && <p className="mt-2 text-lg text-muted">{book.author}</p>}
          <dl className="mt-6 divide-y divide-border border-y border-border">
            {facts
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2 text-sm">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-right">{v}</dd>
                </div>
              ))}
          </dl>
          <div className="mt-6">
            <ClaimButton bookId={book.id} />
          </div>
        </div>
        {book.photo && (
          <figure>
            <Image
              src={book.photo.url}
              alt={`Shelf photo showing ${book.title}`}
              width={book.photo.width}
              height={book.photo.height}
              sizes="(min-width: 768px) 58vw, 100vw"
              className="h-auto w-full rounded-md border border-border"
            />
            <figcaption className="mt-2 text-sm text-muted">Where it sits on the shelf.</figcaption>
          </figure>
        )}
      </article>
    </div>
  );
}
