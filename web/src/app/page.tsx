import { getBooks } from "@/lib/catalog";
import { CatalogBrowser } from "@/components/catalog-browser";

export default async function Home() {
  const books = await getBooks();
  return <CatalogBrowser books={books} />;
}
