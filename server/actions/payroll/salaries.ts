"use server"

import * as input from "@/lib/payroll/inputs"
import { payrollAction, type PayrollResult } from "@/server/payroll/guard"
import * as salaries from "@/server/payroll/salaries"
import * as structures from "@/server/payroll/structures"

const MANY = 60_000 // a file with 1000 people

export async function savePayComponent(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveComponent", input.componentInput, d, structures.saveComponent)
}
export async function saveSalaryStructure(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveStructureVersion", input.structureInput, d, structures.saveStructure)
}
export async function addStandardStructure(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "saveStructureVersion", input.standardInput, d, structures.addStandard)
}
export async function retireSalaryStructure(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "retireStructure", input.retireInput, d, structures.retireStructure)
}
export async function previewStructureLines(orgSlug: string, d: unknown): Promise<PayrollResult<structures.Preview>> {
  return payrollAction(orgSlug, "previewStructure", input.previewLinesInput, d, structures.previewLines)
}
export async function previewNewSalary(orgSlug: string, d: unknown): Promise<PayrollResult<structures.Preview & { ctc: string; change: string | null; warnings: string[] }>> {
  return payrollAction(orgSlug, "previewStructure", input.previewSalaryInput, d, salaries.previewSalary)
}
export async function openSalary(orgSlug: string, d: unknown): Promise<PayrollResult<salaries.SalaryHistory>> {
  return payrollAction(orgSlug, "getSalaryHistory", input.historyInput, d, salaries.getSalaryHistory)
}
export async function sendSalary(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "assignSalary", input.salaryInput, d, salaries.assignSalary)
}
export async function takeBackSalary(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "assignSalary", input.withdrawInput, d, salaries.withdrawSalary)
}
export async function decideSalaryRequests(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "decideSalary", input.decideInput, d, salaries.decideSalaries, MANY)
}
export async function importSalaries(orgSlug: string, d: unknown): Promise<PayrollResult<{ errors: { row: number; message: string }[]; lines: salaries.ImportLine[]; saved: number }>> {
  return payrollAction(orgSlug, "importRevisions", input.importInput, d, salaries.importRevisions, MANY)
}
export async function savePayrollDetails(orgSlug: string, d: unknown): Promise<PayrollResult> {
  return payrollAction(orgSlug, "savePayrollProfile", input.profileInput, d, salaries.saveProfile)
}
