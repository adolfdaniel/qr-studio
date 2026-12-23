import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const permissive = ['MIT', 'Apache-2.0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause']
type Entry = { version: string; license?: string; dev?: boolean }

test('every shipped package is permissively licensed and has its notice', () => {
  const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, Entry> }
  const notices = readFileSync('public/THIRD-PARTY-NOTICES.txt', 'utf8')
  const shipped = Object.entries(packages).filter(([path, entry]) => path && !entry.dev)
  expect(shipped.length).toBeGreaterThanOrEqual(5)
  for (const [path, { version, license }] of shipped) {
    const name = path.replace(/^.*node_modules\//, '')
    expect(permissive, name).toContain(license)
    expect(notices, name).toContain(`\n${name} ${version}\n`)
  }
})
