/** A plate spaced as it is printed: "CA1234KX" → "CA 1234 KX". Spacing already typed is kept. */
export const plateText = (plate: string) =>
  plate.trim().replace(/\s+/g, ' ').replace(/(\p{L})(?=\d)|(\d)(?=\p{L})/gu, '$1$2 ');
