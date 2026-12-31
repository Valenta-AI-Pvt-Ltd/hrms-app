// For screens. No Decimal here, so the browser does not load it. The amount stays text until it is shown.
const full = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })
const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })
/** "1800000.00" becomes ₹18,00,000, and "41666.67" becomes ₹41,666.67 */
export const rupees = (v: string): string => (/^-?\d+(\.0+)?$/.test(v) ? whole : full).format(v as Intl.StringNumericLiteral)
