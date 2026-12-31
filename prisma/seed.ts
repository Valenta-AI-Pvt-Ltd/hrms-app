// Full demo seed: builds the "demo" workspace from an empty database — the org, its departments
// and locations, nine people (all can log in) in a team hierarchy, and sample data for every
// module the app shows: leave, WFH, attendance, time, help desk, HR desk, feeds, feedback, goals,
// forms, allocations, onboarding, exits, travel, security reviews and notifications.
//
//   npx prisma db seed          (uses the "prisma.seed" command in package.json)
//   npx tsx prisma/seed.ts      (run it directly)
//
// Safe to re-run: if the "demo" workspace already exists, it does nothing.
// Uploaded files (documents, file library) are not seeded: they need real files in storage.
import { PrismaClient, type EmployeeStatus, type Role } from "@prisma/client"
import { hash } from "bcryptjs"
import { addDays } from "date-fns"
import { DEFAULT_CATEGORIES, DEFAULT_FAQS } from "../lib/helpdesk-cases"
import { STEPS } from "../lib/clearance"

const prisma = new PrismaClient()

const PASSWORD = "Demo@12345" // the same for every demo user

/** Midnight UTC, n days from today: for date-only columns. */
const day = (n: number) => {
  const x = new Date()
  x.setUTCHours(0, 0, 0, 0)
  x.setUTCDate(x.getUTCDate() + n)
  return x
}
/** A moment n days from today at hh:mm India time (UTC+5:30). */
const at = (n: number, hh: number, mm = 0) => new Date(day(n).getTime() + ((hh * 60 + mm) - 330) * 60_000)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6
const mondayOf = (d: Date) => {
  const x = new Date(d)
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7))
  return x
}
/** The last `count` working days before today, oldest first, as day offsets. */
const workdaysBack = (count: number) => {
  const out: number[] = []
  for (let n = -1; out.length < count; n--) if (!isWeekend(day(n))) out.unshift(n)
  return out
}

type Person = {
  key: string
  email: string
  name: string
  role: Role
  manager: string | null
  designation: string
  dept: string
  location: string
  joined: number // day offset
  birthday: string // MM-DD
  gender: "Male" | "Female"
  line: string
  region: string
  status?: EmployeeStatus
}
const TEAM: Person[] = [
  { key: "sameer", email: "sameer@demo.test", name: "Sameer Kapoor", role: "SUPER_ADMIN", manager: null, designation: "Founder", dept: "MGMT", location: "pune", joined: -1500, birthday: "03-14", gender: "Male", line: "Management", region: "India" },
  { key: "hema", email: "hema@demo.test", name: "Hema Shah", role: "HR_ADMIN", manager: "sameer", designation: "HR Administrator", dept: "HR", location: "pune", joined: -900, birthday: "07-02", gender: "Female", line: "Operations", region: "India" },
  { key: "hira", email: "hira@demo.test", name: "Hira Mehta", role: "HR_MANAGER", manager: "hema", designation: "HR Manager", dept: "HR", location: "mumbai", joined: -600, birthday: "11-21", gender: "Female", line: "Operations", region: "India" },
  { key: "manav", email: "manav@demo.test", name: "Manav Rao", role: "MANAGER", manager: "hema", designation: "Engineering Manager", dept: "ENG", location: "pune", joined: -800, birthday: "05-09", gender: "Male", line: "Digital Transformation", region: "UK" },
  { key: "esha", email: "esha@demo.test", name: "Esha Mehta", role: "EMPLOYEE", manager: "manav", designation: "Software Engineer", dept: "ENG", location: "pune", joined: -400, birthday: "", gender: "Female", line: "Digital Transformation", region: "UK" },
  { key: "ravi", email: "ravi@demo.test", name: "Ravi Iyer", role: "EMPLOYEE", manager: "manav", designation: "Software Engineer", dept: "ENG", location: "london", joined: -20, birthday: "09-30", gender: "Male", line: "Staff Augmentation", region: "US" },
  { key: "arjun", email: "arjun@demo.test", name: "Arjun Das", role: "EMPLOYEE", manager: "manav", designation: "QA Engineer", dept: "ENG", location: "mumbai", joined: -700, birthday: "01-18", gender: "Male", line: "Intelligent Automation", region: "AU", status: "NOTICE_PERIOD" },
  { key: "kiran", email: "kiran@demo.test", name: "Kiran Joshi", role: "EMPLOYEE", manager: "sameer", designation: "Finance Executive", dept: "FIN", location: "pune", joined: -500, birthday: "04-27", gender: "Female", line: "Operations", region: "India" },
  { key: "neha", email: "neha@demo.test", name: "Neha Kulkarni", role: "EMPLOYEE", manager: "sameer", designation: "IT Support Engineer", dept: "IT", location: "pune", joined: -450, birthday: "08-12", gender: "Female", line: "Operations", region: "India" },
]

async function main() {
  if (await prisma.organization.findFirst({ where: { slug: "demo" } })) {
    console.log('The "demo" workspace already exists — nothing to seed.')
    return
  }

  const passwordHash = await hash(PASSWORD, 12)
  const year = new Date().getUTCFullYear()

  /* ---------------- Organization ---------------- */

  const org = await prisma.organization.create({
    data: {
      name: "Demo Company",
      slug: "demo",
      plan: "STARTER",
      billingStatus: "TRIALING",
      trialEndsAt: addDays(new Date(), 14),
      maxSeats: 50,
      aiCallsQuota: 10000,
    },
  })
  const orgId = org.id

  const DEPTS = [
    { code: "MGMT", name: "Management" },
    { code: "HR", name: "Human Resources" },
    { code: "ENG", name: "Engineering" },
    { code: "FIN", name: "Finance" },
    { code: "IT", name: "IT" },
  ]
  const dept: Record<string, string> = {}
  for (const d of DEPTS) dept[d.code] = (await prisma.department.create({ data: { orgId, name: d.name, code: d.code } })).id

  const loc: Record<string, string> = {}
  loc.pune = (await prisma.location.create({ data: { orgId, name: "Pune HQ", city: "Pune", state: "MH" } })).id
  loc.mumbai = (await prisma.location.create({ data: { orgId, name: "Mumbai Office", city: "Mumbai", state: "MH" } })).id
  loc.london = (await prisma.location.create({ data: { orgId, name: "London Office", city: "London", country: "United Kingdom", timezone: "Europe/London" } })).id

  // Holidays: workspace-wide ones, plus one that only applies to London
  const d = (mmdd: string) => new Date(`${year}-${mmdd}T00:00:00Z`)
  await prisma.holiday.createMany({
    data: [
      { orgId, date: d("01-01"), name: "New Year's Day" },
      { orgId, date: d("01-26"), name: "Republic Day" },
      { orgId, date: d("03-04"), name: "Holi" },
      { orgId, date: d("05-01"), name: "Maharashtra Day", isOptional: true },
      { orgId, date: d("08-15"), name: "Independence Day" },
      { orgId, date: d("10-02"), name: "Gandhi Jayanti" },
      { orgId, date: d("11-08"), name: "Diwali" },
      { orgId, date: d("12-25"), name: "Christmas" },
      { orgId, locationId: loc.london, date: d("08-31"), name: "Summer Bank Holiday" },
    ],
  })

  const leaveTypes = {
    AL: await prisma.leaveType.create({ data: { orgId, name: "Annual Leave", code: "AL", daysAllowed: 18, carryForward: true, maxCarry: 6, isPaid: true, color: "#2563eb" } }),
    SL: await prisma.leaveType.create({ data: { orgId, name: "Sick Leave", code: "SL", daysAllowed: 12, isPaid: true, color: "#dc2626" } }),
    CL: await prisma.leaveType.create({ data: { orgId, name: "Casual Leave", code: "CL", daysAllowed: 6, isPaid: true, color: "#16a34a", lopWhenShort: true } }),
    UL: await prisma.leaveType.create({ data: { orgId, name: "Unpaid Leave", code: "UL", daysAllowed: 30, isPaid: false, color: "#6b7280" } }),
  }

  /* ---------------- People ---------------- */

  const emp: Record<string, { userId: string; employeeId: string }> = {}
  let n = 1
  for (const p of TEAM) {
    const user = await prisma.user.create({
      data: { orgId, email: p.email, name: p.name, passwordHash, role: p.role, isActive: true, lastLoginAt: at(-1, 9, 30) },
    })
    const [firstName, ...rest] = p.name.split(/\s+/)
    // Esha's birthday is in three days, so the celebrations card on Home has someone
    const birthday = p.birthday ? new Date(`1994-${p.birthday}T00:00:00Z`) : new Date(Date.UTC(1995, day(3).getUTCMonth(), day(3).getUTCDate()))
    const e = await prisma.employee.create({
      data: {
        orgId,
        userId: user.id,
        employeeCode: `EMP${String(n).padStart(4, "0")}`,
        firstName,
        lastName: rest.join(" ") || "-",
        designation: p.designation,
        departmentId: dept[p.dept],
        locationId: loc[p.location],
        joinDate: day(p.joined),
        status: p.status ?? "ACTIVE",
        phone: `98${String(20000000 + n * 1234567).slice(0, 8)}`,
        dateOfBirth: birthday,
        gender: p.gender,
        maritalStatus: n % 2 ? "Married" : "Single",
        personalEmail: `${firstName.toLowerCase()}.personal@example.com`,
        workMode: p.location === "london" ? "Remote" : "Hybrid",
        workLocation: p.location === "london" ? "London" : p.location === "mumbai" ? "Mumbai" : "Pune",
        shiftTimings: "09:30 – 18:30",
        serviceLine: p.line,
        serviceRegion: p.region,
        companyName: "Demo Company",
        aboutMe: `${p.designation} at Demo Company.`,
      },
    })
    emp[p.key] = { userId: user.id, employeeId: e.id }
    n++
  }
  for (const p of TEAM) {
    if (p.manager) await prisma.employee.update({ where: { id: emp[p.key].employeeId }, data: { managerId: emp[p.manager].employeeId } })
  }
  // Department heads
  const heads: Record<string, string> = { MGMT: "sameer", HR: "hema", ENG: "manav", FIN: "kiran", IT: "neha" }
  for (const [code, key] of Object.entries(heads)) await prisma.department.update({ where: { id: dept[code] }, data: { headId: emp[key].employeeId } })

  const E = (k: string) => emp[k].employeeId
  const U = (k: string) => emp[k].userId
  const hr = U("hema") // HR admin creates the shared content

  // Profiles, education, work experience and dependents
  for (const p of TEAM) {
    await prisma.employeeProfile.create({
      data: {
        orgId,
        employeeId: E(p.key),
        technicalSkills: p.dept === "ENG" ? "TypeScript, React, PostgreSQL" : p.dept === "IT" ? "Windows, Intune, Networking" : null,
        nonTechnicalSkills: "Communication, Planning",
        workPhone: "020 4000 1000",
        currentWorkLocation: p.location === "london" ? "London" : "Pune",
        noticePeriod: "60 days",
        totalExperience: `${Math.max(1, Math.round(-p.joined / 365) + 2)} years`,
        probationEndDate: day(p.joined + 180),
        currentAddress: "12 MG Road, Pune 411001",
        permanentAddress: "12 MG Road, Pune 411001",
        emergencyContactName: "Family contact",
        emergencyContactPhone: "9800000000",
        buddyId: p.key === "ravi" ? E("esha") : null,
        resignationDate: p.key === "arjun" ? day(-35) : null,
        lastWorkingDay: p.key === "arjun" ? day(25) : null,
      },
    })
  }
  await prisma.employeeEducation.createMany({
    data: [
      { orgId, employeeId: E("esha"), school: "College of Engineering, Pune", degree: "B.Tech", fieldOfStudy: "Computer Engineering", completionDate: new Date("2017-06-01") },
      { orgId, employeeId: E("ravi"), school: "University of Mumbai", degree: "B.E.", fieldOfStudy: "Information Technology", completionDate: new Date("2019-05-01") },
      { orgId, employeeId: E("manav"), school: "IIT Bombay", degree: "M.Tech", fieldOfStudy: "Computer Science", completionDate: new Date("2012-07-01") },
      { orgId, employeeId: E("hema"), school: "Symbiosis Institute", degree: "MBA", fieldOfStudy: "Human Resources", completionDate: new Date("2014-04-01") },
    ],
  })
  await prisma.employeeWorkExperience.createMany({
    data: [
      { orgId, employeeId: E("esha"), companyName: "Nimbus Software", jobTitle: "Junior Developer", fromDate: new Date("2017-07-01"), toDate: new Date("2021-12-31"), relevance: "Relevant" },
      { orgId, employeeId: E("ravi"), companyName: "Orbit Labs", jobTitle: "Developer", fromDate: new Date("2019-06-01"), toDate: day(-30), relevance: "Relevant" },
      { orgId, employeeId: E("manav"), companyName: "Polaris Tech", jobTitle: "Tech Lead", fromDate: new Date("2012-08-01"), toDate: new Date("2023-09-30"), relevance: "Relevant" },
    ],
  })
  await prisma.employeeDependent.createMany({
    data: [
      { orgId, employeeId: E("manav"), name: "Asha Rao", relationship: "Spouse", dateOfBirth: new Date("1990-02-11") },
      { orgId, employeeId: E("manav"), name: "Kabir Rao", relationship: "Child", dateOfBirth: new Date("2019-10-05") },
      { orgId, employeeId: E("hema"), name: "Rohan Shah", relationship: "Spouse", dateOfBirth: new Date("1987-12-01") },
    ],
  })
  await prisma.userPreference.create({ data: { userId: U("ravi"), orgId, timeZone: "Europe/London" } })

  // A profile change waiting for HR
  await prisma.profileChangeRequest.create({
    data: { orgId, employeeId: E("esha"), openFor: E("esha"), fields: ["permanentAddress"], changes: { fields: { permanentAddress: "44 Baner Road, Pune 411045" }, lists: {} } },
  })

  /* ---------------- Leave and WFH ---------------- */

  type Lr = { who: string; type: keyof typeof leaveTypes; from: number; to: number; days: number; status: "APPROVED" | "PENDING" | "REJECTED" | "CANCELLED"; reason: string; by?: string; note?: string }
  const LEAVES: Lr[] = [
    { who: "esha", type: "AL", from: -40, to: -38, days: 3, status: "APPROVED", reason: "Family function", by: "manav" },
    { who: "esha", type: "AL", from: 20, to: 21, days: 2, status: "PENDING", reason: "Short trip" },
    { who: "ravi", type: "SL", from: 2, to: 2, days: 1, status: "PENDING", reason: "Doctor's appointment" },
    { who: "arjun", type: "AL", from: 5, to: 9, days: 5, status: "REJECTED", reason: "Vacation", by: "manav", note: "Please finish the handover first" },
    { who: "manav", type: "CL", from: -12, to: -12, days: 1, status: "APPROVED", reason: "Personal work", by: "hema" },
    { who: "kiran", type: "SL", from: -6, to: -5, days: 2, status: "APPROVED", reason: "Fever", by: "sameer" },
    { who: "neha", type: "AL", from: 30, to: 34, days: 5, status: "PENDING", reason: "Year-end holiday" },
    { who: "hira", type: "CL", from: -20, to: -20, days: 1, status: "CANCELLED", reason: "Bank work" },
  ]
  for (const l of LEAVES) {
    await prisma.leaveRequest.create({
      data: {
        orgId, employeeId: E(l.who), leaveTypeId: leaveTypes[l.type].id, fromDate: day(l.from), toDate: day(l.to), days: l.days,
        reason: l.reason, status: l.status, approverId: l.by ? E(l.by) : null, approvedAt: l.status === "APPROVED" ? at(l.from - 3, 11) : null,
        rejectionNote: l.note ?? null, createdAt: at(Math.min(l.from - 5, -1), 10),
      },
    })
  }
  for (const p of TEAM) {
    for (const [code, lt] of Object.entries(leaveTypes)) {
      const mine = LEAVES.filter((l) => l.who === p.key && l.type === code)
      await prisma.leaveBalance.create({
        data: {
          orgId, employeeId: E(p.key), leaveTypeId: lt.id, year, allocated: lt.daysAllowed,
          used: mine.filter((l) => l.status === "APPROVED").reduce((s, l) => s + l.days, 0),
          pending: mine.filter((l) => l.status === "PENDING").reduce((s, l) => s + l.days, 0),
          carried: code === "AL" && p.joined < -365 ? 3 : 0,
          creditLeft: p.key === "ravi" && code === "CL" ? 1 : 0,
        },
      })
    }
  }
  const lastSaturday = day(-[1, 2, 3, 4, 5, 6, 7].find((k) => day(-k).getUTCDay() === 6)!)
  await prisma.leaveCredit.createMany({
    data: [
      { orgId, employeeId: E("esha"), kind: "COMP_OFF", days: 1, startsOn: lastSaturday, validUntil: day(60), reason: "Worked on Saturday for the release" },
      { orgId, employeeId: E("ravi"), kind: "GRANT", leaveTypeId: leaveTypes.CL.id, days: 1, startsOn: day(-10), validUntil: day(80), reason: "Welcome day off", status: "APPROVED", decidedById: E("manav"), decidedAt: at(-10, 12) },
    ],
  })
  await prisma.wfhRequest.createMany({
    data: [
      { orgId, employeeId: E("esha"), fromDate: day(4), toDate: day(5), days: 2, reason: "Internet installation at home" },
      { orgId, employeeId: E("arjun"), fromDate: day(-15), toDate: day(-15), days: 1, reason: "Plumber visit", status: "APPROVED", approverId: E("manav"), decidedAt: at(-16, 15) },
      { orgId, employeeId: E("kiran"), fromDate: day(7), toDate: day(7), days: 1, reason: "Car service", status: "REJECTED", approverId: E("sameer"), decidedAt: at(-1, 16), note: "Month-end close that day" },
    ],
  })
  await prisma.leaveDraft.create({ data: { orgId, employeeId: E("hira"), data: { leaveTypeId: leaveTypes.AL.id, fromDate: iso(day(45)), toDate: iso(day(47)), reason: "Trip to Goa" } } })

  /* ---------------- Attendance ---------------- */

  const onLeave = (who: string, n: number) => LEAVES.some((l) => l.who === who && l.status === "APPROVED" && n >= l.from && n <= l.to)
  const past = workdaysBack(12)
  for (const p of TEAM) {
    for (const [i, off] of past.entries()) {
      if (onLeave(p.key, off) || day(off).getTime() < day(p.joined).getTime()) continue
      // Ravi forgot to check out on the last working day: that raises an alert
      const forgot = p.key === "ravi" && i === past.length - 1
      // Arjun missed a day entirely: loss of pay
      if (p.key === "arjun" && i === 3) continue
      const inAt = at(off, 9, 10 + ((i * 7 + p.key.length * 3) % 40))
      const outAt = at(off, 18, 15 + ((i * 11 + p.key.length) % 40))
      await prisma.attendanceRecord.create({
        data: {
          orgId, employeeId: E(p.key), date: day(off), checkIn: inAt, checkOut: forgot ? null : outAt,
          hoursWorked: forgot ? null : Math.round(((outAt.getTime() - inAt.getTime()) / 3_600_000) * 100) / 100,
          status: p.location === "london" || i % 5 === 4 ? "wfh" : "present", source: "web",
        },
      })
    }
  }
  await prisma.attendanceAlert.createMany({
    data: [
      { orgId, employeeId: E("ravi"), date: day(past[past.length - 1]), kind: "no_check_out", managerId: E("manav"), emailedAt: at(0, 9) },
      { orgId, employeeId: E("arjun"), date: day(past[3]), kind: "no_check_in", managerId: E("manav"), emailedAt: at(past[3], 12) },
    ],
  })
  await prisma.lopAdjustment.create({
    data: { orgId, employeeId: E("arjun"), month: new Date(Date.UTC(day(past[3]).getUTCFullYear(), day(past[3]).getUTCMonth(), 1)), days: 1, reason: "Absent without leave", createdById: E("hema") },
  })

  /* ---------------- Projects, jobs, time logs and timesheets ---------------- */

  await prisma.project.createMany({
    data: [
      { orgId, name: "Acme Portal", client: "Acme Corp", createdById: U("manav") },
      { orgId, name: "HRMS Revamp", client: "Internal", createdById: U("manav") },
      { orgId, name: "Month-end Close", client: "Internal", createdById: U("sameer") },
      { orgId, name: "Data Migration", client: "Globex", status: "PENDING", note: "Globex asked for a one-off migration", requestedById: E("ravi") },
      { orgId, name: "Legacy Support", client: "Initech", status: "CLOSED", createdById: U("manav") },
    ],
  })
  const job = await prisma.workJob.create({
    data: {
      orgId, name: "Payroll integration", description: "Connect leave and attendance to payroll", estimatedHours: 120, startDate: day(-20), endDate: day(40), createdById: U("manav"),
      members: { create: [{ orgId, employeeId: E("esha") }, { orgId, employeeId: E("ravi") }, { orgId, employeeId: E("arjun") }] },
    },
  })
  await prisma.workJob.create({
    data: { orgId, name: "Q3 test automation", estimatedHours: 60, startDate: day(-90), endDate: day(-30), done: true, createdById: U("manav"), members: { create: [{ orgId, employeeId: E("arjun") }] } },
  })

  let tsNumber = 1
  const timeDays = past.slice(-6)
  for (const who of ["esha", "ravi", "arjun", "kiran"]) {
    for (const [i, off] of timeDays.entries()) {
      if (onLeave(who, off) || (who === "arjun" && off === past[3])) continue
      const logs =
        who === "kiran"
          ? [{ client: "Internal", project: "Month-end Close", task: "Reconciliation", minutes: 480, billable: false, jobId: null }]
          : [
              { client: "Acme Corp", project: "Acme Portal", task: "Feature work", minutes: 300, billable: true, jobId: null },
              { client: "Internal", project: "HRMS Revamp", task: "Payroll integration", minutes: 180, billable: false, jobId: job.id },
            ]
      for (const l of logs) await prisma.timeLog.create({ data: { orgId, employeeId: E(who), date: day(off), ...l } })
      const total = logs.reduce((s, l) => s + l.minutes, 0)
      // The older days are approved, the two most recent are waiting for the manager
      const sent = i < timeDays.length - 1
      if (!sent) continue
      const approved = i < timeDays.length - 3
      await prisma.timesheet.create({
        data: {
          orgId, employeeId: E(who), weekStart: mondayOf(day(off)), day: day(off), number: tsNumber++,
          status: approved ? "approved" : "submitted", totalHours: total / 60,
          events: {
            create: [
              { orgId, action: "submitted", byId: U(who), createdAt: at(off, 18, 45) },
              ...(approved ? [{ orgId, action: "approved", byId: who === "kiran" ? U("sameer") : U("manav"), createdAt: at(off + 1, 10) }] : []),
            ],
          },
        },
      })
    }
  }
  // A timer that is running right now
  await prisma.timeLog.create({ data: { orgId, employeeId: E("esha"), date: day(0), client: "Acme Corp", project: "Acme Portal", task: "Bug fixes", startedAt: new Date(Date.now() - 45 * 60_000), runningFor: E("esha") } })

  /* ---------------- Help desk ---------------- */

  const cats = []
  for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
    const c = DEFAULT_CATEGORIES[i]
    cats.push(await prisma.helpDeskCategory.create({ data: { orgId, name: c.name, description: c.description, icon: c.icon, order: i, createdById: hr } }))
  }
  const byName = new Map(cats.map((c) => [c.name, c.id]))
  await prisma.helpDeskFaq.createMany({
    data: DEFAULT_FAQS.map((f, i) => ({ orgId, question: f.question, answer: f.answer, categoryId: byName.get(f.category) ?? null, order: i, createdById: hr })),
  })
  const TICKETS: { by: string; title: string; description: string; status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED"; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT"; ago: number; replies: [string, string][]; csat?: number }[] = [
    { by: "esha", title: "Payslip for last month is missing", description: "I can't find my payslip for last month in the portal.", status: "OPEN", priority: "HIGH", ago: 1, replies: [] },
    { by: "ravi", title: "Need an address proof letter", description: "Please share an address proof letter for my bank account.", status: "IN_PROGRESS", priority: "MEDIUM", ago: 4, replies: [["hira", "We are preparing it, you'll have it by tomorrow."]] },
    { by: "arjun", title: "Experience letter format", description: "Which format will the experience letter be in?", status: "RESOLVED", priority: "LOW", ago: 12, replies: [["hema", "It is the standard company format, signed by HR."], ["arjun", "Thanks!"]], csat: 5 },
    { by: "kiran", title: "Update my bank details", description: "I changed my salary account.", status: "CLOSED", priority: "MEDIUM", ago: 30, replies: [["hema", "Updated. It applies from this month's payroll."]], csat: 4 },
  ]
  for (const [i, t] of TICKETS.entries()) {
    const cat = cats[i % cats.length]
    await prisma.helpDeskTicket.create({
      data: {
        orgId, title: t.title, description: t.description, category: cat.name, categoryId: cat.id, status: t.status, priority: t.priority,
        createdById: U(t.by), assignedToId: t.status === "OPEN" ? null : U("hira"), resolvedAt: t.status === "RESOLVED" || t.status === "CLOSED" ? at(-t.ago + 2, 15) : null,
        csat: t.csat ?? null, createdAt: at(-t.ago, 10),
        replies: { create: t.replies.map(([who, content], j) => ({ orgId, authorId: U(who), content, createdAt: at(-t.ago + 1, 11 + j) })) },
      },
    })
  }

  /* ---------------- HR desk ---------------- */

  await prisma.hrRequest.createMany({
    data: [
      { orgId, employeeId: E("esha"), createdById: U("esha"), raisedAt: at(-2, 10), category: "Payroll", priority: "High", description: "My overtime for last month was not paid.", proposedSolution: "Add it to this month's salary." },
      { orgId, employeeId: E("ravi"), createdById: U("ravi"), raisedAt: at(-9, 14), category: "Leave", priority: "Medium", description: "My leave balance looks wrong after joining.", status: "COMPLETED", respondedById: U("hira"), resolution: "Balances are pro-rated for the joining month. It's correct.", rating: 4 },
      { orgId, employeeId: E("kiran"), createdById: U("kiran"), raisedAt: at(-5, 11), category: "General query", description: "I'd like to discuss a personal matter with HR.", isPrivate: true, status: "IN_PROGRESS", respondedById: U("hema") },
      { orgId, employeeId: E("arjun"), createdById: U("hema"), raisedAt: at(-3, 16), category: "Others", priority: "Low", description: "Collect the access card during the exit." },
    ],
  })

  /* ---------------- Feeds and feedback ---------------- */

  const post1 = await prisma.feedPost.create({ data: { orgId, authorId: E("hema"), text: "Welcome Ravi Iyer to the Engineering team! 🎉", createdAt: at(-19, 10) } })
  const post2 = await prisma.feedPost.create({ data: { orgId, authorId: E("sameer"), text: "We crossed 100 customers this quarter. Thank you all for the hard work.", createdAt: at(-6, 12) } })
  const post3 = await prisma.feedPost.create({ data: { orgId, authorId: E("manav"), departmentId: dept.ENG, text: "Release 2.4 goes out on Friday. Please finish code reviews by Thursday.", createdAt: at(-2, 9, 30) } })
  await prisma.feedComment.createMany({
    data: [
      { orgId, postId: post1.id, authorId: E("esha"), text: "Welcome aboard, Ravi!", createdAt: at(-19, 11) },
      { orgId, postId: post1.id, authorId: E("ravi"), text: "Thanks everyone, happy to be here.", createdAt: at(-19, 12) },
      { orgId, postId: post2.id, authorId: E("kiran"), text: "Great milestone!", createdAt: at(-6, 13) },
      { orgId, postId: post3.id, authorId: E("arjun"), text: "Test cases are ready.", createdAt: at(-2, 11) },
    ],
  })
  await prisma.feedLike.createMany({
    data: [
      ...["esha", "ravi", "manav", "neha"].map((k) => ({ orgId, postId: post1.id, employeeId: E(k) })),
      ...["hema", "hira", "manav", "esha", "kiran", "neha"].map((k) => ({ orgId, postId: post2.id, employeeId: E(k) })),
      ...["esha", "ravi"].map((k) => ({ orgId, postId: post3.id, employeeId: E(k) })),
    ],
  })
  await prisma.recognition.createMany({
    data: [
      { orgId, fromId: E("manav"), toId: E("esha"), type: "appreciation", title: "Appreciation", message: "Great work shipping the leave calendar ahead of schedule.", isPublic: false, createdAt: at(-8, 15) },
      { orgId, fromId: E("esha"), toId: E("ravi"), type: "appreciation", title: "Appreciation", message: "Thanks for picking up the code reviews this week.", isPublic: false, createdAt: at(-3, 17) },
      { orgId, fromId: E("hira"), toId: E("manav"), type: "suggestion", title: "Suggestion", message: "Could the team share sprint notes in the feed?", isPublic: false, createdAt: at(-4, 12) },
    ],
  })

  /* ---------------- Goals ---------------- */

  const GOALS = [
    { who: "esha", title: "Ship the payroll integration", metric: "Milestones", target: 4, current: 2, unit: "milestones", due: 40 },
    { who: "esha", title: "Complete AWS certification", metric: "Certification", target: 1, current: 0, unit: "cert", due: 90 },
    { who: "ravi", title: "Finish onboarding training", metric: "Modules", target: 6, current: 3, unit: "modules", due: 15 },
    { who: "manav", title: "Reduce open bugs", metric: "Open bugs", target: 20, current: 20, unit: "bugs", due: -5, done: true },
    { who: "kiran", title: "Close books within 5 days", metric: "Days", target: 5, current: 4, unit: "days", due: 30 },
  ]
  for (const g of GOALS) {
    await prisma.goal.create({
      data: {
        orgId, employeeId: E(g.who), title: g.title, metric: g.metric, targetValue: g.target, currentValue: g.current, unit: g.unit,
        dueDate: day(g.due), status: g.done ? "completed" : "on_track", completedAt: g.done ? at(-6, 12) : null,
        updates: { create: [{ orgId, authorId: U(g.who), progress: g.current, note: "Progress update", createdAt: at(-5, 16) }] },
      },
    })
  }

  /* ---------------- Profile forms: assets, take-home, training ---------------- */

  let trn = 1
  for (const [i, p] of TEAM.entries()) {
    await prisma.employeeForm.create({
      data: {
        orgId, employeeId: E(p.key), form: "asset", createdById: U("neha"),
        values: { assetName: `Laptop – Dell Latitude (LT-${String(100 + i)})`, agreementStartDate: iso(day(p.joined)), status: "In use" },
      },
    })
  }
  await prisma.employeeForm.create({
    data: { orgId, employeeId: E("ravi"), form: "assetTakeHome", status: "PENDING", createdById: U("ravi"), values: { assetName: "Monitor – 24 inch", issueDate: iso(day(3)), purpose: "Working from home on the London project" } },
  })
  await prisma.employeeForm.create({
    data: { orgId, employeeId: E("esha"), form: "assetTakeHome", status: "APPROVED", createdById: U("esha"), reviewedById: hr, reviewedAt: at(-30, 12), values: { assetName: "Headset", issueDate: iso(day(-30)), purpose: "Client calls from home" } },
  })
  for (const [who, title, status, start, end] of [
    ["esha", "Advanced TypeScript", "Completed", -60, -58],
    ["ravi", "Company induction", "In progress", -18, 5],
    ["arjun", "Playwright for QA", "Planned", 10, 12],
  ] as const) {
    await prisma.employeeForm.create({
      data: { orgId, employeeId: E(who), form: "training", number: trn++, createdById: hr, values: { title, status, startDate: iso(day(start)), endDate: iso(day(end)), source: "Internal", trainer: "Manav Rao", venue: "Pune HQ" } },
    })
  }

  /* ---------------- Allocations ---------------- */

  for (const p of TEAM) {
    if (p.key === "sameer") continue
    await prisma.allocation.create({
      data: {
        orgId, employeeId: E(p.key), status: p.key === "arjun" ? "bench" : p.dept === "ENG" ? "full_time" : "part_time",
        serviceRegion: p.region, serviceLine: p.line, location: p.location === "london" ? "London" : "Pune",
        startDate: day(Math.max(p.joined, -120)), createdById: hr,
      },
    })
  }
  // A past allocation that ended, and one saved as a draft
  await prisma.allocation.create({ data: { orgId, employeeId: E("esha"), status: "part_time", serviceRegion: "US", serviceLine: "Staff Augmentation", startDate: day(-300), endDate: day(-121), createdById: hr } })
  await prisma.allocation.create({ data: { orgId, employeeId: E("neha"), status: "full_time", serviceRegion: "UK", serviceLine: "Operations", startDate: day(30), draft: true, createdById: hr } })

  /* ---------------- Security review ---------------- */

  const review = await prisma.securityReview.create({ data: { orgId, date: day(-7), runById: U("neha") } })
  await prisma.securityCheck.createMany({
    data: TEAM.map((p, i) => ({
      orgId, reviewId: review.id, employeeId: E(p.key), itemsChecked: 8, issuesFound: i % 4 === 0 ? 2 : i % 3 === 0 ? 1 : 0,
      score: i % 4 === 0 ? 75 : i % 3 === 0 ? 88 : 100, daysSinceLogin: i % 5, actionDone: i % 4 !== 0,
    })),
  })

  /* ---------------- Onboarding: a new joiner's checklist, and candidates in the pipeline ---------------- */

  await prisma.onboardingChecklist.create({
    data: { orgId, employeeId: E("ravi"), done: ["profile", "documents", "appointment_letter", "laptop", "induction", "manager_call", "buddy"], note: "Access card is on order.", createdById: hr, changedById: U("hira"), changedAt: at(-5, 12) },
  })
  await prisma.onboardingChecklist.create({
    data: { orgId, employeeId: E("esha"), done: ["profile", "documents", "appointment_letter", "photo_form", "id_card", "laptop", "access_card", "induction", "manager_call", "buddy", "first_week_goals", "hipaa", "security", "policies"], createdById: hr, createdAt: at(-395, 10) },
  })

  await prisma.joiner.create({
    data: { orgId, firstName: "Priya", lastName: "Nair", personalEmail: "priya.nair@example.com", designation: "Software Engineer", joiningDate: day(35), location: "Pune HQ", stage: "INVITE_NOT_SENT", createdById: hr },
  })
  await prisma.joiner.create({
    data: {
      orgId, firstName: "Rahul", lastName: "Verma", personalEmail: "rahul.verma@example.com", mobile: "9811111111", designation: "QA Engineer", joiningDate: day(21), location: "Mumbai Office",
      reportingManagerId: E("manav"), reportingManagerName: "Manav Rao", employeeType: "Full time", serviceLine: "Intelligent Automation", serviceRegion: "AU",
      stage: "INVITED", linkSentAt: at(-2, 11), token: "demo-invite-rahul", tokenExpiry: addDays(new Date(), 12), createdById: hr,
    },
  })
  await prisma.joiner.create({
    data: {
      orgId, firstName: "Ananya", lastName: "Iyer", personalEmail: "ananya.iyer@example.com", mobile: "9822222222", designation: "Software Engineer", joiningDate: day(14), location: "Pune HQ",
      reportingManagerId: E("manav"), reportingManagerName: "Manav Rao", level: "L2", employeeType: "Full time", serviceLine: "Digital Transformation", serviceRegion: "UK",
      dateOfBirth: new Date("1998-04-10"), fatherName: "Suresh Iyer", gender: "Female", bloodGroup: "B+", maritalStatus: "Single", emergencyName: "Suresh Iyer", emergencyNumber: "9833333333",
      curStreet: "22 Koregaon Park", curCity: "Pune", curState: "Maharashtra", curPin: "411001", curCountry: "India", permSame: true, skills: ["React", "Node.js"],
      sectionsDone: ["about", "address", "joining", "education", "experience", "id", "payslips", "dependents", "review"], declaredAt: at(-1, 18), stage: "SUBMITTED", linkSentAt: at(-8, 10), submittedAt: at(-1, 18), createdById: hr,
      education: { create: [{ school: "VIT Pune", degree: "B.Tech", field: "Computer Science", completion: "2020" }] },
      experience: { create: [{ company: "Bright Apps", jobTitle: "Frontend Developer", fromDate: "2020-07", toDate: "2025-11" }] },
    },
  })
  await prisma.joiner.create({
    data: {
      orgId, firstName: "Vikram", lastName: "Singh", personalEmail: "vikram.singh@example.com", designation: "Finance Analyst", joiningDate: day(7), location: "Pune HQ",
      reportingManagerId: E("kiran"), reportingManagerName: "Kiran Joshi", employeeType: "Full time", serviceLine: "Operations", serviceRegion: "India",
      isFresher: true, noDependents: true, stage: "READY", linkSentAt: at(-15, 10), submittedAt: at(-6, 17), createdById: hr,
    },
  })
  await prisma.joiner.create({
    data: {
      orgId, firstName: "Meera", lastName: "Pillai", personalEmail: "meera.pillai@example.com", designation: "HR Executive", joiningDate: day(10), location: "Mumbai Office",
      stage: "CHANGES_REQUESTED", changesNote: "Please upload a clearer copy of your PAN card.", linkSentAt: at(-10, 10), submittedAt: at(-4, 15), createdById: hr,
    },
  })

  /* ---------------- Exit: Arjun is serving notice ---------------- */

  const signedSteps = ["manager", "it"]
  const clearance = await prisma.clearance.create({
    data: {
      orgId, employeeId: E("arjun"), relievingDate: day(25), createdById: U("arjun"),
      steps: {
        create: STEPS.map((s) => {
          const signed = signedSteps.includes(s.key)
          return {
            orgId, step: s.key,
            items: s.items.map((name) => ({ name, status: signed ? "DONE" : "PENDING", date: signed ? iso(day(-2)) : "", remarks: "", extra: false })),
            signedById: signed ? (s.key === "manager" ? U("manav") : U("neha")) : null,
            signedAt: signed ? at(-2, 15) : null,
          }
        }),
      },
    },
  })
  await prisma.exitInterview.create({
    data: {
      orgId, employeeId: E("arjun"), separationDate: day(25), reason: "better_opportunity", wouldRejoin: "maybe",
      likedMost: "Supportive team and good learning.", toShare: "More automation tooling would help QA.", clearanceId: clearance.id, createdById: U("arjun"),
    },
  })
  await prisma.clearanceSigner.createMany({
    data: [
      { orgId, step: "it", employeeId: E("neha") },
      { orgId, step: "admin", employeeId: E("hira") },
      { orgId, step: "finance", employeeId: E("kiran") },
    ],
  })

  /* ---------------- Travel and reimbursement ---------------- */

  const trip = await prisma.travelRequest.create({
    data: {
      orgId, employeeId: E("esha"), number: 1, fromCity: "Pune", toCity: "Dubai", departureDate: day(10), returnDate: day(14), purpose: "Client workshop",
      billable: true, customerName: "Acme Corp", perDiem: "International", visaAgreed: true, status: "APPROVED", approverId: U("manav"), approvedAt: at(-3, 12), createdById: U("esha"),
    },
  })
  const pastTrip = await prisma.travelRequest.create({
    data: {
      orgId, employeeId: E("manav"), number: 2, fromCity: "Pune", toCity: "London", departureDate: day(-50), returnDate: day(-44), purpose: "Quarterly planning with the UK team",
      status: "APPROVED", approverId: U("hema"), approvedAt: at(-60, 12), createdById: U("manav"),
    },
  })
  await prisma.travelRequest.createMany({
    data: [
      { orgId, employeeId: E("ravi"), number: 3, fromCity: "London", toCity: "Manchester", departureDate: day(8), returnDate: day(9), purpose: "Customer visit", billable: true, customerName: "Globex", status: "PENDING", createdById: U("ravi") },
      { orgId, employeeId: E("arjun"), number: 4, fromCity: "Mumbai", toCity: "Bengaluru", departureDate: day(3), returnDate: day(4), purpose: "Testing conference", status: "REJECTED", approverId: U("manav"), approvedAt: at(-4, 10), rejectionNote: "Not during the notice period", createdById: U("arjun") },
      { orgId, employeeId: E("kiran"), fromCity: "Pune", toCity: "Delhi", departureDate: day(25), returnDate: day(26), purpose: "Audit meeting", status: "DRAFT", createdById: U("kiran") },
    ],
  })
  await prisma.travelExpense.create({
    data: {
      orgId, employeeId: E("esha"), number: 1, requestId: trip.id, placeOfVisit: "Dubai", tripStartDate: day(10), tripEndDate: day(14), purpose: "Client workshop",
      totalAmount: 1000, tickets: 600, lodging: 400, status: "PENDING", createdById: U("esha"),
    },
  })
  await prisma.travelExpense.create({
    data: {
      orgId, employeeId: E("manav"), number: 2, requestId: pastTrip.id, placeOfVisit: "London", tripStartDate: day(-50), tripEndDate: day(-44), purpose: "Quarterly planning with the UK team",
      totalAmount: 152000, tickets: 85000, lodging: 48000, incidentals: 12000, localConveyance: 7000, status: "PAID",
      approverId: U("hema"), approvedAt: at(-40, 11), paidById: U("kiran"), paidAt: at(-35, 16), createdById: U("manav"),
    },
  })
  await prisma.travelExpense.create({
    data: {
      orgId, employeeId: E("neha"), number: 3, placeOfVisit: "Mumbai", tripStartDate: day(-10), tripEndDate: day(-10), purpose: "Office network setup",
      totalAmount: 3500, localConveyance: 2500, misc: 1000, status: "APPROVED", approverId: U("sameer"), approvedAt: at(-7, 12), createdById: U("neha"),
    },
  })

  /* ---------------- File library: starter folders ---------------- */

  await prisma.fileFolder.createMany({
    data: [
      { orgId, name: "HR Policies", description: "Handbook, conduct and benefits", section: "Policies", tone: "slate", pinned: true, order: 0, createdById: hr },
      { orgId, name: "Leave Policies", description: "Leave types and rules", section: "Policies", tone: "teal", pinned: true, order: 1, createdById: hr },
      { orgId, name: "Public Holidays", description: "Holiday list for this year", section: "Holidays", tone: "amber", badge: "Current", pinned: true, order: 2, createdById: hr },
      { orgId, name: "Brand & logos", description: "Logos and backgrounds", section: "Brand & backgrounds", tone: "violet", order: 3, createdById: hr },
      { orgId, name: "Engineering handbook", description: "Coding standards and release process", scope: "TEAM", team: "Engineering", visibility: "TEAM", uploader: "MANAGERS", tone: "teal", order: 4, createdById: U("manav") },
      { orgId, name: "My notes", scope: "MY", ownerId: U("esha"), uploader: "EVERYONE", tone: "grey", order: 5, createdById: U("esha") },
    ],
  })

  /* ---------------- Notifications ---------------- */

  await prisma.notification.createMany({
    data: [
      { orgId, userId: U("esha"), type: "leave", title: "Leave approved", body: "Your annual leave was approved by Manav Rao.", link: "/demo/leave", createdAt: at(-43, 11), isRead: true },
      { orgId, userId: U("esha"), type: "feedback", title: "New feedback", body: "Manav Rao appreciated your work.", link: "/demo/feedback", createdAt: at(-8, 15) },
      { orgId, userId: U("ravi"), type: "timesheet", title: "Timesheet approved", body: "Your timesheet was approved.", createdAt: at(-3, 10) },
      { orgId, userId: U("manav"), type: "attendance", title: "Missed check-out", body: "Ravi Iyer did not check out yesterday.", createdAt: at(0, 9) },
      { orgId, userId: U("manav"), type: "leave", title: "Leave request", body: "Esha Mehta asked for 2 days of annual leave.", link: "/demo/leave", createdAt: at(-1, 10) },
      { orgId, userId: U("hema"), type: "profile", title: "Profile change request", body: "Esha Mehta asked to change their address.", createdAt: at(-1, 12) },
      { orgId, userId: U("arjun"), type: "general", title: "Allocation updated", body: "You are now on the bench from today.", createdAt: at(-30, 10), isRead: true },
    ],
  })

  console.log("Seeded the demo workspace.")
  console.log(`Log in at /login with any of these, password ${PASSWORD}:`)
  for (const p of TEAM) console.log(`  ${p.role.padEnd(12)} ${p.email}`)
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e)
    await prisma.$disconnect()
    process.exit(1)
  })
