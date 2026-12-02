import { Suspense } from "react";
import { SearchBoard } from "@/components/search-board";

export default function Home() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading search…</div>}>
      <SearchBoard />
    </Suspense>
  );
}
