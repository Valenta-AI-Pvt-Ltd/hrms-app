// The notices a person can switch off. The keys are the "type" of a notice.
// Everything about HR approval has the type "profile": it is not listed here, so it is always sent.
export const NOTICE_TYPES = [
  { key: "leave", label: "Leave", hint: "Your leave was approved or rejected" },
  { key: "timesheet", label: "Timesheets", hint: "Your timesheet was approved or sent back" },
  { key: "goal", label: "Goals", hint: "A new comment on your goal" },
  { key: "helpdesk", label: "Help desk", hint: "Replies and changes on your tickets" },
  { key: "people", label: "Team changes", hint: "New people report to you" },
] as const
export const mutable = (type: string) => NOTICE_TYPES.some((t) => t.key === type)
