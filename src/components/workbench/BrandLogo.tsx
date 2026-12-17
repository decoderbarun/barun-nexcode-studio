interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-4 w-4' }: BrandLogoProps) {
  return (
    <img
      src="./icon.png"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`${className} select-none object-contain`}
    />
  );
}
