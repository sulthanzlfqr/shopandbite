import { PageSkeleton, Skeleton } from "@/components/motion";

export function RouteSkeleton() {
  return <PageSkeleton testId="route-loading" />;
}

export function RestaurantListSkeleton() {
  return (
    <div role="status" aria-busy="true" data-testid="route-loading" className="mx-auto max-w-7xl px-4 pt-8 pb-16 sm:px-6 lg:px-8">
      <span className="sr-only">Memuat...</span>
      <Skeleton className="h-3.5 w-28 rounded-full" />
      <Skeleton className="mt-4 h-12 w-2/3 max-w-md" />
      <Skeleton className="mt-6 h-12 max-w-xl rounded-xl" />
      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-64 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function RestaurantDetailSkeleton() {
  return (
    <div role="status" aria-busy="true" data-testid="route-loading">
      <span className="sr-only">Memuat...</span>
      <Skeleton className="h-44 rounded-none sm:h-56" />
      <div className="mx-auto max-w-7xl px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-2/3 max-w-sm" />
        <Skeleton className="mt-3 h-4 w-1/2 max-w-xs rounded-full" />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
