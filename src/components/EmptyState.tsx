import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#1E293B] bg-[#0B1220]/60 px-6 py-16 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#1E293B] bg-[#0F172A] text-[#38BDF8]">
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-[#F8FAFC]">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[#94A3B8]">{description}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
