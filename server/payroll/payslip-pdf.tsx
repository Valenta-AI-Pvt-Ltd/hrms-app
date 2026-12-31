import "server-only"
import path from "node:path"
import { Document, Font, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer"
import { rupees } from "@/lib/payroll/format"
import type { PayslipData } from "@/server/payroll/payslips"

// Written out in full, so the build finds the files. The fonts of the PDF format have no ₹ and no Hindi.
Font.register({ family: "Noto", fonts: [{ src: path.join(process.cwd(), "lib/payroll/fonts/NotoSans-Regular.ttf") }, { src: path.join(process.cwd(), "lib/payroll/fonts/NotoSans-Bold.ttf"), fontWeight: 700 }] })
Font.register({ family: "NotoHindi", fonts: [{ src: path.join(process.cwd(), "lib/payroll/fonts/NotoSansDevanagari-Regular.ttf") }, { src: path.join(process.cwd(), "lib/payroll/fonts/NotoSansDevanagari-Bold.ttf"), fontWeight: 700 }] })
Font.registerHyphenationCallback((word) => [word])

const LINE = "#d9dce3", MUTED = "#5b6475"
const s = StyleSheet.create({
  page: { padding: 40, fontSize: 9.5, fontFamily: ["Noto", "NotoHindi"], color: "#171b26", lineHeight: 1.4 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 1, borderColor: LINE, paddingBottom: 12, marginBottom: 14 },
  title: { fontSize: 15, fontWeight: 700 }, bold: { fontWeight: 700 }, muted: { color: MUTED },
  facts: { flexDirection: "row", flexWrap: "wrap", marginBottom: 14 }, fact: { width: "33.3%", paddingRight: 10, marginBottom: 7 },
  columns: { flexDirection: "row", gap: 18 }, column: { flex: 1 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4, borderBottomWidth: 0.5, borderColor: LINE, gap: 8 }, name: { flex: 1 },
  net: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#f1f3f7", borderRadius: 4, padding: 12, marginTop: 16 },
  foot: { marginTop: 18, color: MUTED, fontSize: 8 },
})
type Line = { name: string; amount: string }
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })

const Row = ({ l, bold }: { l: Line; bold?: boolean }) => <View style={bold ? [s.row, s.bold] : s.row} wrap={false}><Text style={s.name}>{l.name}</Text><Text>{rupees(l.amount)}</Text></View>
const Part = ({ title, lines, total }: { title: string; lines: Line[]; total?: Line }) => (
  <View><Text style={[s.bold, { marginBottom: 3 }]}>{title}</Text>{lines.map((l, i) => <Row key={i} l={l} />)}{total && <Row l={total} bold />}</View>
)

function Payslip({ p }: { p: PayslipData }) {
  const facts = [["Name", p.name], ["Employee code", p.code], ["Job title", p.designation], ["Department", p.department], ["Joined", day(p.joined)], ["Pay day", day(p.payDate)], ["Paid days", `${p.paidDays} of ${p.daysInMonth}`], ["Unpaid days", p.unpaidDays]]
  return (
    <Document title={`Payslip ${p.monthName}`} author={p.company} language="en">
      <Page size="A4" style={s.page}>
        <View style={s.head}><View><Text style={s.title}>{p.company}</Text></View><View><Text style={s.muted}>Payslip</Text><Text style={s.bold}>{p.monthName}</Text></View></View>
        {!p.published && <Text style={[s.bold, { color: "#a03000", marginBottom: 10 }]}>Not published yet. Only admins can see it.</Text>}
        <View style={s.facts}>{facts.filter(([, v]) => v).map(([k, v]) => <View key={k} style={s.fact}><Text style={[s.muted, { fontSize: 8 }]}>{k}</Text><Text>{v}</Text></View>)}</View>
        <View style={s.columns}>
          <View style={s.column}><Part title="Earnings" lines={p.earnings} total={{ name: "Gross salary", amount: p.gross }} /></View>
          <View style={s.column}><Part title="Deductions" lines={p.deductions} total={{ name: "Total deductions", amount: p.totalDeductions }} /></View>
        </View>
        {p.reimbursements.length > 0 && <View style={{ marginTop: 14 }}><Part title="Costs paid back" lines={p.reimbursements} total={{ name: "Total paid back", amount: p.totalReimbursements }} /></View>}
        <View style={s.net} wrap={false}><Text style={s.bold}>Net salary</Text><Text style={s.title}>{rupees(p.net)}</Text></View>
        {p.employer.length > 0 && <View style={{ marginTop: 16 }}><Part title="Paid by the company on top" lines={p.employer} /></View>}
        <Text style={s.foot}>Made by a computer, so it has no signature.</Text>
      </Page>
    </Document>
  )
}
export const payslipPdf = (p: PayslipData) => renderToBuffer(<Payslip p={p} />)
