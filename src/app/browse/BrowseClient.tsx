"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BROWSE_PAGE_SIZE } from "@/lib/config";
import type { CategoryRecord } from "@/lib/repositories";
import { ProductCard, type ProductCardData } from "@/components/ProductCard";
import { useAccessibility } from "@/components/AccessibilityProvider";

interface BrowseClientProps {
  initialProducts: ProductCardData[];
  totalFiltered: number;
  totalCatalog: number;
  initialHasMore: boolean;
  categories: CategoryRecord[];
  floors: string[];
  filters: {
    q: string;
    category: string;
    floor: string;
    availability: string;
    sort: string;
  };
}

function buildBrowseUrl(filters: BrowseClientProps["filters"]): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.category && filters.category !== "all") params.set("category", filters.category);
  if (filters.floor && filters.floor !== "all") params.set("floor", filters.floor);
  if (filters.availability && filters.availability !== "all") {
    params.set("availability", filters.availability);
  }
  if (filters.sort && filters.sort !== "name_asc") params.set("sort", filters.sort);
  const qs = params.toString();
  return qs ? `/browse?${qs}` : "/browse";
}

export function BrowseClient({
  initialProducts,
  totalFiltered,
  totalCatalog,
  initialHasMore,
  categories,
  floors,
  filters,
}: BrowseClientProps) {
  const router = useRouter();
  const { showToast } = useAccessibility();

  const [products, setProducts] = useState<ProductCardData[]>(initialProducts);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchInput, setSearchInput] = useState(filters.q);

  // Reset list when server props change (filters changed)
  useEffect(() => {
    setProducts(initialProducts);
    setHasMore(initialHasMore);
    setSearchInput(filters.q);
  }, [initialProducts, initialHasMore, filters.q]);

  const hasActiveFilters =
    filters.q !== "" ||
    filters.category !== "all" ||
    filters.floor !== "all" ||
    filters.availability !== "all";

  function applyFilters(next: Partial<BrowseClientProps["filters"]>) {
    router.push(buildBrowseUrl({ ...filters, ...next }));
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    applyFilters({ q: searchInput.trim() });
  }

  async function handleShowMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        q: filters.q,
        category: filters.category,
        floor: filters.floor,
        availability: filters.availability,
        sort: filters.sort,
        limit: String(BROWSE_PAGE_SIZE),
        offset: String(products.length),
      });
      const res = await fetch(`/api/products?${params.toString()}`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.items)) {
        setProducts((prev) => {
          const existing = new Set(prev.map((p) => p.id));
          const incoming = (data.items as ProductCardData[]).filter(
            (p) => !existing.has(p.id)
          );
          return [...prev, ...incoming];
        });
        setHasMore(Boolean(data.has_more));
      } else {
        showToast(data.message || "Unable to load more products.", "error");
      }
    } catch {
      showToast("Unable to load more products right now.", "error");
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <main className="sa-page-wrap" role="main">
      <div className="sa-step-pill" aria-label="Step 1 of 4: Browse products">
        <strong>Step 1 of 4</strong>
        <span aria-hidden="true">&middot;</span>
        <span>Browse products</span>
      </div>

      <div className="sa-browse-header">
        <div>
          <p className="sa-eyebrow">PRODUCT CATALOG</p>
          <h1 className="sa-title">Browse products</h1>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="sa-search-box"
          role="search"
          aria-label="Search products"
        >
          <span className="sa-search-box__icon" aria-hidden="true">
            &#128269;
          </span>
          <label htmlFor="sa-search-input" className="sr-only">
            Search products
          </label>
          <input
            id="sa-search-input"
            type="search"
            name="q"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="sa-search-box__input"
            placeholder="Search products"
          />
          <button type="submit" className="sa-search-box__submit">
            Search
          </button>
        </form>
      </div>

      <div
        className="sa-category-strip"
        role="navigation"
        aria-label="Product categories"
      >
        <Link
          href={buildBrowseUrl({ ...filters, category: "all" })}
          className={`sa-category-pill${filters.category === "all" ? " is-active" : ""}`}
          aria-current={filters.category === "all" ? "page" : undefined}
        >
          All
        </Link>

        {categories.map((cat) => {
          const isActive = filters.category === cat.slug;
          return (
            <Link
              key={cat.id}
              href={buildBrowseUrl({ ...filters, category: cat.slug })}
              className={`sa-category-pill${isActive ? " is-active" : ""}`}
              aria-current={isActive ? "page" : undefined}
            >
              {cat.name}
            </Link>
          );
        })}
      </div>

      <div className="sa-filter-bar" aria-label="Filter and sort products">
        <div className="sa-filter-group">
          <label htmlFor="sa-floor-filter">Floor</label>
          <select
            id="sa-floor-filter"
            name="floor"
            className="sa-select"
            value={filters.floor}
            onChange={(e) => applyFilters({ floor: e.target.value })}
          >
            <option value="all">All</option>
            {floors.map((fl) => (
              <option key={fl} value={fl}>
                {fl}
              </option>
            ))}
          </select>
        </div>

        <div className="sa-filter-group">
          <label htmlFor="sa-availability-filter">Availability</label>
          <select
            id="sa-availability-filter"
            name="availability"
            className="sa-select"
            value={filters.availability}
            onChange={(e) => applyFilters({ availability: e.target.value })}
          >
            <option value="all">All</option>
            <option value="in_stock">In Stock (Available &amp; Low Stock)</option>
            <option value="available">Available</option>
            <option value="low_stock">Low Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
        </div>

        <div className="sa-filter-group">
          <label htmlFor="sa-sort-select">Sort by</label>
          <select
            id="sa-sort-select"
            name="sort"
            className="sa-select"
            value={filters.sort}
            onChange={(e) => applyFilters({ sort: e.target.value })}
          >
            <option value="name_asc">Name (A&ndash;Z)</option>
            <option value="name_desc">Name (Z&ndash;A)</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="availability">Availability</option>
          </select>
        </div>

        {hasActiveFilters && (
          <Link href="/browse" className="sa-btn sa-btn--outline sa-btn--sm">
            Reset filters
          </Link>
        )}
      </div>

      <div className="sa-catalog-meta">
        <span>
          Showing <strong id="sa-shown-count">{products.length}</strong> of{" "}
          <strong>{totalFiltered}</strong> products &middot; Prices are for reference only
        </span>
        {totalCatalog > 0 && (
          <Link href="/basket" style={{ fontWeight: 700 }}>
            Review basket &rarr;
          </Link>
        )}
      </div>

      {totalCatalog === 0 ? (
        <section className="sa-empty-state" aria-label="Empty product catalog">
          <h2 className="sa-empty-state__title">No products available right now</h2>
          <p className="sa-empty-state__desc">
            No active products were found in the SmartAssist database catalog.
          </p>
          <div className="sa-empty-state__actions">
            <Link href="/how-to-use?back=/browse" className="sa-btn sa-btn--outline">
              How to use this kiosk
            </Link>
            <Link href="/help?back=/browse" className="sa-btn sa-btn--yellow">
              Ask staff for help
            </Link>
            <Link href="/track" className="sa-btn sa-btn--green">
              Track my request
            </Link>
          </div>
        </section>
      ) : products.length === 0 ? (
        <section className="sa-empty-state" aria-label="No matching products">
          <h2 className="sa-empty-state__title">
            No products match your current filters
          </h2>
          <p className="sa-empty-state__desc">
            Try clearing your search term, choosing a different category, or resetting availability and floor filters.
          </p>
          <div className="sa-empty-state__actions">
            <Link href="/browse" className="sa-btn sa-btn--yellow">
              Reset all filters
            </Link>
            <Link href="/help?back=/browse" className="sa-btn sa-btn--outline">
              Ask staff for help
            </Link>
          </div>
        </section>
      ) : (
        <>
          <section id="sa-product-grid" className="sa-product-grid" aria-label="Products">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </section>

          {hasMore && (
            <div className="sa-show-more-wrap">
              <button
                type="button"
                id="sa-show-more-btn"
                className="sa-btn sa-btn--outline sa-btn--pill"
                disabled={loadingMore}
                onClick={handleShowMore}
              >
                {loadingMore ? "Loading..." : "Show more products"}
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
