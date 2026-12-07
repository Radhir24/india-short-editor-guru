/** Studio support + payments contact (single source of truth for the UI). */
export const WHATSAPP_NUMBER = "918985054595";
export const WHATSAPP_DISPLAY = "+91 89850 54595";
export const UPI_ID = "8985054595@mbk";
export const UPI_PAYEE = "Kamala Radhir";

/** Opens WhatsApp with a prefilled message to the studio number. */
export function whatsappLink(message: string): string {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function reportMessage(context?: string): string {
  const detail = context ? `\n\n${context}` : "";
  return `Hi RADHIR tech, I need help with India Short Editor Guru.${detail}\n\nMy issue: `;
}
