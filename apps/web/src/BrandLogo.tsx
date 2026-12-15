type BrandLogoProps = {
  className?: string;
  compact?: boolean;
  inverse?: boolean;
};

export function BrandLogo({ className = '', compact = false, inverse = false }: BrandLogoProps) {
  const classes = ['ayu-brand-logo', compact ? 'ayu-brand-logo--compact' : '', inverse ? 'ayu-brand-logo--inverse' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={classes} aria-label="Ayu by Shruti Kulkarni — Nutrition and Wellness">
      <img src="/ayu-logo.svg" alt="" width="520" height="220" decoding="async" />
    </span>
  );
}
