import { useRef, useState, type ReactNode } from 'react';
import { clampPullDistance } from './gestures.ts';
import { Icon } from './Icon.tsx';

export function PullToRefresh({
  onRefresh,
  children,
}: {
  onRefresh: () => void | Promise<void>;
  children: ReactNode;
}) {
  const startY = useRef<number | null>(null);
  const [pull, setPull] = useState(0);

  return (
    <div
      onTouchStart={(e) => {
        if (window.scrollY <= 2) startY.current = e.touches[0].clientY;
      }}
      onTouchMove={(e) => {
        if (startY.current === null) return;
        const dy = e.touches[0].clientY - startY.current;
        setPull(clampPullDistance(dy));
      }}
      onTouchEnd={() => {
        if (pull >= 56) void onRefresh();
        startY.current = null;
        setPull(0);
      }}
    >
      {pull > 8 && (
        <div className="md-pull-indicator" style={{ height: pull }}>
          <Icon name={pull >= 56 ? 'refresh' : 'arrow_downward'} size={20} />
        </div>
      )}
      {children}
    </div>
  );
}
