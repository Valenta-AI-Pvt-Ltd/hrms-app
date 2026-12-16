"use server"

import { z } from "zod"
import { FEEDBACK_KINDS, type FeedbackKind } from "@/lib/feedback"
import { notifyEmployee } from "@/lib/notify"
import { addComment, addPost, removeFeed, setLike } from "@/server/feeds"
import { giveFeedback, takeBackFeedback } from "@/server/feedback"
import { run, valid, type RunResult } from "@/server/run"

const id = z.string().min(1).max(100)
const words = (max: number) => z.string().trim().min(1, "Write something first").max(max, `Use up to ${max.toLocaleString("en-US")} characters`)
const kindOf = z.enum(Object.keys(FEEDBACK_KINDS) as [FeedbackKind, ...FeedbackKind[]], "Choose the kind of feedback")

export async function postToFeed(orgSlug: string, text: string, onlyDepartment: boolean): Promise<RunResult> {
  return run(orgSlug, "feed", async (actor) => {
    await addPost(actor, valid(words(2000), text), onlyDepartment === true)
    return "Posted"
  })
}

export async function commentOnPost(orgSlug: string, postId: string, text: string): Promise<RunResult> {
  return run(orgSlug, "feed", async (actor) => {
    const comment = valid(words(1000), text)
    const authorId = await addComment(actor, valid(id, postId), comment)
    if (authorId !== actor.employeeId)
      await notifyEmployee({ orgId: actor.orgId, employeeId: authorId, title: "New comment on your post", body: comment.slice(0, 200), type: "feed", link: `/${actor.orgSlug}?tab=feeds` })
    return "Comment added"
  })
}

export async function likePost(orgSlug: string, postId: string, on: boolean): Promise<RunResult> {
  return run(orgSlug, "feed-like", async (actor) => {
    await setLike(actor, valid(id, postId), on === true)
    return on ? "Liked" : "Like removed"
  })
}

export async function deleteFromFeed(orgSlug: string, kind: "post" | "comment", rowId: string): Promise<RunResult> {
  return run(orgSlug, "feed", async (actor) => {
    await removeFeed(actor, valid(z.enum(["post", "comment"]), kind), valid(id, rowId))
    return "Deleted"
  })
}

export async function sendFeedback(orgSlug: string, input: { toId: string; kind: string; message: string }): Promise<RunResult> {
  return run(orgSlug, "feedback", async (actor) => {
    const f = valid(z.object({ toId: z.string().min(1, "Choose a colleague").max(100), kind: kindOf, message: words(2000) }), input)
    await giveFeedback(actor, f.toId, f.kind, f.message)
    await notifyEmployee({ orgId: actor.orgId, employeeId: f.toId, title: "You received feedback", body: "A colleague gave you feedback. Open it on Home.", type: "feedback", link: `/${actor.orgSlug}?tab=feedback` })
    return "Feedback sent"
  })
}

export async function deleteFeedback(orgSlug: string, rowId: string): Promise<RunResult> {
  return run(orgSlug, "feedback", async (actor) => {
    await takeBackFeedback(actor, valid(id, rowId))
    return "Deleted"
  })
}
