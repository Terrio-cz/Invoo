/** How two names are compared: without the spaces around and without the case. */
export const nameKey = (text: string): string => text.trim().toLowerCase();
