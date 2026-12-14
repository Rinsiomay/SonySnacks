import Image from "next/image";

export function SonySnackMark({ size = 32 }: { size?: number }) {
  return (
    <Image
      src="/icon.svg"
      alt="Sony Snack"
      width={size}
      height={size}
      className="shrink-0"
      unoptimized
    />
  );
}
