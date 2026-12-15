"use client"

import { SHORT_DATE } from "@/lib/display"
import { useDisplay } from "@/components/display-provider"
import { useState, useRef, useEffect } from "react"
import { ArrowUp, Bot, Zap, Users, BarChart2, Calendar, Search, Sparkles, History, Pencil, Trash2 } from "lucide-react"
import { cn } from "@/lib/utils"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { deleteConversation, loadConversation, renameConversation } from "@/server/actions/chat"
import type { ConversationSummary, StoredMessage } from "@/lib/agent/conversations"

type Message = {
  id: string
  role: "user" | "assistant"
  content: string
  toolsUsed?: string[]
  streaming?: boolean
}

type Props = {
  orgName: string
  orgSlug: string
  orgId: string
  userName: string
  enabled: boolean // the assistant can be switched off in Settings
  prompts: string[] // quick prompts for this person's role, from Settings
  recent: ConversationSummary[]
  initialConversationId: string | null
  initialMessages: StoredMessage[]
  /** Height of the chat card. Default fills the screen on Home. */
  heightClass?: string
}

const PROMPT_ICONS = [Users, Calendar, BarChart2, Search]

// Keeps ?chat=<id> in the address bar so a reload reopens the same conversation
function setChatParam(id: string | null) {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set("chat", id)
  else url.searchParams.delete("chat")
  window.history.replaceState(window.history.state, "", url.toString())
}

const TOOL_LABELS: Record<string, string> = {
  get_workforce_snapshot: "Checking headcount",
  search_employees: "Searching employees",
  get_employee: "Fetching employee details",
  get_departments: "Loading departments",
  get_recent_joiners: "Finding recent joiners",
  get_leave_balances: "Checking leave balances",
  get_leave_schedule: "Checking leave schedule",
  get_holidays: "Checking holidays",
}

export function AgentHome({
  orgName, orgSlug, enabled, prompts, recent, initialConversationId, initialMessages,
  heightClass = "h-[calc(100dvh-9rem)] min-h-[420px] sm:h-[520px] xl:h-[calc(100dvh-17.5rem)] xl:min-h-[380px]",
}: Props) {
  const show = useDisplay()
  const [messages, setMessages] = useState<Message[]>(initialMessages)
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId)
  const [chats, setChats] = useState<ConversationSummary[]>(recent)
  const [showHistory, setShowHistory] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [input, setInput] = useState("")
  const [isStreaming, setIsStreaming] = useState(false)
  const [activeToolName, setActiveToolName] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const SUGGESTIONS = prompts.map((text, i) => {
    const Icon = PROMPT_ICONS[i % PROMPT_ICONS.length]
    return { icon: <Icon className="h-4 w-4" />, text }
  })

  function newChat() {
    setMessages([])
    setConversationId(null)
    setChatParam(null)
    setShowHistory(false)
  }

  async function openChat(id: string) {
    setHistoryError(null)
    const rows = await loadConversation(orgSlug, id)
    if (!rows) {
      setHistoryError("That chat no longer exists.")
      setChats((c) => c.filter((x) => x.id !== id))
      return
    }
    setMessages(rows)
    setConversationId(id)
    setChatParam(id)
    setShowHistory(false)
  }

  async function renameChat(c: ConversationSummary) {
    const next = window.prompt("Name this chat", c.title)
    if (next == null || !next.trim()) return
    const r = await renameConversation(orgSlug, c.id, next)
    if (r.ok) setChats((list) => list.map((x) => (x.id === c.id ? { ...x, title: next.trim().slice(0, 80) } : x)))
    else setHistoryError(r.message)
  }

  async function removeChat(c: ConversationSummary) {
    if (!window.confirm(`Delete "${c.title}"? Its messages are deleted too.`)) return
    const r = await deleteConversation(orgSlug, c.id)
    if (!r.ok) { setHistoryError(r.message); return }
    setChats((list) => list.filter((x) => x.id !== c.id))
    if (c.id === conversationId) newChat()
  }

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto"
      textareaRef.current.style.height =
        Math.min(textareaRef.current.scrollHeight, 160) + "px"
    }
  }, [input])

  async function sendMessage(text: string) {
    if (!text.trim() || isStreaming) return

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
    }
    const assistantMsg: Message = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      streaming: true,
      toolsUsed: [],
    }

    setMessages((prev) => [...prev, userMsg, assistantMsg])
    setInput("")
    setIsStreaming(true)
    setActiveToolName(null)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Only the conversation id: the server reads earlier messages from the database
        body: JSON.stringify({ message: text, orgSlug, conversationId }),
        signal: controller.signal,
      })

      if (res.status === 404 && conversationId) {
        // The chat was deleted elsewhere: start again so the next question works
        setConversationId(null)
        setChatParam(null)
        throw new Error("That chat no longer exists. Ask again to start a new one.")
      }
      if (res.status === 403) throw new Error("The assistant is switched off for your account.")
      if (!res.ok || !res.body) throw new Error("HTTP " + res.status)

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        // Events end with a blank line. Keep any half-received event for the next chunk.
        const parts = buffer.split("\n\n")
        buffer = parts.pop() ?? ""

        for (const part of parts) {
          const line = part.trim()
          if (!line.startsWith("data: ")) continue
          try {
            const event = JSON.parse(line.slice(6))
            if (event.type === "conversation") {
              const id: string = event.id
              setConversationId(id)
              setChatParam(id)
              setChats((list) =>
                list.some((c) => c.id === id)
                  ? [{ ...list.find((c) => c.id === id)!, updatedAt: new Date().toISOString() }, ...list.filter((c) => c.id !== id)]
                  : [{ id, title: event.title ?? text.slice(0, 60), updatedAt: new Date().toISOString() }, ...list]
              )
            } else if (event.type === "text") {
              const chunk: string = event.text
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsg.id ? { ...m, content: m.content + chunk } : m
                )
              )
            } else if (event.type === "tool_start") {
              const name: string = event.toolName
              setActiveToolName(name)
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsg.id && !(m.toolsUsed ?? []).includes(name)
                    ? { ...m, toolsUsed: [...(m.toolsUsed ?? []), name] }
                    : m
                )
              )
            } else if (event.type === "tool_done") {
              setActiveToolName(null)
            } else if (event.type === "error") {
              const msg: string = event.message ?? "The assistant could not complete that request."
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsg.id ? { ...m, content: msg } : m))
              )
            }
          } catch {
            // ignore malformed events
          }
        }
      }

      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMsg.id ? { ...m, streaming: false } : m))
      )
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        const msg = (err as Error).message?.startsWith("HTTP") || !(err as Error).message
          ? "Something went wrong. Please try again."
          : (err as Error).message
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantMsg.id ? { ...m, content: msg, streaming: false } : m))
        )
      } else {
        // Stopped: keep what arrived, it is saved on the server too
        setMessages((prev) => prev.map((m) => (m.id === assistantMsg.id ? { ...m, streaming: false } : m)))
      }
    } finally {
      setIsStreaming(false)
      setActiveToolName(null)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      sendMessage(input)
    }
  }

  const hasMessages = messages.length > 0

  return (
    <section
      aria-label="HR assistant"
      className={cn("flex flex-col bg-white border border-line rounded-2xl overflow-hidden", heightClass)}
    >
      <div className={cn("flex items-center gap-2.5 px-5 py-3.5", (hasMessages || showHistory) && "border-b border-line")}>
        <span className="h-8 w-8 rounded-lg bg-brand-tint text-brand flex items-center justify-center flex-shrink-0">
          <Sparkles className="h-4 w-4" aria-hidden />
        </span>
        <h2 className="text-sm font-semibold text-ink">HR assistant</h2>
        {enabled && (
          <div className="ml-auto flex items-center gap-2">
            {chats.length > 0 && (
              <button
                type="button"
                onClick={() => { setShowHistory((v) => !v); setHistoryError(null) }}
                aria-expanded={showHistory}
                className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 text-sm font-medium text-ink hover:bg-page"
              >
                <History className="h-4 w-4" aria-hidden /> Recent
              </button>
            )}
            {hasMessages && !isStreaming && (
              <button
                type="button"
                onClick={newChat}
                className="h-9 px-3 rounded-lg border border-gray-300 text-sm font-medium text-ink hover:bg-page"
              >
                New chat
              </button>
            )}
          </div>
        )}
      </div>

      {!enabled && (
        <div className="flex-1 flex items-center justify-center px-5 py-6 text-center">
          <p className="text-sm text-muted">The assistant is switched off for your account. Ask an admin if you need it.</p>
        </div>
      )}

      {enabled && showHistory && (
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted mb-2">Your recent chats</p>
          <p className="text-xs text-muted mb-3">Only you can see these. Chats are deleted 90 days after the last message.</p>
          {historyError && <p role="alert" className="mb-2 text-sm text-red-600">{historyError}</p>}
          <ul className="divide-y divide-line">
            {chats.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-2">
                <button
                  type="button"
                  onClick={() => openChat(c.id)}
                  className={cn("min-w-0 flex-1 text-left text-sm hover:text-brand", c.id === conversationId && "font-semibold")}
                >
                  <span className="block truncate text-ink">{c.title}</span>
                  <span className="text-xs text-muted">{show.on(c.updatedAt, SHORT_DATE)}</span>
                </button>
                <button type="button" onClick={() => renameChat(c)} aria-label={`Rename ${c.title}`} className="h-8 w-8 rounded-lg text-muted hover:bg-page flex items-center justify-center">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => removeChat(c)} aria-label={`Delete ${c.title}`} className="h-8 w-8 rounded-lg text-muted hover:bg-page hover:text-red-600 flex items-center justify-center">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {enabled && !showHistory && !hasMessages && (
        <div className="flex-1 flex flex-col justify-center px-5 sm:px-6 py-6 overflow-y-auto">
          <div className="max-w-2xl w-full mx-auto text-center">
            <span className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-brand text-white flex items-center justify-center shadow-sm" aria-hidden>
              <Sparkles className="h-6 w-6" />
            </span>
            <p className="text-xl sm:text-2xl font-semibold text-ink leading-snug">What would you like to know?</p>
            <p className="mt-1.5 text-sm text-muted">Answers come from {orgName}&apos;s live HR data. Pick a question or type your own.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s.text}
                  type="button"
                  onClick={() => sendMessage(s.text)}
                  className="inline-flex items-center gap-2 min-h-10 rounded-full border border-line bg-white pl-3 pr-4 py-2 text-sm text-ink hover:border-brand hover:bg-brand-tint hover:text-brand transition-colors"
                >
                  <span className="text-brand [&_svg]:h-4 [&_svg]:w-4" aria-hidden>{s.icon}</span>
                  {s.text}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {enabled && !showHistory && hasMessages && (
        <div className="flex-1 overflow-y-auto px-5 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.map((msg) => (
              <div key={msg.id} className={cn("flex gap-3", msg.role === "user" ? "justify-end" : "justify-start")}>
                {msg.role === "assistant" && (
                  <div className="h-8 w-8 rounded-lg bg-brand-tint text-brand flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div className={cn(
                  "max-w-[80%] rounded-2xl px-4 py-3 text-sm",
                  msg.role === "user"
                    ? "bg-brand text-white rounded-tr-sm"
                    : "bg-white border border-line text-ink rounded-tl-sm"
                )}>
                  {msg.role === "assistant" && msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {msg.toolsUsed.map((t) => (
                        <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-tint text-brand text-[11px] font-medium">
                          <Zap className="h-2.5 w-2.5" />
                          {TOOL_LABELS[t] ?? t}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.streaming && !msg.content && (
                    <div className="flex gap-1 items-center py-1">
                      {activeToolName ? (
                        <span className="text-xs text-muted flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse" />
                          {TOOL_LABELS[activeToolName] ?? activeToolName}…
                        </span>
                      ) : (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                          <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                          <span className="h-1.5 w-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: "300ms" }} />
                        </>
                      )}
                    </div>
                  )}

                  {msg.content && (
                    msg.role === "user" ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div className="prose prose-sm max-w-none prose-headings:font-semibold prose-p:leading-relaxed [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm [&_thead]:bg-gray-50 [&_th]:border [&_th]:border-gray-200 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold [&_th]:text-xs [&_th]:uppercase [&_th]:tracking-wider [&_th]:text-gray-500 [&_td]:border [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2 [&_tr:hover]:bg-gray-50">
                        <ReactMarkdown
  remarkPlugins={[remarkGfm]}
  components={{
    img: () => null,
    a: ({ children }) => <span>{children}</span>,
  }}
>
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    )
                  )}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        </div>
      )}

      {enabled && (
      <div className={cn("bg-white px-3 sm:px-5 pt-2 pb-3 sm:pb-4", hasMessages && "border-t border-line pt-3")}>
        <div className="max-w-3xl mx-auto">
          <div className={cn(
            "flex items-end gap-2 rounded-2xl border bg-white p-1.5 shadow-sm transition-all",
            "border-gray-300 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10"
          )}>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              aria-label="Message the HR assistant"
              placeholder={hasMessages ? "Ask a follow-up…" : "Ask anything about " + orgName + "'s people…"}
              rows={1}
              className="flex-1 min-w-0 bg-transparent resize-none px-3 py-2.5 text-[15px] leading-6 text-ink outline-none focus:outline-none focus-visible:outline-none placeholder:text-gray-400"
              style={{ maxHeight: "160px", scrollbarWidth: "none" }}
            />
            <div className="flex-shrink-0">
              {isStreaming ? (
                <button
                  onClick={() => abortRef.current?.abort()}
                  aria-label="Stop"
                  className="h-11 w-11 rounded-xl bg-red-50 text-red-500 flex items-center justify-center hover:bg-red-100 transition-colors"
                >
                  <span className="h-3 w-3 rounded-sm bg-red-500" />
                </button>
              ) : (
                <button
                  onClick={() => sendMessage(input)}
                  disabled={!input.trim()}
                  aria-label="Send"
                  className={cn(
                    "h-11 w-11 rounded-xl flex items-center justify-center transition-all",
                    input.trim() ? "bg-brand text-white hover:bg-brand-dark shadow-sm" : "bg-gray-200 text-gray-500 cursor-not-allowed"
                  )}
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
              )}
            </div>
          </div>
          <p className="hidden sm:block text-center text-xs text-muted mt-2">
            Enter to send, Shift + Enter for a new line
          </p>
        </div>
      </div>
      )}
    </section>
  )
}