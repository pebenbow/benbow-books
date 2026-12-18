"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState, useSyncExternalStore } from "react";
import type { Book } from "@/lib/catalog";
import { shelfLabel } from "@/lib/format";
import { type ClaimStatus, useFamily } from "./family-provider";

type EastonFilter = "all" | "easton" | "other";
type SortKey = "title" | "author";
type StatusFilter = "" | "available" | "claimed" | "mine";
type ViewMode = "table" | "cards";

// The chosen view is remembered in localStorage. Server render (and first paint) uses the table.
const VIEW_KEY = "benbow-books:view";
const viewListeners = new Set<() => void>();
const readView = (): ViewMode => (localStorage.getItem(VIEW_KEY) === "cards" ? "cards" : "table");
const subscribeView = (cb: () => void) => {
  viewListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    viewListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};
const setStoredView = (v: ViewMode) => {
  localStorage.setItem(VIEW_KEY, v);
  viewListeners.forEach((cb) => cb());
};

// Rendering all ~1000 rows makes the first keystrokes of a search lag on phones, so the list shows
// PAGE_SIZE at a time. Filters and search still cover every book; only rendering is limited.
const PAGE_SIZE = 100;
// How far the list was expanded, for the filters it was expanded under. Module scope survives
// client-side navigation (Back from a book page) but not a reload, so hydration always starts at PAGE_SIZE.
let lastShown = { key: "", limit: PAGE_SIZE };

const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const sortTitle = (s: string) => normalize(s).replace(/^(the|a|an)\s+/, "").replace(/^["'(]+/, "");

export function CatalogBrowser({ books }: { books: Book[] }) {
  const [query, setQuery] = useState("");
  const [easton, setEaston] = useState<EastonFilter>("all");
  const [category, setCategory] = useState("");
  const [shelf, setShelf] = useState("");
  const [sort, setSort] = useState<SortKey>("title");
  const [status, setStatus] = useState<StatusFilter>("");
  const { claims, member, statusOf } = useFamily();
  const deferredQuery = useDeferredValue(query);
  const view = useSyncExternalStore(subscribeView, readView, () => "table" as const);

  const categories = useMemo(() => uniqueSorted(books.map((b) => b.category)), [books]);
  const shelves = useMemo(() => uniqueSorted(books.map((b) => shelfLabel(b.shelf))), [books]);

  // Normalizing is the expensive part of each keystroke (the sort compares ~10k pairs), so do it once per book.
  const keys = useMemo(
    () =>
      new Map(
        books.map((b) => [
          b.id,
          {
            search: normalize(`${b.title} ${b.author ?? ""} ${b.publisher ?? ""}`),
            title: sortTitle(b.title),
            author: normalize(b.author ?? "~"),
          },
        ]),
      ),
    [books],
  );

  const visible = useMemo(() => {
    const q = normalize(deferredQuery.trim());
    const k = (b: Book) => keys.get(b.id)!;
    return books
      .filter((b) => {
        if (easton === "easton" && b.easton_press === "no") return false;
        if (easton === "other" && b.easton_press !== "no") return false;
        if (category && b.category !== category) return false;
        if (shelf && shelfLabel(b.shelf) !== shelf) return false;
        if (status) {
          const s = statusOf(b.id);
          if (status === "available" && s !== "available") return false;
          if (status === "claimed" && s !== "claimed" && s !== "mine") return false;
          if (status === "mine" && s !== "mine") return false;
        }
        if (q && !k(b).search.includes(q)) return false;
        return true;
      })
      .sort((a, b) =>
        sort === "author"
          ? k(a).author.localeCompare(k(b).author) || k(a).title.localeCompare(k(b).title)
          : k(a).title.localeCompare(k(b).title),
      );
  }, [books, keys, deferredQuery, easton, category, shelf, sort, status, statusOf]);

  const filtered = query || easton !== "all" || category || shelf || status;

  // Changing any filter or the sort starts again from the first PAGE_SIZE rows.
  const filterKey = JSON.stringify([deferredQuery.trim(), easton, category, shelf, sort, status]);
  const [shown, setShown] = useState(() => lastShown);
  const limit = shown.key === filterKey ? shown.limit : PAGE_SIZE;
  const showUpTo = (n: number) => {
    lastShown = { key: filterKey, limit: n };
    setShown(lastShown);
  };
  const rows = visible.slice(0, limit);
  const hidden = visible.length - rows.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        <label className="flex-1">
          <span className="sr-only">Search</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles, authors, publishers…"
            className="w-full rounded-md border border-border bg-card px-3 py-2 outline-none focus:border-gilt focus:ring-2 focus:ring-gilt/30"
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <Segmented
            label="Publisher"
            value={easton}
            onChange={setEaston}
            options={[
              ["all", "All"],
              ["easton", "Easton Press"],
              ["other", "Other"],
            ]}
          />
          <Select label="Category" allLabel="All categories" value={category} onChange={setCategory} options={categories} />
          <Select label="Shelf" allLabel="All shelves" value={shelf} onChange={setShelf} options={shelves} />
          {claims && (
            <Select
              label="Availability"
              allLabel="Any availability"
              value={status}
              onChange={(v) => setStatus(v as StatusFilter)}
              options={member ? ["available", "claimed", "mine"] : ["available", "claimed"]}
              labels={{ available: "Available", claimed: "Claimed", mine: "My claims" }}
            />
          )}
          <Select
            label="Sort"
            value={sort}
            onChange={(v) => setSort(v as SortKey)}
            options={["title", "author"]}
            labels={{ title: "Sort: Title", author: "Sort: Author" }}
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <p>
          {visible.length} of {books.length} books
          {hidden > 0 && <> · showing the first {rows.length}</>}
        </p>
        <div className="flex items-center gap-4">
          {filtered && (
            <button
              onClick={() => {
                setQuery("");
                setEaston("all");
                setCategory("");
                setShelf("");
                setStatus("");
              }}
              className="underline hover:text-foreground"
            >
              Clear filters
            </button>
          )}
          <Segmented
            label="View"
            value={view}
            onChange={setStoredView}
            options={[
              ["table", "Table"],
              ["cards", "Cards"],
            ]}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="py-16 text-center text-muted">No books match.</p>
      ) : view === "table" ? (
        <BookTable books={rows} sort={sort} onSort={setSort} statusOf={claims ? statusOf : null} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((b) => (
            <li key={b.id}>
              <BookCard book={b} status={claims ? statusOf(b.id) : null} />
            </li>
          ))}
        </ul>
      )}

      {hidden > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <button
            onClick={() => showUpTo(limit + PAGE_SIZE)}
            className="rounded-md border border-border bg-card px-4 py-2 text-sm hover:border-gilt hover:text-accent"
          >
            Show {Math.min(PAGE_SIZE, hidden)} more
          </button>
          <button onClick={() => showUpTo(Infinity)} className="text-sm text-muted underline hover:text-foreground">
            Show all {visible.length}
          </button>
        </div>
      )}
    </div>
  );
}

function BookTable({
  books,
  sort,
  onSort,
  statusOf,
}: {
  books: Book[];
  sort: SortKey;
  onSort: (s: SortKey) => void;
  /** Null when claim data isn't available (e.g. database unreachable): the column is hidden. */
  statusOf: ((id: number) => ClaimStatus) | null;
}) {
  const sortHeader = (key: SortKey, label: string) => (
    <th scope="col" aria-sort={sort === key ? "ascending" : "none"} className="px-3 py-2 font-medium">
      <button onClick={() => onSort(key)} className={`hover:text-foreground ${sort === key ? "text-foreground" : ""}`}>
        {label}
        {sort === key && <span aria-hidden> ↓</span>}
      </button>
    </th>
  );
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border text-muted">
          <tr>
            {sortHeader("title", "Title")}
            {sortHeader("author", "Author")}
            <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">Publisher</th>
            <th scope="col" className="hidden px-3 py-2 font-medium lg:table-cell">Category</th>
            <th scope="col" className="hidden px-3 py-2 font-medium sm:table-cell">Condition</th>
            <th scope="col" className="hidden px-3 py-2 font-medium lg:table-cell">Shelf</th>
            {statusOf && (
              <th scope="col" className="px-3 py-2 font-medium">
                Status
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {books.map((b) => {
            const isEaston = b.easton_press !== "no";
            return (
              <tr key={b.id} className="hover:bg-border/30">
                <td className={`px-3 py-2 ${isEaston ? "border-l-4 border-l-gilt" : "border-l-4 border-l-transparent"}`}>
                  <Link href={`/books/${b.id}`} className="font-serif hover:text-accent hover:underline">
                    {b.title}
                  </Link>
                </td>
                <td className="px-3 py-2 text-muted">{b.author}</td>
                <td className="hidden px-3 py-2 md:table-cell">
                  {isEaston ? (
                    <span className="text-accent">Easton Press{b.easton_press === "likely" ? " (likely)" : ""}</span>
                  ) : (
                    b.publisher
                  )}
                </td>
                <td className="hidden px-3 py-2 lg:table-cell">{isEaston ? "" : b.category}</td>
                <td className="hidden px-3 py-2 whitespace-nowrap sm:table-cell">{b.condition}</td>
                <td className="hidden px-3 py-2 whitespace-nowrap lg:table-cell">{shelfLabel(b.shelf)}</td>
                {statusOf && (
                  <td className="px-3 py-2 whitespace-nowrap">
                    <StatusBadge status={statusOf(b.id)} />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-hidden rounded-md border border-border">
      {options.map(([v, text]) => (
        <button
          key={v}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`px-3 py-2 text-sm ${value === v ? "bg-accent text-background" : "bg-card hover:bg-border/50"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function BookCard({ book, status }: { book: Book; status: ClaimStatus | null }) {
  const isEaston = book.easton_press !== "no";
  return (
    <Link
      href={`/books/${book.id}`}
      className={`flex h-full flex-col rounded-md border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:shadow-md ${
        isEaston ? "border-l-4 border-l-gilt" : ""
      }`}
    >
      <h2 className="font-serif text-lg leading-snug">{book.title}</h2>
      {book.author && <p className="mt-1 text-sm text-muted">{book.author}</p>}
      <div className="mt-auto flex flex-wrap gap-2 pt-4 text-xs">
        {isEaston && (
          <span className="rounded-full bg-gilt/15 px-2 py-0.5 text-accent">
            Easton Press{book.easton_press === "likely" ? " (likely)" : ""}
          </span>
        )}
        {!isEaston && book.category && (
          <span className="rounded-full bg-border/60 px-2 py-0.5">{book.category}</span>
        )}
        {book.condition && <span className="rounded-full bg-border/60 px-2 py-0.5">{book.condition}</span>}
        {status && status !== "available" && <StatusBadge status={status} />}
      </div>
    </Link>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
  labels,
  allLabel,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  labels?: Record<string, string>;
  /** Text for the empty "no filter" option; omit for selects that always have a value. */
  allLabel?: string;
}) {
  return (
    <label>
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-border bg-card px-3 py-2 text-sm"
      >
        {allLabel && <option value="">{allLabel}</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {labels?.[o] ?? o}
          </option>
        ))}
      </select>
    </label>
  );
}

function uniqueSorted(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
}

function StatusBadge({ status }: { status: ClaimStatus }) {
  if (status === "mine") return <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-background">Yours</span>;
  if (status === "claimed") return <span className="rounded-full bg-border px-2 py-0.5 text-xs text-muted">Claimed</span>;
  if (status === "available") return <span className="text-xs text-muted">Available</span>;
  return null;
}
