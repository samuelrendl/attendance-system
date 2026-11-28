/**
 * A text field of a submitted form, as entered, or "" if it's missing. It
 * isn't trimmed: the Attendance module trims what its rules ignore the
 * spaces of (names, reasons), and a PIN with spaces isn't 4 digits.
 */
export function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
