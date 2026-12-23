import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export function BrowserPanel({
  client,
  initialUrl
}: {
  client: LocalAgentClient
  initialUrl?: string | null
}) {
  const [url, setUrl] = useState(initialUrl || 'http://127.0.0.1:5173')
  const [draft, setDraft] = useState(url)
  const [servers, setServers] = useState<Array<{ port: number; pid: number; url: string; command: string }>>([])

  useEffect(() => {
    if (initialUrl) {
      setUrl(initialUrl)
      setDraft(initialUrl)
    }
  }, [initialUrl])

  useEffect(() => {
    let cancelled = false
    const load = () => {
      client
        .previewServers()
        .then(result => {
          if (!cancelled) setServers(result.servers)
        })
        .catch(() => undefined)
    }
    load()
    const timer = window.setInterval(load, 4000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [client])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <form
        className="flex items-center gap-1 border-b border-border/70 px-2 py-1"
        onSubmit={event => {
          event.preventDefault()
          setUrl(draft)
        }}
      >
        <Input value={draft} onChange={event => setDraft(event.target.value)} aria-label="Browser URL" />
        <Button type="submit" size="sm" variant="outline">
          Go
        </Button>
      </form>
      {servers.length ? (
        <div className="flex flex-wrap gap-1 border-b border-border/60 px-2 py-1">
          {servers.map(server => (
            <button
              key={`${server.pid}-${server.port}`}
              type="button"
              className="rounded-md bg-muted px-2 py-0.5 text-[11px]"
              onClick={() => {
                setUrl(server.url)
                setDraft(server.url)
              }}
            >
              localhost:{server.port}
            </button>
          ))}
        </div>
      ) : null}
      <iframe title="Browser preview" src={url} className="min-h-0 flex-1 bg-white" sandbox="allow-scripts allow-same-origin allow-forms" />
    </div>
  )
}
