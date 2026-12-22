// One-off backfill for the demo org on the full-stack demo database (hrms_full).
// Adds the starter content the new modules expect, plus a little sample data so each
// new screen shows something. Safe to re-run: every block skips if data already exists.
import { PrismaClient } from "@prisma/client"
import { DEFAULT_CATEGORIES, DEFAULT_FAQS } from "../lib/helpdesk-cases"

const prisma = new PrismaClient()

const day = (days: number) => {
  const x = new Date()
  x.setUTCHours(0, 0, 0, 0)
  x.setUTCDate(x.getUTCDate() + days)
  return x
}

async function main() {
  const org = await prisma.organization.findFirst({ where: { slug: "demo" } })
  if (!org) throw new Error("demo org not found in this database")
  const orgId = org.id

  const user = async (email: string) => {
    const u = await prisma.user.findFirst({ where: { orgId, email } })
    if (!u) throw new Error("no user " + email)
    return u
  }
  const hema = await user("hema@demo.test")
  const manav = await user("manav@demo.test")
  const esha = await user("esha@demo.test")
  const eshaEmp = await prisma.employee.findFirst({ where: { orgId, userId: esha.id } })
  if (!eshaEmp) throw new Error("no employee row for esha")

  // 1) Help desk: Ask Us categories + FAQ
  if ((await prisma.helpDeskCategory.count({ where: { orgId } })) === 0) {
    const made = []
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      const c = DEFAULT_CATEGORIES[i]
      made.push(await prisma.helpDeskCategory.create({ data: { orgId, name: c.name, description: c.description, icon: c.icon, order: i, createdById: hema.id } }))
    }
    const byName = new Map(made.map((c) => [c.name, c.id]))
    await prisma.helpDeskFaq.createMany({ data: DEFAULT_FAQS.map((f, i) => ({ orgId, question: f.question, answer: f.answer, categoryId: byName.get(f.category) ?? null, order: i, createdById: hema.id })) })
    console.log(`help desk: ${made.length} categories, ${DEFAULT_FAQS.length} FAQs`)
  } else console.log("help desk: already seeded, skipped")

  // 2) File library: starter folders
  if ((await prisma.fileFolder.count({ where: { orgId } })) === 0) {
    await prisma.fileFolder.createMany({ data: [
      { orgId, name: "HR Policies", description: "Handbook, conduct and benefits", section: "Policies", tone: "slate", pinned: true, order: 0, createdById: hema.id },
      { orgId, name: "Leave Policies", description: "Leave types and rules", section: "Policies", tone: "teal", pinned: true, order: 1, createdById: hema.id },
      { orgId, name: "Public Holidays", description: "Holiday list for this year", section: "Holidays", tone: "amber", badge: "Current", pinned: true, order: 2, createdById: hema.id },
      { orgId, name: "Brand & logos", description: "Logos and backgrounds", section: "Brand & backgrounds", tone: "violet", order: 3, createdById: hema.id },
    ] })
    console.log("file library: 4 folders")
  } else console.log("file library: already seeded, skipped")

  // 3) Travel: one approved request + a pending claim, so both tabs and the cards show data
  if ((await prisma.travelRequest.count({ where: { orgId } })) === 0) {
    const req = await prisma.travelRequest.create({ data: {
      orgId, employeeId: eshaEmp.id, number: 1, fromCity: "Pune", toCity: "Dubai",
      departureDate: day(10), returnDate: day(14), purpose: "Client workshop",
      billable: true, customerName: "Acme Corp", perDiem: null,
      status: "APPROVED", approverId: manav.id, approvedAt: new Date(), createdById: esha.id,
    } })
    await prisma.travelExpense.create({ data: {
      orgId, employeeId: eshaEmp.id, number: 1, requestId: req.id, placeOfVisit: "Dubai",
      tripStartDate: day(10), tripEndDate: day(14), purpose: "Client workshop",
      totalAmount: 1000, tickets: 600, lodging: 400, status: "PENDING", createdById: esha.id,
    } })
    console.log("travel: 1 approved request + 1 pending claim")
  } else console.log("travel: already seeded, skipped")

  // 4) Onboarding: one candidate in the pipeline
  if ((await prisma.joiner.count({ where: { orgId } })) === 0) {
    await prisma.joiner.create({ data: {
      orgId, firstName: "Priya", lastName: "Nair", personalEmail: "priya.nair@example.com",
      designation: "Software Engineer", stage: "INVITE_NOT_SENT", createdById: hema.id,
    } })
    console.log("onboarding: 1 candidate")
  } else console.log("onboarding: already seeded, skipped")

  console.log("DONE")
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1) })
