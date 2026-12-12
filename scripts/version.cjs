#!/usr/bin/env node
/**
 * AgentsTeam versioning: releases are named x.xx.xxx
 * (major: 1 digit, minor: 2 digits, patch: 3 digits), e.g. v0.01.000.
 * package.json keeps the equivalent semver (0.1.0) because npm and
 * electron-builder require valid semver without leading zeros.
 *
 *   node scripts/version.cjs display [semver]       0.1.0     -> 0.01.000 (default: package.json)
 *   node scripts/version.cjs semver <display|tag>    v0.01.000 -> 0.1.0
 *   node scripts/version.cjs next <major|minor|patch> [from]   next display version
 *   node scripts/version.cjs bump <major|minor|patch>          update package.json, print tag
 *   node scripts/version.cjs notes <display> [file...]         changelog section(s) for a release
 */
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const PKG = path.join(ROOT, 'package.json')
const LIMITS = { major: 9, minor: 99, patch: 999 }
const DISPLAY_RE = /^v?(\d)\.(\d{2})\.(\d{3})$/
const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/

function parse(v) {
  const m = String(v).trim().match(DISPLAY_RE) || String(v).trim().match(SEMVER_RE)
  if (!m) throw new Error(`invalid version: ${v} (expected x.xx.xxx, e.g. 0.01.000)`)
  const [major, minor, patch] = m.slice(1).map(Number)
  if (major > LIMITS.major || minor > LIMITS.minor || patch > LIMITS.patch) {
    throw new Error(`version out of range: ${v} (major ≤ 9, minor ≤ 99, patch ≤ 999)`)
  }
  return { major, minor, patch }
}

const display = ({ major, minor, patch }) =>
  `${major}.${String(minor).padStart(2, '0')}.${String(patch).padStart(3, '0')}`
const semver = ({ major, minor, patch }) => `${major}.${minor}.${patch}`
const pkgVersion = () => JSON.parse(fs.readFileSync(PKG, 'utf8')).version

function next(kind, from) {
  const v = parse(from || pkgVersion())
  let n
  if (kind === 'major') n = { major: v.major + 1, minor: 0, patch: 0 }
  else if (kind === 'minor') n = { major: v.major, minor: v.minor + 1, patch: 0 }
  else if (kind === 'patch') n = { ...v, patch: v.patch + 1 }
  else throw new Error(`unknown bump: ${kind} (major|minor|patch)`)
  for (const k of ['major', 'minor', 'patch']) {
    if (n[k] > LIMITS[k]) throw new Error(`${k} would exceed ${LIMITS[k]} after ${display(v)}; bump a higher part instead`)
  }
  return n
}

/** Text under "## [<display>]" up to the next "## " heading. */
function notes(ver, files) {
  const want = display(parse(ver))
  return files
    .map((f) => {
      const text = fs.readFileSync(path.resolve(ROOT, f), 'utf8')
      const lines = text.split('\n')
      const start = lines.findIndex((l) => l.startsWith(`## [${want}]`))
      if (start < 0) return ''
      let end = lines.findIndex((l, i) => i > start && l.startsWith('## '))
      if (end < 0) end = lines.length
      return lines
        .slice(start + 1, end)
        .filter((l) => !/^\[[^\]]+\]: /.test(l))
        .join('\n')
        .trim()
    })
    .filter(Boolean)
    .join('\n\n---\n\n')
}

module.exports = { parse, display, semver, next }

if (require.main === module) {
  const [cmd, a, ...rest] = process.argv.slice(2)
  try {
    if (cmd === 'display') console.log(display(parse(a || pkgVersion())))
    else if (cmd === 'semver') console.log(semver(parse(a)))
    else if (cmd === 'next') console.log(display(parse(semver(next(a, rest[0]))) ))
    else if (cmd === 'bump') {
      const v = next(a)
      const pkg = JSON.parse(fs.readFileSync(PKG, 'utf8'))
      pkg.version = semver(v)
      fs.writeFileSync(PKG, JSON.stringify(pkg, null, 2) + '\n')
      console.log(`v${display(v)}`)
    } else if (cmd === 'notes') {
      const files = rest.length ? rest : ['CHANGELOG.md', 'CHANGELOG.zh-CN.md', 'CHANGELOG.ja.md']
      console.log(notes(a, files))
    } else {
      console.error('usage: version.cjs display|semver|next|bump|notes ...')
      process.exit(2)
    }
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
