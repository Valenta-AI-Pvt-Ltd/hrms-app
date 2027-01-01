// Tax savings that a person declares. They count only in the old tax regime.
export const SECTIONS = {
  INVESTMENT: { label: "Investments", about: "PPF, life insurance, ELSS, children's tuition fees, repayment of a home loan and similar. Your own Provident Fund is added by itself, so leave it out." },
  NPS: { label: "National Pension System (NPS), own payment", about: "The extra amount above the investments." },
  HEALTH_SELF: { label: "Health insurance: you, your partner and children", about: "The premium of the year, with preventive check-ups." },
  HEALTH_PARENTS: { label: "Health insurance: your parents", about: "The premium of the year, with preventive check-ups." },
  HOME_LOAN: { label: "Interest on a home loan", about: "For a home you live in. Only the interest, not the repayment." },
  RENT: { label: "Rent of your home", about: "Only if HRA is part of your salary. Add a second entry when the rent or the home changed." },
} as const
export type Section = keyof typeof SECTIONS
export const isHealth = (s: string) => s === "HEALTH_SELF" || s === "HEALTH_PARENTS"
