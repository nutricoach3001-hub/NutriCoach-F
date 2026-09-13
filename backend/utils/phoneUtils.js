/**
 * Phone number normalization utility
 * - Converts input to string
 * - Removes non-digit characters
 * - Extracts the last 10 digits
 * - Validates that at least 10 digits are available
 *
 * @param {string|number} input
 * @returns {string|null} Normalized 10-digit string, or null if invalid
 */
export const normalizePhone = (input) => {
  if (input === null || input === undefined) return null;
  const digits = String(input).replace(/\D/g, '');
  if (digits.length < 10) return null;
  return digits.slice(-10);
};
