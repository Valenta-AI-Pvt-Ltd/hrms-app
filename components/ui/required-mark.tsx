/** The red * after the label of a field that must be filled. Screen readers hear "required" instead. */
export function RequiredMark() {
  return (
    <>
      <span className="ml-0.5 text-red-600" aria-hidden>*</span>
      <span className="sr-only"> (required)</span>
    </>
  )
}
