// Build-time only: the site is a static export, so these run during `next build`, never in the browser.
import "server-only";
import { createClient } from "@supabase/supabase-js";

export type EastonStatus = "yes" | "likely" | "no";

export type Book = {
  id: number;
  title: string;
  author: string | null;
  publisher: string | null;
  easton_press: EastonStatus;
  category: string | null;
  shelf: string | null;
  photo_id: string | null;
  condition: string | null;
};

export type ShelfPhoto = { url: string; width: number; height: number };

export type BookDetail = Book & { photo: ShelfPhoto | null };

const BOOK_COLUMNS = "id, title, author, publisher, easton_press, category, shelf, photo_id, condition";

function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see .env.example)");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function getBooks(): Promise<Book[]> {
  const { data, error } = await supabase()
    .from("books")
    .select(BOOK_COLUMNS)
    .order("title", { ascending: true });
  if (error) throw new Error(`Failed to load books: ${error.message}`);
  return data as Book[];
}

export async function getBook(id: number): Promise<BookDetail | null> {
  const db = supabase();
  const { data, error } = await db
    .from("books")
    .select(`${BOOK_COLUMNS}, photos(storage_path, width, height)`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Failed to load book ${id}: ${error.message}`);
  if (!data) return null;

  // Without generated DB types, supabase-js can't tell this many-to-one embed returns an object.
  type PhotoRow = { storage_path: string; width: number; height: number };
  const { photos, ...book } = data as unknown as Book & { photos: PhotoRow | PhotoRow[] | null };
  const p = Array.isArray(photos) ? photos[0] : photos;
  const photo = p
    ? {
        url: db.storage.from("shelf-photos").getPublicUrl(p.storage_path).data.publicUrl,
        width: p.width,
        height: p.height,
      }
    : null;
  return { ...book, photo };
}
