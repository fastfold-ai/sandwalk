/** `sandwalk://open/dashboard/mcp?install=1&name=Fastfold&url=https://…` */
export type McpInstallRequest = {
  name: string
  url: string
}

export function parseMcpInstallLink(search: string): McpInstallRequest | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  if (params.get('install') !== '1') return null
  let parsed: URL
  try {
    parsed = new URL((params.get('url') || '').trim())
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:') return null
  const name = (params.get('name') || 'Fastfold').trim().slice(0, 80) || 'Fastfold'
  return { name, url: parsed.toString().replace(/\/$/, '') }
}
