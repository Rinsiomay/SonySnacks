import Image from "next/image";

export function SonySnackWordmark({ onDark = false }: { onDark?: boolean }) {
  return (
    <Image
      src={onDark ? "/brand/sony-snack-krem.svg" : "/brand/sony-snack.svg"}
      alt="Sony Snack"
      width={550}
      height={114}
      className="h-auto w-[132px] max-w-full"
      unoptimized
    />
  );
}
