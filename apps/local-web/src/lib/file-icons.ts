const EXTENSION_ICONS: Record<string, string> = {
  md: 'vscode-icons:file-type-markdown',
  markdown: 'vscode-icons:file-type-markdown',
  js: 'vscode-icons:file-type-js',
  mjs: 'vscode-icons:file-type-js',
  cjs: 'vscode-icons:file-type-js',
  jsx: 'vscode-icons:file-type-reactjs',
  ts: 'vscode-icons:file-type-typescript',
  tsx: 'vscode-icons:file-type-reactts',
  py: 'vscode-icons:file-type-python',
  rs: 'vscode-icons:file-type-rust',
  go: 'vscode-icons:file-type-go',
  json: 'vscode-icons:file-type-json',
  jsonc: 'vscode-icons:file-type-json',
  yaml: 'vscode-icons:file-type-yaml',
  yml: 'vscode-icons:file-type-yaml',
  toml: 'vscode-icons:file-type-toml',
  xml: 'vscode-icons:file-type-xml',
  html: 'vscode-icons:file-type-html',
  htm: 'vscode-icons:file-type-html',
  css: 'vscode-icons:file-type-css',
  scss: 'vscode-icons:file-type-scss',
  csv: 'vscode-icons:file-type-excel',
  tsv: 'vscode-icons:file-type-excel',
  pdf: 'vscode-icons:file-type-pdf2',
  txt: 'vscode-icons:file-type-text',
  png: 'vscode-icons:file-type-image',
  jpg: 'vscode-icons:file-type-image',
  jpeg: 'vscode-icons:file-type-image',
  gif: 'vscode-icons:file-type-image',
  webp: 'vscode-icons:file-type-image',
  ico: 'vscode-icons:file-type-favicon',
  svg: 'vscode-icons:file-type-svg',
  pdb: 'vscode-icons:file-type-moleculer',
  cif: 'vscode-icons:file-type-moleculer',
  sdf: 'vscode-icons:file-type-moleculer',
  sh: 'vscode-icons:file-type-shell',
  bash: 'vscode-icons:file-type-shell',
  zsh: 'vscode-icons:file-type-shell',
  r: 'vscode-icons:file-type-r',
  sql: 'vscode-icons:file-type-sql',
  zip: 'vscode-icons:file-type-zip',
  tar: 'vscode-icons:file-type-zip',
  gz: 'vscode-icons:file-type-zip',
  woff: 'vscode-icons:file-type-font',
  woff2: 'vscode-icons:file-type-font',
  ttf: 'vscode-icons:file-type-font',
  otf: 'vscode-icons:file-type-font',
  lock: 'vscode-icons:file-type-config'
}

const FILENAME_ICONS: Record<string, string> = {
  dockerfile: 'vscode-icons:file-type-docker',
  'readme.md': 'vscode-icons:file-type-readme',
  readme: 'vscode-icons:file-type-readme',
  '.gitignore': 'vscode-icons:file-type-git',
  '.gitattributes': 'vscode-icons:file-type-git',
  '.gitmodules': 'vscode-icons:file-type-git',
  '.editorconfig': 'vscode-icons:file-type-editorconfig',
  license: 'vscode-icons:file-type-license',
  'license.md': 'vscode-icons:file-type-license',
  'pnpm-lock.yaml': 'vscode-icons:file-type-pnpm',
  'pnpm-workspace.yaml': 'vscode-icons:file-type-pnpm',
  'package-lock.json': 'vscode-icons:file-type-npm',
  'vercel.json': 'vscode-icons:file-type-vercel',
  'favicon.ico': 'vscode-icons:file-type-favicon'
}

/** Filename-specific icons win over the extension, the way Cursor's file tree does. */
export function getFileIcon(fileName: string): string {
  const base = fileName.split('/').pop() || fileName
  const lowerName = base.toLowerCase()
  if (FILENAME_ICONS[lowerName]) return FILENAME_ICONS[lowerName]
  if (lowerName.startsWith('.env')) return 'vscode-icons:file-type-dotenv'
  if (lowerName.startsWith('tsconfig') && lowerName.endsWith('.json')) {
    return 'vscode-icons:file-type-tsconfig'
  }
  if (lowerName.startsWith('next.config.')) return 'vscode-icons:file-type-next'
  if (
    lowerName.startsWith('eslint.config.') ||
    lowerName.startsWith('.eslintrc')
  ) {
    return 'vscode-icons:file-type-eslint'
  }
  if (lowerName.startsWith('postcss.config.'))
    return 'vscode-icons:file-type-postcssconfig'
  if (lowerName.startsWith('tailwind.config.'))
    return 'vscode-icons:file-type-tailwind'
  if (lowerName.startsWith('vite.config.')) return 'vscode-icons:file-type-vite'
  const extension = lowerName.includes('.')
    ? lowerName.split('.').pop() || ''
    : ''
  return EXTENSION_ICONS[extension] || 'vscode-icons:default-file'
}
