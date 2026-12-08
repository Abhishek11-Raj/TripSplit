'use client';
import dynamic from 'next/dynamic';
import { Component, type ReactNode } from 'react';
import type { MapStop } from './route-map';

const RouteMap = dynamic(() => import('./route-map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 w-full items-center justify-center rounded-xl border border-border bg-muted/40 text-sm text-muted-foreground">
      Loading map…
    </div>
  ),
});

class MapErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex h-72 w-full items-center justify-center rounded-xl border border-border bg-surface px-6 text-center text-sm text-muted-foreground">
          The map could not load. Your route and stop list still work.
        </div>
      );
    }
    return this.props.children;
  }
}

export function RouteMapView({ stops }: { stops: MapStop[] }) {
  if (stops.length === 0) {
    return (
      <div className="flex h-72 w-full items-center justify-center rounded-xl border border-border bg-muted/40 px-6 text-center text-sm text-muted-foreground">
        No stops have coordinates yet. Use &ldquo;Find on map&rdquo; to place them.
      </div>
    );
  }

  return (
    <MapErrorBoundary>
      <RouteMap stops={stops} />
    </MapErrorBoundary>
  );
}
