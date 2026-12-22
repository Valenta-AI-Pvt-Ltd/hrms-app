// The notices a person can switch off. The keys are the "type" of a notice.
// Everything about HR approval has the type "profile": it is not listed here, so it is always sent.
export const NOTICE_TYPES = [
  { key: "leave", label: "Leave", hint: "Your leave was approved or rejected" },
  { key: "timesheet", label: "Timesheets", hint: "Your timesheet was approved or sent back" },
  { key: "goal", label: "Goals", hint: "A new comment on your goal" },
  { key: "helpdesk", label: "Help desk", hint: "Replies and changes on your tickets" },
  { key: "hrdesk", label: "HR Desk", hint: "HR answered your request, or your onboarding started" },
  { key: "people", label: "Team changes", hint: "New people report to you" },
  { key: "attendance", label: "Attendance", hint: "You or someone on your team did not check in or out" },
  { key: "general", label: "Allocations and exits", hint: "Your allocation changed, or an exit interview of your team was submitted" },
  { key: "feed", label: "Feeds", hint: "A comment on your post" },
  { key: "feedback", label: "Feedback", hint: "A colleague gave you feedback" },
  { key: "job", label: "Jobs", hint: "You were added to a job" },
] as const
export const mutable = (type: string) => NOTICE_TYPES.some((t) => t.key === type)
