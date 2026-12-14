// Tautan WhatsApp publik. Kontrak §2: frontend menyusun tautan dari nomor publik
// dan mengisi nama produk pada pesan awal di detail produk.

export const generalInquiryMessage = "Halo Sony Snack, saya mau tanya produk.";

export function productInquiryMessage(productName: string) {
  return `Halo Sony Snack, saya mau tanya produk ${productName}.`;
}

/** `number` dalam format internasional tanpa "+" dan spasi, misalnya 6281234567890. */
export function whatsappHref(number: string, message: string) {
  const digits = number.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
