import { DROPSWIFT_DARK_LOGO_PATH, DROPSWIFT_LOGO_PATH } from '../data/seed';

interface BrandLogoProps {
  alt?: string;
  className?: string;
  lightImgClassName?: string;
  darkImgClassName?: string;
}

export function BrandLogo({
  alt = 'DropSwift',
  className = 'h-full w-full',
  lightImgClassName = 'contrast-[1.06] brightness-[1.04]',
  darkImgClassName = '',
}: BrandLogoProps) {
  return (
    <>
      <img
        src={DROPSWIFT_LOGO_PATH}
        alt={alt}
        className={`block object-contain dark:hidden ${className} ${lightImgClassName}`.trim()}
      />
      <img
        src={DROPSWIFT_DARK_LOGO_PATH}
        alt={alt}
        className={`hidden object-contain dark:block ${className} ${darkImgClassName}`.trim()}
      />
    </>
  );
}
