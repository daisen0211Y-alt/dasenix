export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path
        d="M8 11.5h16M8 16.5h16M8 21.5h10"
        stroke="var(--primary-foreground)"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}
