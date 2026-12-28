import { useCallback, useEffect, useState } from "react";

/** Every page and its address, in menu order. */
export const PATHS = { shop: "/", collection: "/collection", proof: "/proof", pitch: "/pitch" } as const;
export type Page = keyof typeof PATHS;

/** Unknown addresses show the shop. */
export function pageAt(path: string): Page {
  const clean = path.replace(/\/+$/, "") || "/";
  return (Object.keys(PATHS) as Page[]).find((page) => PATHS[page] === clean) ?? "shop";
}

/** The page in the address bar, and a way to go to another one. Back and Forward work. */
export function usePage() {
  const [page, setPage] = useState<Page>(() => pageAt(location.pathname));

  useEffect(() => {
    const onMove = () => setPage(pageAt(location.pathname));
    window.addEventListener("popstate", onMove);
    return () => window.removeEventListener("popstate", onMove);
  }, []);

  useEffect(() => {
    document.title = page === "shop" ? "StockPacks" : `${page[0].toUpperCase()}${page.slice(1)} | StockPacks`;
  }, [page]);

  const go = useCallback((next: Page) => {
    if (location.pathname !== PATHS[next]) history.pushState(null, "", PATHS[next]);
    setPage(next);
    window.scrollTo(0, 0);
  }, []);

  return [page, go] as const;
}
