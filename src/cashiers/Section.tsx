import type { ReactNode } from 'react';
import { Card } from '../settings/ui.tsx';

export function Section({ title, hint, children, className = '' }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={`fx-fade ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="font-extrabold text-[#001E36]">{title}</h3>
        {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
      </div>
      {children}
    </Card>
  );
}
